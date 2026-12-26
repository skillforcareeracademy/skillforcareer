import { withRoute } from "@/lib/api/handler";
import { created } from "@/lib/api/response";
import { requireApiPermission } from "@/lib/auth/api-guard";
import { PERMISSIONS } from "@/config/roles";
import { duplicateQuiz } from "@/server/services/quiz-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** The most copies one request makes. */
const MAX_COPIES = 50;

/**
 * Copy a quiz's setup — batches, named learners, folder, course and settings —
 * into fresh drafts with an empty question bank, ready to fill in.
 *
 * `count` makes several at once: "ek multi duplicate ka option do. Ye mujhse
 * puche kitne duplicate krne hain and mai 10 likhu to 10 duplicate bn jaayein."
 * Copies are made one after another so each gets its own title and number.
 */
export const POST = withRoute(async (req, { params }) => {
  const user = await requireApiPermission(PERMISSIONS.MANAGE_QUIZ);
  const body = (await req.json().catch(() => ({}))) as { count?: unknown };
  const asked = Math.floor(Number(body.count ?? 1));
  const count = Number.isFinite(asked) ? Math.min(MAX_COPIES, Math.max(1, asked)) : 1;

  const sourceId = String((await params).id);
  const ids: string[] = [];
  for (let i = 0; i < count; i++) ids.push(await duplicateQuiz(sourceId, user.id));

  return created({
    id: ids[0],
    ids,
    message:
      count === 1
        ? "Copied — batches and folder kept, questions cleared. Add the new questions, then Publish."
        : `${count} copies made — batches and folder kept, questions cleared. Each is a draft until you Publish it.`,
  });
});
