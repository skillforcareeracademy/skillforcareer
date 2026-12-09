import { cookies } from "next/headers";
import { z } from "zod";
import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { AppError } from "@/lib/api/errors";
import { getCurrentSession } from "@/lib/auth/session";
import {
  TASTER_COOKIE,
  allowanceFor,
  decodeTaster,
  encodeTaster,
} from "@/lib/public-quiz-gate";
import { markPublicAttempt } from "@/server/services/public-quiz-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  /** questionId → chosen option ids. */
  answers: z.record(z.string(), z.array(z.string()).max(20)).default({}),
});

/**
 * Mark a taster quiz and spend one of the visitor's goes.
 *
 * No sign-in required, and nothing about the person is stored: the only
 * record is the count in their own cookie. The allowance is checked here as
 * well as on the page, because the page is a suggestion and this is the
 * thing that actually hands back the answers.
 */
export const POST = withRoute(async (req, { params }) => {
  const quizId = String((await params).id);
  const { answers } = schema.parse(await req.json().catch(() => ({})));

  const jar = await cookies();
  const state = decodeTaster(jar.get(TASTER_COOKIE)?.value);
  const session = await getCurrentSession();
  const allowance = allowanceFor(state, Boolean(session), quizId);

  if (!allowance.canTake) {
    throw AppError.forbidden(
      allowance.wall === "REGISTER"
        ? "Create a free account to carry on — it takes a minute and opens two more quizzes."
        : "You've used your free quizzes. Enrol on a course for the full question bank.",
    );
  }

  const result = await markPublicAttempt(quizId, answers);

  // Spend the go only once it has actually been marked, and only the first
  // time for this quiz — refreshing a result must not cost another.
  if (!state.done.includes(quizId)) {
    state.done.push(quizId);
    jar.set(TASTER_COOKIE, encodeTaster(state), {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 180,
    });
  }

  const after = allowanceFor(state, Boolean(session));

  return ok({
    result,
    used: after.used,
    limit: after.limit,
    /** What to offer them next, now that this one is spent. */
    next: after.canTake ? "MORE" : after.wall,
  });
});
