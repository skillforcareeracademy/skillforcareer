/**
 * What "Remove duplicates" would do to every quiz in the academy, under both
 * matching rules, without changing anything.
 *
 * Run before trusting the button: the risk is not that it misses a copy, it
 * is that it groups two genuinely different questions and offers to delete
 * one. The gap between the two columns below is where that risk lives.
 *
 *   npx tsx --env-file=.env scripts/check-duplicate-questions.ts
 */
import { prisma } from "../src/lib/prisma";
import { findDuplicateQuestions } from "../src/server/services/quiz-service";

async function main() {
  const quizzes = await prisma.quiz.findMany({
    orderBy: { createdAt: "desc" },
    select: { id: true, title: true, _count: { select: { questions: true } } },
  });

  let totalExact = 0;
  let totalText = 0;

  for (const q of quizzes) {
    if (q._count.questions < 2) continue;

    const exact = await findDuplicateQuestions(q.id, "exact");
    const text = await findDuplicateQuestions(q.id, "text");
    const nExact = exact.reduce((n, g) => n + g.removeIds.length, 0);
    const nText = text.reduce((n, g) => n + g.removeIds.length, 0);
    totalExact += nExact;
    totalText += nText;

    if (nExact === 0 && nText === 0) continue;

    console.log(
      `\n${q.title}  (${q._count.questions} questions)` +
        `\n  exact: ${nExact} duplicate(s) in ${exact.length} group(s)` +
        `\n  text : ${nText} duplicate(s) in ${text.length} group(s)`,
    );
    for (const g of exact.slice(0, 3)) {
      console.log(
        `    ×${g.removeIds.length + 1}${g.hasResponses ? " (answered)" : ""} ` +
          g.text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 90),
      );
    }
    // The ones only the looser rule catches — the dangerous column.
    const exactKeys = new Set(exact.map((g) => g.keepId));
    const onlyText = text.filter((g) => !exactKeys.has(g.keepId));
    for (const g of onlyText.slice(0, 3)) {
      console.log(
        `    text-only ×${g.removeIds.length + 1} ` +
          g.text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim().slice(0, 90),
      );
    }
  }

  console.log(
    `\nAcross ${quizzes.length} quizzes: ${totalExact} exact duplicates, ` +
      `${totalText} by question text alone.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
