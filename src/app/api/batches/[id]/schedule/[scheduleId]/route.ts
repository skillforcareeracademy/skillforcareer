import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireBatchWrite } from "@/lib/auth/api-guard";
import { removeSchedule } from "@/server/services/content-schedule-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Remove one scheduled release. */
export const DELETE = withRoute(async (_req, { params }) => {
  const p = await params;
  await requireBatchWrite(String(p.id));
  await removeSchedule(String(p.scheduleId));
  return ok({ message: "Removed." });
});
