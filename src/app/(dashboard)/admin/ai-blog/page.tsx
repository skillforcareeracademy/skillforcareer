import type { Metadata } from "next";
import { requirePermission } from "@/lib/auth/require";
import { PERMISSIONS } from "@/config/roles";
import { getAiBlogAdminData } from "@/server/services/ai-blog-service";
import { AiBlogClient } from "@/components/admin/ai-blog/ai-blog-client";

export const metadata: Metadata = { title: "AI blog" };
export const dynamic = "force-dynamic";

export default async function AiBlogPage() {
  await requirePermission(PERMISSIONS.MANAGE_HOMEPAGE);
  const data = await getAiBlogAdminData();
  return <AiBlogClient data={data} />;
}
