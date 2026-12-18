import { z } from "zod";
import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireApiLeadAdmin } from "@/lib/auth/api-guard";
import { bulkAssignLeads } from "@/server/services/lead-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  leadIds: z.array(z.string().min(1)).min(1).max(2000),
  // "" or null means un-assign (back to the open pool).
  assignedToId: z.string().optional().nullable(),
});

/** Assign many leads to one person (or clear the assignee) in a single action. */
export const POST = withRoute(async (req) => {
  await requireApiLeadAdmin();
  const { leadIds, assignedToId } = bodySchema.parse(await req.json().catch(() => ({})));
  const count = await bulkAssignLeads(leadIds, assignedToId?.trim() ? assignedToId.trim() : null);
  return ok({
    count,
    message:
      assignedToId && assignedToId.trim()
        ? `${count} lead${count === 1 ? "" : "s"} assigned.`
        : `${count} lead${count === 1 ? "" : "s"} un-assigned.`,
  });
});
