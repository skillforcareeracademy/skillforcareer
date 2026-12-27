import { z } from "zod";
import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireQuizWrite } from "@/lib/auth/api-guard";
import { publishQuiz, setQuizPublic } from "@/server/services/quiz-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Either { publish } (live for learners) or { isPublic } (the free taster on
// the website's /quizzes page, which needs the quiz published too).
const bodySchema = z.union([
  z.object({ publish: z.boolean() }),
  z.object({ isPublic: z.boolean() }),
]);

export const POST = withRoute(async (req, { params }) => {
  const id = String((await params).id);
  await requireQuizWrite(id);
  const body = bodySchema.parse(await req.json().catch(() => ({})));
  if ("isPublic" in body) {
    await setQuizPublic(id, body.isPublic);
    return ok({
      message: body.isPublic
        ? "Quiz is now free on the website."
        : "Quiz removed from the website.",
    });
  }
  await publishQuiz(id, body.publish);
  return ok({ message: body.publish ? "Quiz published." : "Quiz unpublished." });
});
