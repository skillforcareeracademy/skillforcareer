import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireApiPermission } from "@/lib/auth/api-guard";
import { PERMISSIONS } from "@/config/roles";
import { aiBlogConfigSchema } from "@/lib/validations/ai-blog";
import { getAiBlogAdminData, saveAiBlogConfig } from "@/server/services/ai-blog-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withRoute(async () => {
  await requireApiPermission(PERMISSIONS.MANAGE_HOMEPAGE);
  return ok(await getAiBlogAdminData());
});

export const PATCH = withRoute(async (req) => {
  const user = await requireApiPermission(PERMISSIONS.MANAGE_HOMEPAGE);
  const input = aiBlogConfigSchema.parse(await req.json().catch(() => ({})));
  await saveAiBlogConfig(input, user.id);
  return ok({ message: "Saved." });
});
