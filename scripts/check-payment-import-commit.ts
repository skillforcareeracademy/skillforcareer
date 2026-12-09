/**
 * Exercises the COMMIT half of the payment bulk upload — the half that moves
 * money — against fixtures it creates and then removes.
 *
 * It never touches a real learner or a real invoice. It makes one throwaway
 * account with an unroutable address, gives it a two-instalment plan, uploads
 * receipts against it, checks what landed, and deletes all of it again. The
 * cleanup runs in a finally block and the script reports whether it
 * succeeded, so a failure halfway through cannot quietly leave rows behind.
 *
 *   npx tsx --env-file=.env scripts/check-payment-import-commit.ts
 */
import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";
import { importPayments } from "../src/server/services/payment-import-service";

const TAG = "zz-import-selftest";
const EMAIL = `${TAG}@invalid.test`;

function csv(rows: string[][]): string {
  return rows.map((r) => r.join(",")).join("\n");
}

async function main() {
  console.log("step: looking up the STUDENT role");
  const role = await prisma.role.findFirst({ where: { slug: "STUDENT" } });
  if (!role) throw new Error("no STUDENT role");

  console.log("step: creating the throwaway account");
  const user = await prisma.user.create({
    data: {
      name: "ZZ Import Selftest",
      email: EMAIL,
      passwordHash: null,
      roleId: role.id,
    },
    select: { id: true },
  });

  console.log("step: creating the two-instalment plan");
  const payment = await prisma.payment.create({
    data: {
      userId: user.id,
      invoiceNumber: `${TAG}-${Date.now()}`,
      amount: new Prisma.Decimal(10000),
      netAmount: new Prisma.Decimal(10000),
      // DUE, not PENDING: PENDING is one of fee-plan-service's
      // MANUAL_STATUSES, which refreshFeeStatus deliberately refuses to
      // advance on its own. Real plans sit in DUE.
      status: "DUE",
      provider: "MANUAL",
      type: "EMI",
      installments: {
        create: [
          { installmentNo: 1, amount: new Prisma.Decimal(4000), dueDate: new Date() },
          { installmentNo: 2, amount: new Prisma.Decimal(6000), dueDate: new Date() },
        ],
      },
    },
    select: { id: true, invoiceNumber: true },
  });

  try {
    const sheet = [
      ["Email", "Invoice", "Amount", "Paid On", "Mode"],
      // Covers instalment 1 and spills into 2 — the part-payment path.
      ["", payment.invoiceNumber, "5000", "01/12/2026", "UPI"],
      // Clears the rest of instalment 2.
      ["", payment.invoiceNumber, "5000", "02/12/2026", "Cash"],
      // A standalone record for the same learner.
      [EMAIL, "", "750", "03/12/2026", "NEFT"],
    ];

    console.log("step: committing the upload");
    const result = await importPayments({ csv: csv(sheet), commit: true });
    console.log(
      `committed: recorded ${result.recorded}, skipped ${result.skipped}, total ₹${result.total}`,
    );
    for (const r of result.rows) console.log(`  ${r.action} — ${r.error ?? r.detail}`);

    const after = await prisma.payment.findUnique({
      where: { id: payment.id },
      select: {
        status: true,
        installments: {
          orderBy: { installmentNo: "asc" },
          select: {
            installmentNo: true,
            amount: true,
            paidAmount: true,
            status: true,
            method: true,
            paidAt: true,
          },
        },
      },
    });

    console.log(`\nplan status: ${after?.status}`);
    for (const i of after?.installments ?? []) {
      console.log(
        `  #${i.installmentNo} ₹${i.amount} paid ₹${i.paidAmount} ${i.status}` +
          ` ${i.method ?? "-"} ${i.paidAt ? i.paidAt.toISOString().slice(0, 10) : "-"}`,
      );
    }

    const extra = await prisma.payment.findMany({
      where: { userId: user.id, id: { not: payment.id } },
      select: { netAmount: true, status: true, method: true, invoiceNumber: true },
    });
    console.log("\nstandalone records created:");
    for (const p of extra) {
      console.log(`  ${p.invoiceNumber} ₹${p.netAmount} ${p.status} ${p.method}`);
    }

    // What it all should be.
    const i1 = after?.installments[0];
    const i2 = after?.installments[1];
    const checks: [string, boolean][] = [
      ["instalment 1 fully paid", Number(i1?.paidAmount) === 4000 && i1?.status === "PAID"],
      ["instalment 2 fully paid", Number(i2?.paidAmount) === 6000 && i2?.status === "PAID"],
      ["plan cleared", after?.status === "NO_DUE" || after?.status === "PAID"],
      ["one standalone record", extra.length === 1],
      ["standalone is ₹750 and PAID", Number(extra[0]?.netAmount) === 750 && extra[0]?.status === "PAID"],
    ];
    console.log("");
    for (const [what, pass] of checks) {
      console.log(`  ${pass ? "ok  " : "FAIL"} ${what}`);
    }
    if (checks.some(([, pass]) => !pass)) process.exitCode = 1;
  } finally {
    console.log("step: cleaning up");
    const { count } = await prisma.payment.deleteMany({ where: { userId: user.id } });
    await prisma.activityLog.deleteMany({ where: { userId: user.id } });
    await prisma.user.delete({ where: { id: user.id } });
    const left = await prisma.user.count({ where: { email: EMAIL } });
    console.log(
      `\ncleanup: ${count} payment row(s) and the test account removed; ` +
        `${left === 0 ? "nothing left behind" : "WARNING — the account is still there"}`,
    );
  }
}

main()
  .finally(() => prisma.$disconnect())
  .catch((e) => {
  console.error(e);
  process.exit(1);
});
