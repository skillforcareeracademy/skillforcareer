import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/require";
import { getAdmissionDocument } from "@/server/services/admission-document-service";
import { PageHeader } from "@/components/shared/page-header";
import { AdmissionDocumentView } from "@/components/admission/admission-document-view";

export const metadata: Metadata = { title: "Admission details" };
export const dynamic = "force-dynamic";

/** A learner's own admission record, to view and download as a PDF. */
export default async function StudentAdmissionPage() {
  const user = await requireUser();
  const doc = await getAdmissionDocument(user.id);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Your admission details"
        description="Your admission record with the academy. Use Download PDF to save a copy."
      />
      <AdmissionDocumentView doc={doc} />
    </div>
  );
}
