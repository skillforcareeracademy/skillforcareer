import { withRoute } from "@/lib/api/handler";
import { requireApiStaff } from "@/lib/auth/api-guard";
import { csvResponse } from "@/lib/csv";
import { admissionsCsv } from "@/server/services/admission-document-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Every student's admission details as one spreadsheet. */
export const GET = withRoute(async () => {
  await requireApiStaff();
  const csv = await admissionsCsv();
  return csvResponse("admissions.csv", csv);
});
