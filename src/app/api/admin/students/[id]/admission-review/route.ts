import { z } from "zod";
import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireApiStaff } from "@/lib/auth/api-guard";
import { confirmAdmission, rejectAdmission } from "@/server/services/student-detail-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  action: z.enum(["confirm", "reject"]),
  note: z.string().trim().max(1000).optional(),
});

/** Confirm a submitted admission, or send it back with a note to fix. */
export const POST = withRoute(async (req, { params }) => {
  await requireApiStaff();
  const id = String((await params).id);
  const { action, note } = schema.parse(await req.json().catch(() => ({})));
  if (action === "confirm") {
    await confirmAdmission(id);
    return ok({ message: "Admission confirmed — the learner has been told." });
  }
  await rejectAdmission(id, note ?? "");
  return ok({ message: "Sent back to the learner with your note." });
});
