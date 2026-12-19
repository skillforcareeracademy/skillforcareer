import type { Metadata } from "next";
import { ArrowLeft, Download } from "lucide-react";
import { requireRole } from "@/lib/auth/require";
import { ROLES } from "@/config/roles";
import { listAllAdmissions } from "@/server/services/admission-document-service";
import { PageHeader } from "@/components/shared/page-header";
import { ButtonLink } from "@/components/shared/button-link";
import { Button } from "@/components/ui/button";
import { AdmissionBulkPrint } from "@/components/admission/admission-document-view";

export const metadata: Metadata = { title: "All admissions" };
export const dynamic = "force-dynamic";

/** Every learner's admission sheet on one page — Download all saves them as one PDF. */
export default async function AllAdmissionsPrintPage() {
  await requireRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  const docs = await listAllAdmissions();

  return (
    <div className="space-y-6">
      <PageHeader
        title="All admissions"
        description="Every student's admission record. Use Download all to save them as a single PDF."
        actions={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button
              variant="outline"
              nativeButton={false}
              render={<a href="/api/admin/admissions/export" />}
            >
              <Download className="size-4" /> Export CSV
            </Button>
            <ButtonLink href="/admin/users" variant="ghost">
              <ArrowLeft className="size-4" /> Users
            </ButtonLink>
          </div>
        }
      />
      <AdmissionBulkPrint docs={docs} />
    </div>
  );
}
