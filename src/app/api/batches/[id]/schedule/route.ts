import { z } from "zod";
import { withRoute } from "@/lib/api/handler";
import { ok, created } from "@/lib/api/response";
import { requireBatchWrite } from "@/lib/auth/api-guard";
import { listSchedules, addSchedule } from "@/server/services/content-schedule-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const addSchema = z.object({
  kind: z.enum(["QUIZ", "MATERIAL", "ASSIGNMENT", "CURRICULUM"]),
  groupId: z.string().min(1).optional().nullable(),
  itemId: z.string().min(1).optional().nullable(),
  offsetDays: z.number().int().min(0).max(3650),
});

/** GET — everything scheduled to open for this cohort. */
export const GET = withRoute(async (_req, { params }) => {
  const id = String((await params).id);
  await requireBatchWrite(id);
  return ok({ schedules: await listSchedules(id) });
});

/** POST — schedule one folder or item to open `offsetDays` after the batch starts. */
export const POST = withRoute(async (req, { params }) => {
  const id = String((await params).id);
  const user = await requireBatchWrite(id);
  const input = addSchema.parse(await req.json().catch(() => ({})));
  await addSchedule(id, input, user.id);
  return created({ message: "Scheduled." });
});
