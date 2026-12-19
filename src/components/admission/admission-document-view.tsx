"use client";

import Image from "next/image";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AdmissionDocument } from "@/server/services/admission-document-service";

/**
 * The printable admission record. Nothing is generated on the server — the sheet
 * the office keeps comes straight from the browser's "Save as PDF", the same way
 * the report card prints. `AdmissionCard` is the sheet itself (reused for the
 * all-students print), and the views below add the print button and the rules
 * that hide the panel chrome so only the card(s) reach the paper.
 */
function Field({ label, value }: { label: string; value: string | null | undefined }) {
  return (
    <div className="break-inside-avoid border-b border-dashed border-neutral-200 py-1.5">
      <p className="text-[11px] font-medium tracking-wide text-neutral-500 uppercase">
        {label}
      </p>
      <p className="text-sm text-neutral-900">{value?.trim() ? value : "—"}</p>
    </div>
  );
}

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export function AdmissionCard({
  doc,
  className,
}: {
  doc: AdmissionDocument;
  className?: string;
}) {
  const s = doc.student;
  return (
    <div
      className={cn(
        "mx-auto max-w-3xl rounded-xl border bg-white p-8 text-neutral-900 shadow-sm",
        className,
      )}
    >
      <div className="mb-6 flex items-center justify-between gap-4 border-b border-neutral-200 pb-4">
        <div className="flex items-center gap-3">
          {doc.logoUrl && (
            <Image
              src={doc.logoUrl}
              alt={doc.academyName}
              width={140}
              height={40}
              className="h-9 w-auto object-contain"
              unoptimized
            />
          )}
        </div>
        <div className="text-right">
          <h1 className="text-lg font-bold">{doc.academyName}</h1>
          <p className="text-xs text-neutral-500">Student Admission Details</p>
        </div>
      </div>

      <h2 className="mb-2 text-sm font-semibold text-neutral-700">Student</h2>
      <div className="grid gap-x-8 gap-y-0 sm:grid-cols-2">
        <Field label="Full name" value={s.name} />
        <Field label="Father's / Guardian's name" value={s.fatherName} />
        <Field label="Email" value={s.email} />
        <Field label="Mobile" value={s.phone} />
        <Field label="WhatsApp" value={s.whatsapp} />
        <Field label="Alternate phone" value={s.alternatePhone} />
        <Field label="Gender" value={s.gender} />
        <Field label="Guardian phone" value={s.guardianPhone} />
        <Field label="ID proof" value={s.idProof} />
        <Field label="Address" value={s.address} />
      </div>

      <h2 className="mt-5 mb-2 text-sm font-semibold text-neutral-700">Education &amp; status</h2>
      <div className="grid gap-x-8 gap-y-0 sm:grid-cols-2">
        <Field label="Highest qualification" value={s.highestQualification} />
        <Field label="Specialization / stream" value={s.specialization} />
        <Field label="College / university" value={s.collegeName} />
        <Field label="Passing year" value={s.passingYear != null ? String(s.passingYear) : null} />
        <Field label="Current status" value={s.jobStatus} />
      </div>

      <h2 className="mt-5 mb-2 text-sm font-semibold text-neutral-700">Enrolment</h2>
      {doc.enrollments.length === 0 ? (
        <p className="text-sm text-neutral-500">No course enrolment yet.</p>
      ) : (
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-neutral-300 text-left text-[11px] tracking-wide text-neutral-500 uppercase">
              <th className="py-1.5 pr-3 font-medium">Course</th>
              <th className="py-1.5 pr-3 font-medium">Batch</th>
              <th className="py-1.5 pr-3 font-medium">Status</th>
              <th className="py-1.5 font-medium">Enrolled on</th>
            </tr>
          </thead>
          <tbody>
            {doc.enrollments.map((e, i) => (
              <tr key={i} className="border-b border-dashed border-neutral-200">
                <td className="py-1.5 pr-3">{e.courseTitle}</td>
                <td className="py-1.5 pr-3">{e.batchName ?? "—"}</td>
                <td className="py-1.5 pr-3 capitalize">{e.status.toLowerCase()}</td>
                <td className="py-1.5">{fmtDate(e.enrolledAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {!s.submitted && (
        <p className="mt-5 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Note: the student hasn't submitted their full profile yet — some fields may be blank.
        </p>
      )}

      <p className="mt-6 border-t border-neutral-200 pt-3 text-[11px] text-neutral-400">
        Generated on {fmtDate(doc.generatedOn)} · {doc.academyName}
      </p>
    </div>
  );
}

const PRINT_CSS = (id: string) => `@page { size: A4 portrait; margin: 12mm; }
@media print {
  html, body { background: #fff !important; }
  body * { visibility: hidden !important; }
  #${id}, #${id} * { visibility: visible !important; }
  #${id} { position: absolute !important; left: 0; top: 0; right: 0; margin: 0 !important; max-width: none !important; }
  #${id} .admission-sheet { border: 0 !important; box-shadow: none !important; max-width: none !important; break-after: page; }
  #${id} .admission-sheet:last-child { break-after: auto; }
}`;

/** One learner's admission record, with a Download PDF button. */
export function AdmissionDocumentView({ doc }: { doc: AdmissionDocument }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end print:hidden">
        <Button variant="outline" onClick={() => window.print()}>
          <Download className="size-4" /> Download PDF
        </Button>
      </div>
      <div id="admission-doc">
        <AdmissionCard doc={doc} className="admission-sheet" />
      </div>
      <style>{PRINT_CSS("admission-doc")}</style>
    </div>
  );
}

/** Every student's admission record on one printable sheet (one per page). */
export function AdmissionBulkPrint({ docs }: { docs: AdmissionDocument[] }) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 print:hidden">
        <p className="text-muted-foreground text-sm">
          {docs.length} student{docs.length === 1 ? "" : "s"} — one admission sheet each.
        </p>
        <Button variant="outline" onClick={() => window.print()}>
          <Download className="size-4" /> Download all as PDF
        </Button>
      </div>
      <div id="admission-bulk" className="space-y-6">
        {docs.map((d, i) => (
          <AdmissionCard key={i} doc={d} className="admission-sheet" />
        ))}
      </div>
      <style>{PRINT_CSS("admission-bulk")}</style>
    </div>
  );
}
