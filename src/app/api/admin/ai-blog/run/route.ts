import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireApiPermission } from "@/lib/auth/api-guard";
import { PERMISSIONS } from "@/config/roles";
import { generateOneNow } from "@/server/services/ai-blog-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// A single post can take the better part of a minute while the model writes.
export const maxDuration = 120;

/** "Generate one now" — a live test of the brief from the admin screen. */
export const POST = withRoute(async () => {
  const user = await requireApiPermission(PERMISSIONS.MANAGE_HOMEPAGE);
  const post = await generateOneNow(user.id);
  return ok({ post, message: `Wrote “${post.title}”.` });
});
