import { z } from "zod";
import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireQuizWrite } from "@/lib/auth/api-guard";
import {
  findDuplicateQuestions,
  removeDuplicateQuestions,
  type DuplicateMatch,
} from "@/server/services/quiz-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const matchSchema = z.enum(["exact", "text"]).default("exact");

function matchFrom(value: string | null): DuplicateMatch {
  return matchSchema.parse(value ?? undefined);
}

/**
 * What a "Remove duplicates" would take off this paper.
 *
 * A separate read from the delete on purpose: on a 200-question mock exam
 * nobody should be asked to approve a deletion they cannot see first.
 */
export const GET = withRoute(async (req, { params }) => {
  const quizId = String((await params).id);
  await requireQuizWrite(quizId);

  const match = matchFrom(new URL(req.url).searchParams.get("match"));
  const groups = await findDuplicateQuestions(quizId, match);

  return ok({
    match,
    groups: groups.map((g) => ({
      text: g.text,
      copies: g.removeIds.length + 1,
      hasResponses: g.hasResponses,
    })),
    duplicates: groups.reduce((n, g) => n + g.removeIds.length, 0),
    answered: groups.filter((g) => g.hasResponses).length,
  });
});

/** Remove them, keeping the earliest copy of each. */
export const DELETE = withRoute(async (req, { params }) => {
  const quizId = String((await params).id);
  await requireQuizWrite(quizId);

  const match = matchFrom(new URL(req.url).searchParams.get("match"));
  const { removed, groups } = await removeDuplicateQuestions(quizId, match);

  return ok({
    removed,
    groups,
    message:
      removed === 0
        ? "No duplicate questions found."
        : `${removed} duplicate question${removed === 1 ? "" : "s"} removed.`,
  });
});
