// "Payment bulk upload ka system bnao."
//
// The office collects fees by UPI, bank transfer and cash, and reconciles
// them against a statement at the end of the week. Doing that one learner at
// a time through the payment sheet is the job this replaces: a spreadsheet of
// receipts goes in, and each row is either recorded against the instalment it
// pays or filed as a new paid record.
//
// Two things shape the design, both because this is money:
//
//   * Nothing is written until the office has seen what would happen. Every
//     import runs as a preview first — the same parse, the same lookups, the
//     same decisions, but no writes — and the dialog shows the outcome row by
//     row. `commit` is a separate call.
//
//   * A row that cannot be read is reported and skipped, never guessed at.
//     An unmatched learner, an unparseable date or an amount of zero stops
//     that row and nothing else. A sheet of fifty with three bad rows lands
//     forty-seven payments and tells the office about the three.

import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api/errors";
import { parseCsv } from "@/lib/csv";
import { PAYMENT_METHODS, PAYMENT_METHOD_LABEL } from "@/lib/validations/payment";
import { refreshFeeStatus } from "./fee-plan-service";
import { uniqueInvoice, type PaymentActor } from "./payment-service";

/** The most receipts one sheet may carry. */
const MAX_IMPORT_ROWS = 1000;

type Method = (typeof PAYMENT_METHODS)[number];

/** What the importer decided to do with one row. */
export type RowAction =
  /** Money applied to instalments of an existing plan. */
  | "INSTALMENT"
  /** An existing payment with no schedule, marked paid. */
  | "SETTLE"
  /** A new paid record, because the row named no invoice. */
  | "NEW"
  /** Nothing — the row could not be read. */
  | "ERROR";

export interface ImportedRow {
  /** 1-based line in the file, header counted. */
  line: number;
  action: RowAction;
  learner: string | null;
  invoice: string | null;
  amount: number;
  paidAt: string | null;
  method: Method | null;
  /** What this row will do, in a sentence the office can check. */
  detail: string;
  error?: string;
}

export interface PaymentImportResult {
  /** True when nothing was written — the preview pass. */
  preview: boolean;
  rows: ImportedRow[];
  recorded: number;
  skipped: number;
  /** Total money the good rows account for. */
  total: number;
}

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, " ").trim();

/**
 * Header spellings seen in the wild. The office exports from the payments
 * page, from a bank statement and from their own sheet, so the same column
 * arrives under several names.
 */
const ALIASES: Record<string, string[]> = {
  email: ["email", "learner email", "student email", "e mail"],
  phone: ["phone", "mobile", "number", "contact", "learner phone"],
  name: ["name", "learner", "student", "student name", "learner name"],
  invoice: ["invoice", "invoice number", "invoice no", "bill no", "receipt no"],
  amount: ["amount", "amount paid", "paid amount", "received", "credit", "fees"],
  paidAt: ["paid on", "paid at", "date", "payment date", "received on", "txn date"],
  method: ["mode", "method", "payment mode", "payment method", "paid by"],
  account: ["account", "paid into", "bank", "payment account"],
  course: ["course", "course name", "programme", "program"],
  note: ["note", "notes", "remark", "remarks", "reference", "utr"],
};

function mapHeaders(headers: string[]): Record<string, string> {
  const byField: Record<string, string> = {};
  for (const header of headers) {
    const key = norm(header);
    for (const [field, aliases] of Object.entries(ALIASES)) {
      if (byField[field]) continue;
      if (aliases.some((a) => norm(a) === key)) {
        byField[field] = header;
        break;
      }
    }
  }
  return byField;
}

/** "₹12,500.00" and "12500" both mean the same thing on a bank statement. */
function readAmount(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  if (!cleaned) return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.round(n * 100) / 100;
}

/**
 * A date as the office writes it.
 *
 * `new Date("03/04/2026")` reads American, which would silently file a 3 April
 * receipt as 4 March. Day-first is assumed for slashed and dotted dates,
 * because that is what every sheet here uses; ISO is taken as written.
 */
