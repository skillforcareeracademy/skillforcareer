import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireRole } from "@/lib/auth/require";
import { ROLES } from "@/config/roles";
import { getAdmissionDocument } from "@/server/services/admission-document-service";
import { getStudentDetail } from "@/server/services/student-detail-service";
import { PageHeader } from "@/components/shared/page-header";
import { ButtonLink } from "@/components/shared/button-link";
import { AdmissionDocumentView } from "@/components/admission/admission-document-view";
import { AdmissionReviewActions } from "@/components/admission/admission-review-actions";

export const metadata: Metadata = { title: "Admission details" };
export const dynamic = "force-dynamic";

/** The office's copy of a learner's admission details — viewable and printable any time. */
export default async function AdminAdmissionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  const { id } = await params;

  let doc;
  try {
    doc = await getAdmissionDocument(id);
  } catch {
    notFound();
  }
  const review = await getStudentDetail(id);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`${doc.student.name} — admission details`}
        description="The learner's admission record. Use Download PDF to save a copy."
        actions={
          <ButtonLink href={`/admin/users/${id}`} variant="ghost">
            <ArrowLeft className="size-4" /> Profile
          </ButtonLink>
        }
      />
      <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3">
        <span className="text-sm font-medium">Admission review:</span>
        <AdmissionReviewActions
          userId={id}
          status={review.admissionStatus}
          reviewNote={review.reviewNote}
        />
      </div>
      <AdmissionDocumentView doc={doc} />
    </div>
  );
}
