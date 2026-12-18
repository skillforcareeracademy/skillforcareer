import { withRoute } from "@/lib/api/handler";
import { created } from "@/lib/api/response";
import { requireApiPermission } from "@/lib/auth/api-guard";
import { PERMISSIONS } from "@/config/roles";
import { duplicateQuiz } from "@/server/services/quiz-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Copy a quiz's setup — batches, named learners, folder, course and settings —
 * into a fresh draft with an empty question bank, ready to fill in.
 */
export const POST = withRoute(async (_req, { params }) => {
  const user = await requireApiPermission(PERMISSIONS.MANAGE_QUIZ);
  const id = await duplicateQuiz(String((await params).id), user.id);
  return created({
    id,
    message: "Copied — batches and folder kept, questions cleared. Add the new questions, then Publish.",
  });
});