function readSheetDate(raw: string): Date | null {
  const value = raw.trim();
  if (!value) return null;

  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (iso) {
    const d = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const dmy = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(value);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    let year = Number(dmy[3]);
    if (year < 100) year += 2000;
    if (day > 31 || month > 12) return null;
    const d = new Date(year, month - 1, day);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // "12 Mar 2026" and similar.
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function readMethod(raw: string): Method | null {
  const key = norm(raw);
  if (!key) return null;
  const direct = PAYMENT_METHODS.find((m) => norm(m) === key);
  if (direct) return direct;
  const byLabel = PAYMENT_METHODS.find(
    (m) => norm(PAYMENT_METHOD_LABEL[m] ?? "") === key,
  );
  if (byLabel) return byLabel;
  // What people actually type.
  if (/neft|imps|rtgs|transfer|bank/.test(key)) return "BANK_TRANSFER";
  if (/gpay|g pay|phonepe|paytm|upi|qr/.test(key)) return "UPI";
  if (/cash/.test(key)) return "CASH";
  if (/cheque|check|dd/.test(key)) return "CHEQUE";
  if (/card|online|razorpay|netbanking/.test(key)) return "ONLINE";
  return null;
}

/**
 * A phone number reduced to the part that identifies it: the last ten digits.
 *
 * The same learner is on file as "+91 8851472759" and types "8851472759" on
 * a bank statement, and another record has no space at all. Country code,
 * spaces and punctuation are noise for matching; ten digits is an Indian
 * mobile number, and comparing fewer than that would start matching
 * strangers.
 */
function localNumber(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : "";
}

const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const money = (d: Prisma.Decimal | number) => Number(d);

export interface ImportPaymentsInput {
  csv: string;
  /** False runs the preview: every decision made, nothing written. */
  commit?: boolean;
}

/**
 * Read a sheet of receipts and, unless this is the preview pass, record them.
 *
 * A row naming an invoice pays down that plan: the money goes against its
 * unpaid instalments oldest first, which is how a part payment that covers
 * one and a half instalments is meant to land. A row naming no invoice is a
 * new paid record, because a sheet of cash receipts for learners who were
 * never set up on a plan is the other half of this job.
 */
export async function importPayments(
  input: ImportPaymentsInput,
  actor?: PaymentActor,
): Promise<PaymentImportResult> {
  const { headers, rows } = parseCsv(input.csv);
  if (!headers.length) throw AppError.badRequest("That file has no header row.");

  const column = mapHeaders(headers);
  if (!column.amount || (!column.email && !column.phone && !column.invoice)) {
    throw AppError.badRequest(
      'The sheet needs an "Amount" column and a way to tell who paid — "Email", "Phone" or "Invoice". Download the template to see the expected headers.',
    );
  }
  if (rows.length > MAX_IMPORT_ROWS) {
    throw AppError.badRequest(
      `That file has ${rows.length} rows — upload up to ${MAX_IMPORT_ROWS} at a time.`,
    );
  }

  const value = (row: Record<string, string>, field: string) =>
    (column[field] ? (row[column[field]] ?? "") : "").trim();

  // Everything the rows might point at, read once rather than per row.
  const emails = new Set<string>();
  const phones = new Set<string>();
  const invoices = new Set<string>();
  for (const row of rows) {
    const email = value(row, "email").toLowerCase();
    const phone = localNumber(value(row, "phone"));
    const invoice = value(row, "invoice");
    if (email) emails.add(email);
    if (phone) phones.add(phone);
    if (invoice) invoices.add(invoice);
  }

  const [users, payments, accounts, courses] = await Promise.all([
    emails.size || phones.size
      ? prisma.user.findMany({
          where: {
            OR: [
              ...(emails.size ? [{ email: { in: [...emails] } }] : []),
              // Matched on the last ten digits, not on equality. Numbers are
              // stored as they were typed — "+91 8851472759" next to
              // "+919220403922" — so an `in` of stripped digits matches
              // nobody. `endsWith` cannot use the index, but the set here is
              // the distinct numbers in one sheet, and this runs when an
              // admin uploads a file.
              ...[...phones].map((p) => ({ phone: { endsWith: p } })),
            ],
          },
          select: { id: true, name: true, email: true, phone: true },
        })
      : Promise.resolve([]),
    invoices.size
      ? prisma.payment.findMany({
          where: { invoiceNumber: { in: [...invoices] } },
          select: {
            id: true,
            invoiceNumber: true,
            netAmount: true,
            status: true,
            user: { select: { id: true, name: true } },
            installments: {
              orderBy: { installmentNo: "asc" },
              select: {
                id: true,
                installmentNo: true,
                amount: true,
                paidAmount: true,
                status: true,
              },
            },
          },
        })
      : Promise.resolve([]),
    prisma.paymentAccount.findMany({ select: { id: true, name: true } }),
    prisma.course.findMany({ select: { id: true, title: true } }),
  ]);

  const userByEmail = new Map(
    users.filter((u) => u.email).map((u) => [u.email.toLowerCase(), u]),
  );
  const userByPhone = new Map(
    users
      .filter((u) => u.phone && localNumber(u.phone))
      .map((u) => [localNumber(u.phone!), u]),
  );
  const paymentByInvoice = new Map(payments.map((p) => [p.invoiceNumber, p]));
  const accountByName = new Map(accounts.map((a) => [norm(a.name), a.id]));
  const courseByTitle = new Map(courses.map((c) => [norm(c.title), c.id]));

  /**
   * Each instalment's running state, carried across rows.
   *
   * Both halves matter. `owing` stops two receipts in one sheet from each
   * thinking they are paying the same instalment. `paid` is what gets
   * written, and it has to be the running figure rather than the one read
   * at the start: a sheet where one receipt part-pays an instalment and a
   * later one finishes it would otherwise write the second figure over the
   * first and lose the part payment.
   */
  const owing = new Map<string, number>();
  const paid = new Map<string, number>();
  for (const p of payments) {
    for (const i of p.installments) {
      owing.set(i.id, Math.max(0, money(i.amount) - money(i.paidAmount)));
      paid.set(i.id, money(i.paidAmount));
    }
  }

  /** Plans with no schedule that a row in this sheet has already settled. */
  const settled = new Set<string>();

  const out: ImportedRow[] = [];
  let recorded = 0;
  let total = 0;

  for (const [index, row] of rows.entries()) {
    const line = index + 2; // +1 for the header, +1 for 1-based lines
    const invoice = value(row, "invoice") || null;
    const amount = readAmount(value(row, "amount"));
    const paidRaw = value(row, "paidAt");
    const paidAt = paidRaw ? readSheetDate(paidRaw) : new Date();
    const method = readMethod(value(row, "method"));
    const accountId = accountByName.get(norm(value(row, "account"))) ?? null;
    const note = value(row, "note") || null;

    const fail = (error: string, learner: string | null = null) => {
      out.push({
        line,
        action: "ERROR",
        learner,
        invoice,
        amount: amount ?? 0,
        paidAt: null,
        method,
        detail: "Skipped",
        error,
      });
    };

    if (amount === null) {
      fail(`Amount "${value(row, "amount")}" is not a number above zero.`);
      continue;
    }
    if (paidRaw && !paidAt) {
      fail(`Couldn't read the date "${paidRaw}". Use DD/MM/YYYY or YYYY-MM-DD.`);
      continue;
    }

    // ── A row that names an invoice pays down that plan ──────────────────
    if (invoice) {
      const payment = paymentByInvoice.get(invoice);
      if (!payment) {
        fail(`No payment with invoice ${invoice}.`);
        continue;
      }

      const unpaid = payment.installments.filter(
        (i) => (owing.get(i.id) ?? 0) > 0,
      );

      if (unpaid.length === 0) {
        // No schedule, or all of it is settled: this is the whole fee.
        // `settled` catches the sheet that pays the same invoice twice — the
        // row's own status was read before this import began and would still
        // say PENDING.
        if (payment.status === "PAID" || settled.has(payment.id)) {
          fail(`Invoice ${invoice} is already paid in full.`, payment.user.name);
          continue;
        }
        settled.add(payment.id);
        out.push({
          line,
          action: "SETTLE",
          learner: payment.user.name,
          invoice,
          amount,
          paidAt: (paidAt ?? new Date()).toISOString(),
          method,
          detail: `Marks invoice ${invoice} paid (${rupees(money(payment.netAmount))}).`,
        });
        total += amount;
        if (input.commit) {
          await prisma.payment.update({
            where: { id: payment.id },
            data: {
              status: "PAID",
              paidAt: paidAt ?? new Date(),
              method: method ?? undefined,
              accountId: accountId ?? undefined,
              lastPaymentAt: paidAt ?? new Date(),
              notes: note ?? undefined,
            },
          });
          recorded += 1;
        }
        continue;
      }

      // Oldest instalment first, so a payment covering one and a half lands
      // the way the office would apply it by hand.
      let left = amount;
      const touched: string[] = [];
      for (const i of unpaid) {
        if (left <= 0) break;
        const due = owing.get(i.id) ?? 0;
        const put = Math.min(due, left);
        left = Math.round((left - put) * 100) / 100;
        owing.set(i.id, Math.round((due - put) * 100) / 100);
        touched.push(
          `#${i.installmentNo} ${rupees(put)}${put < due ? " (part)" : ""}`,
        );

        const already = paid.get(i.id) ?? money(i.paidAmount);
        const nowPaid = Math.round((already + put) * 100) / 100;
        paid.set(i.id, nowPaid);

        if (input.commit) {
          const full = nowPaid >= money(i.amount) - 0.005;
          await prisma.installment.update({
            where: { id: i.id },
            data: {
              paidAmount: new Prisma.Decimal(nowPaid),
              ...(full
                ? {
                    status: "PAID" as const,
                    paidAt: paidAt ?? new Date(),
                    penaltyAmount: new Prisma.Decimal(0),
                  }
                : {}),
              method: method ?? undefined,
              accountId: accountId ?? undefined,
              note: note ?? undefined,
            },
          });
        }
      }

      const over = left > 0 ? ` ${rupees(left)} more than is owed — not applied.` : "";
      out.push({
        line,
        action: "INSTALMENT",
        learner: payment.user.name,
        invoice,
        amount,
        paidAt: (paidAt ?? new Date()).toISOString(),
        method,
        detail: `Against ${touched.join(", ")} of ${invoice}.${over}`,
      });
      total += amount - left;
      if (input.commit) {
        await refreshFeeStatus(payment.id);
        recorded += 1;
      }
      continue;
    }

    // ── No invoice: a new paid record for this learner ───────────────────
    const email = value(row, "email").toLowerCase();
    const phone = localNumber(value(row, "phone"));
    const user =
      (email ? userByEmail.get(email) : undefined) ??
      (phone ? userByPhone.get(phone) : undefined);

    if (!user) {
      const who = email || phone || value(row, "name") || "(nobody named)";
      fail(
        `No learner found for "${who}". Bulk upload records payments; it does not create accounts.`,
      );
      continue;
    }

    const courseTitle = value(row, "course");
    const courseId = courseTitle
      ? (courseByTitle.get(norm(courseTitle)) ?? null)
      : null;
    if (courseTitle && !courseId) {
      fail(`No course called "${courseTitle}".`, user.name);
      continue;
    }

    out.push({
      line,
      action: "NEW",
      learner: user.name,
      invoice: null,
      amount,
      paidAt: (paidAt ?? new Date()).toISOString(),
      method,
      detail: `New paid record of ${rupees(amount)} for ${user.name}${
        courseTitle ? ` · ${courseTitle}` : ""
      }.`,
    });
    total += amount;

    if (input.commit) {
      await prisma.payment.create({
        data: {
          userId: user.id,
          courseId,
          accountId,
          invoiceNumber: await uniqueInvoice(),
          amount: new Prisma.Decimal(amount),
          discountAmount: new Prisma.Decimal(0),
          taxAmount: new Prisma.Decimal(0),
          netAmount: new Prisma.Decimal(amount),
          currency: "INR",
          status: "PAID",
          provider: "MANUAL",
          type: "ONE_TIME",
          method: method ?? "CASH",
          paidAt: paidAt ?? new Date(),
          firstPaymentAt: paidAt ?? new Date(),
          lastPaymentAt: paidAt ?? new Date(),
          notes: note,
        },
      });
      recorded += 1;
    }
  }

  const skipped = out.filter((r) => r.action === "ERROR").length;

  if (input.commit && recorded > 0) {
    await prisma.activityLog.create({
      data: {
        userId: actor?.id ?? null,
        entityType: "Payment",
        entityId: "bulk-upload",
        action: "payment.bulk_upload",
        description: `${recorded} payment${recorded === 1 ? "" : "s"} uploaded in bulk, ${rupees(total)} in total`,
      },
    });
  }

  return {
    preview: !input.commit,
    rows: out,
    recorded,
    skipped,
    total: Math.round(total * 100) / 100,
  };
}

/** A one-row sample sheet, so the office can see the columns before trying. */
export function paymentImportTemplate(): {
  headers: string[];
  data: (string | number)[][];
} {
  return {
    headers: [
      "Email",
      "Phone",
      "Invoice",
      "Amount",
      "Paid On",
      "Mode",
      "Account",
      "Course",
      "Note",
    ],
    data: [
      [
        "learner@example.com",
        "9876543210",
        "",
        "15000",
        "04/12/2026",
        "UPI",
        "",
        "Medical Coding Course, 2026",
        "Leave Invoice blank to file a new paid record",
      ],
      [
        "",
        "",
        "INV-2026-0042",
        "5000",
        "04/12/2026",
        "Bank transfer",
        "",
        "",
        "With an invoice, the money pays that plan's instalments oldest first",
      ],
    ],
  };
}
