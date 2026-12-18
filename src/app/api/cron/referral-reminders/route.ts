import { withRoute } from "@/lib/api/handler";
import { ok, fail } from "@/lib/api/response";
import { cronCallerAllowed } from "@/lib/cron-auth";
import { runReferralReminders } from "@/server/services/referral-service";
import { logger } from "@/lib/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Weekly nudge to every active learner to share their referral code — "har week
 * student ko reminder jaana chahiye." Same Bearer CRON_SECRET contract as the
 * other sweeps, so it runs on any cron runner. Schedule it weekly on the box.
 */
async function run(req: Request) {
  if (!cronCallerAllowed(req)) {
    return fail("UNAUTHORIZED", "Invalid cron secret.", 401);
  }
  const result = await runReferralReminders();
  logger.info("cron.referral_reminders", { ...result });
  return ok(result);
}

export const GET = withRoute(async (req) => run(req));
export const POST = withRoute(async (req) => run(req));
