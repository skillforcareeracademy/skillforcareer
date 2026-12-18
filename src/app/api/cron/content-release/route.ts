import { withRoute } from "@/lib/api/handler";
import { ok, fail } from "@/lib/api/response";
import { cronCallerAllowed } from "@/lib/cron-auth";
import { releaseScheduledContent } from "@/server/services/content-schedule-service";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Daily sweep that opens scheduled content to its cohort once its day has come
 * (`batch.startDate + offsetDays`). Same Bearer CRON_SECRET contract as the
 * other sweeps. Run it once a day on the box.
 */
async function run(req: Request) {
  if (!cronCallerAllowed(req)) {
    return fail("UNAUTHORIZED", "Invalid cron secret.", 401);
  }
  const result = await releaseScheduledContent();
  logger.info("cron.content_release", { ...result });
  return ok(result);
}

export const GET = withRoute(async (req) => run(req));
export const POST = withRoute(async (req) => run(req));
