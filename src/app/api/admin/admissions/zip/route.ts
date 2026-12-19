import { withRoute } from "@/lib/api/handler";
import { requireApiStaff } from "@/lib/auth/api-guard";
import { streamAdmissionsZip } from "@/server/pdf/admission-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Every student's admission sheet as its own PDF, streamed together in a ZIP. */
export const GET = withRoute(async () => {
  await requireApiStaff();
  return streamAdmissionsZip();
});
