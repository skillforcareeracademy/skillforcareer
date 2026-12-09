/**
 * Checks that "filter everything as per instructor" really narrows the three
 * list pages, and that it narrows them to the right person.
 *
 * The services already took an owner argument; what was missing was the
 * office's way of asking for it. So the risk here is not that the filter does
 * nothing — it is that it does the wrong thing: scopes to the wrong set, or
 * silently returns everything when somebody teaches nothing, which is the
 * failure that looks like success.
 *
 *   npx tsx --env-file=.env scripts/check-instructor-filters.ts
 */
import { prisma } from "../src/lib/prisma";
import { listQuizzesAdmin } from "../src/server/services/quiz-service";
import { listAssignmentsAdmin } from "../src/server/services/assignment-service";
import { listMaterials } from "../src/server/services/study-material-service";

async function report(label: string, ownerId?: string) {
  const [quizzes, assignments, materials] = await Promise.all([
    listQuizzesAdmin({ page: 1, pageSize: 500, ownerId }),
    listAssignmentsAdmin({ page: 1, pageSize: 500, instructorId: ownerId }),
    listMaterials({ sort: "sequence" }, ownerId),
  ]);
  console.log(
    `${label.padEnd(34)} quizzes ${String(quizzes.total).padStart(3)}` +
      `   assignments ${String(assignments.total).padStart(3)}` +
      `   material ${String(materials.length).padStart(3)}`,
  );
  return {
    quizzes: quizzes.total,
    assignments: assignments.total,
    materials: materials.length,
  };
}

async function main() {
  const all = await report("ALL (no filter)");

  const teachers = await prisma.user.findMany({
    where: { OR: [{ coursesAuthored: { some: {} } }, { batchesLed: { some: {} } }] },
    select: { id: true, name: true },
    take: 4,
  });

  let anyNarrowed = false;
  for (const t of teachers) {
    const got = await report(`↳ ${t.name}`, t.id);
    if (
      got.quizzes < all.quizzes ||
      got.assignments < all.assignments ||
      got.materials < all.materials
    ) {
      anyNarrowed = true;
    }
  }

  // The one that matters most: somebody who teaches nothing must see nothing,
  // not everything.
  const idle = await prisma.user.findFirst({
    where: {
      role: { is: { slug: "INSTRUCTOR" } },
      coursesAuthored: { none: {} },
      batchesLed: { none: {} },
    },
    select: { id: true, name: true },
  });
  const empty = idle
    ? await report(`↳ ${idle.name} (teaches nothing)`, idle.id)
    : await report("↳ nobody (made-up id)", "does-not-exist");

  console.log("");
  const checks: [string, boolean][] = [
    ["filtering narrows at least one list", anyNarrowed],
    [
      "somebody who teaches nothing sees nothing",
      empty.quizzes === 0 && empty.assignments === 0 && empty.materials === 0,
    ],
    [
      "unfiltered still shows the whole academy",
      all.quizzes > 0 || all.assignments > 0 || all.materials > 0,
    ],
  ];
  for (const [what, pass] of checks) console.log(`  ${pass ? "ok  " : "FAIL"} ${what}`);
  if (checks.some(([, p]) => !p)) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
