/**
 * Runs the payment bulk upload in preview against real learners and real
 * invoices, and writes nothing.
 *
 * Preview is the whole safety story for this feature — it makes every lookup
 * and every decision the commit pass makes, and only skips the writes. If the
 * preview is right, the commit is right. So it gets exercised here on the
 * academy's own data: a learner found by email, one found by phone, a real
 * invoice paid in part and in full, and the rows that should be refused.
 *
 *   npx tsx --env-file=.env scripts/check-payment-import.ts
 */
import { prisma } from "../src/lib/prisma";
import { importPayments } from "../src/server/services/payment-import-service";

function csv(rows: string[][]): string {
  return rows
    .map((r) => r.map((c) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join(","))
    .join("\n");
}

async function main() {
  const learner = await prisma.user.findFirst({
    where: { email: { not: "" }, role: { is: { slug: "STUDENT" } } },
    select: { id: true, name: true, email: true, phone: true },
  });
  const byPhone = await prisma.user.findFirst({
    where: { phone: { not: null }, role: { is: { slug: "STUDENT" } } },
    select: { name: true, phone: true },
  });

  // A plan with instalments still owed — the interesting case.
  const planned = await prisma.payment.findFirst({
    where: { installments: { some: { status: { in: ["SCHEDULED", "OVERDUE"] } } } },
    select: {
      invoiceNumber: true,
      user: { select: { name: true } },
      installments: {
        orderBy: { installmentNo: "asc" },
        select: { installmentNo: true, amount: true, paidAmount: true, status: true },
      },
    },
  });

  const course = await prisma.course.findFirst({ select: { title: true } });

  console.log("fixtures:");
  console.log(`  learner by email : ${learner?.name} <${learner?.email}>`);
  console.log(`  learner by phone : ${byPhone?.name} ${byPhone?.phone}`);
  console.log(`  plan             : ${planned?.invoiceNumber} (${planned?.user.name})`);
  for (const i of planned?.installments ?? []) {
    console.log(
      `      #${i.installmentNo} ₹${i.amount} paid ₹${i.paidAmount} ${i.status}`,
    );
  }

  const firstDue = planned?.installments.find(
    (i) => i.status === "SCHEDULED" || i.status === "OVERDUE",
  );
  const due = Number(firstDue?.amount ?? 0) - Number(firstDue?.paidAmount ?? 0);

  const sheet: string[][] = [
    ["Email", "Phone", "Invoice", "Amount", "Paid On", "Mode", "Course", "Note"],
    // A new paid record for a learner found by email.
    [learner?.email ?? "", "", "", "2500", "04/12/2026", "UPI", course?.title ?? "", "cash book"],
    // The same, found by phone, with an Indian-format date.
    ["", byPhone?.phone ?? "", "", "₹1,200.50", "28/02/2026", "Google Pay", "", ""],
    // Part payment of a real instalment.
    ["", "", planned?.invoiceNumber ?? "", String(Math.max(1, Math.floor(due / 2))), "2026-12-01", "NEFT", "", "part"],
    // A second row against the SAME plan — must not re-pay what row 4 took.
    ["", "", planned?.invoiceNumber ?? "", String(Math.max(1, Math.floor(due / 2))), "2026-12-02", "NEFT", "", "rest"],
    // Rows that must be refused, each for its own reason.
    ["nobody@example.invalid", "", "", "900", "04/12/2026", "Cash", "", ""],
    [learner?.email ?? "", "", "", "0", "04/12/2026", "Cash", "", ""],
    [learner?.email ?? "", "", "", "500", "31/31/2026", "Cash", "", ""],
    ["", "", "INV-DOES-NOT-EXIST", "500", "04/12/2026", "Cash", "", ""],
    [learner?.email ?? "", "", "", "500", "04/12/2026", "Cash", "No Such Course", ""],
  ];

  const result = await importPayments({ csv: csv(sheet) });

  console.log(`\npreview: ${result.preview ? "nothing written" : "WROTE — BUG"}`);
  console.log(`  ready ${result.rows.length - result.skipped}, skipped ${result.skipped}, total ₹${result.total}`);
  for (const r of result.rows) {
    console.log(
      `  line ${String(r.line).padStart(2)} ${r.action.padEnd(10)} ` +
        `${(r.learner ?? "—").padEnd(22).slice(0, 22)} ₹${String(r.amount).padStart(9)}  ` +
        (r.error ?? r.detail),
    );
  }

  // Prove the preview really wrote nothing.
  const after = await prisma.payment.findFirst({
    where: { invoiceNumber: planned?.invoiceNumber ?? "" },
    select: {
      installments: {
        orderBy: { installmentNo: "asc" },
        select: { installmentNo: true, paidAmount: true, status: true },
      },
    },
  });
  console.log("\nplan after the preview (must be unchanged):");
  for (const i of after?.installments ?? []) {
    console.log(`  #${i.installmentNo} paid ₹${i.paidAmount} ${i.status}`);
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
