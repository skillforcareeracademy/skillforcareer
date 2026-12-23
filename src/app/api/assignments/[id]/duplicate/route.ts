import { withRoute } from "@/lib/api/handler";
import { created } from "@/lib/api/response";
import { requireAssignmentWrite } from "@/lib/auth/api-guard";
import { duplicateAssignment } from "@/server/services/assignment-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Copy an assignment — its course, batches, named learners, folders and
 * settings — into a fresh one with an empty question bank (like a quiz), opened
 * hidden until the office sets when it should go live. Staff anywhere;
 * instructors only on their own courses.
 */
export const POST = withRoute(async (_req, { params }) => {
  const id = String((await params).id);
  const user = await requireAssignmentWrite(id);
  const newId = await duplicateAssignment(id, user.id);
  return created({
    id: newId,
    message: "Copied — batches and folder kept, questions cleared. Add the questions, then set when it opens.",
  });
});
