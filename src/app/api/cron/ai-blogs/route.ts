import { withRoute } from "@/lib/api/handler";
import { ok, fail } from "@/lib/api/response";
import { cronCallerAllowed } from "@/lib/cron-auth";
import { runAiBlogSweep } from "@/server/services/ai-blog-service";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Several posts, each a model round-trip — give the sweep room to finish.
export const maxDuration = 300;

/**
 * The daily AI-blog sweep. Wired from the VPS cron (`/opt/sfc-cron/run.sh
 * /api/cron/ai-blogs`), authenticated with the Bearer CRON_SECRET like the other
 * sweeps. Writes the day's posts from the saved brief and publishes them — "post
 * automatically on daily basis … no manual intervention".
 */
async function run(req: Request) {
  if (!cronCallerAllowed(req)) {
    return fail("UNAUTHORIZED", "Invalid cron secret.", 401);
  }
  const result = await runAiBlogSweep();
  logger.info("cron.ai_blogs", {
    ran: result.ran,
    created: result.created,
    reason: result.reason,
  });
  return ok(result);
}

export const GET = withRoute((req) => run(req));
export const POST = withRoute((req) => run(req));
