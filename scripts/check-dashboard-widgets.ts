/**
 * Runs every dashboard-widget query against the real database and prints what
 * came back.
 *
 * Worth having as a script rather than a one-off: the widget queries build
 * their `where` clauses as `Record<string, unknown>`, which is what lets one
 * function serve an admin and an instructor — but it also means `tsc` never
 * checks those field names. A typo like `scheduledStart` for `startsAt` would
 * compile cleanly and fail only when somebody opened the dashboard. This
 * executes each one, in the admin shape and the instructor shape, so that
 * failure happens here instead.
 *
 *   npx tsx --env-file=.env scripts/check-dashboard-widgets.ts
 */
import { prisma } from "../src/lib/prisma";
import {
  getDashboardFilterOptions,
  getDefaultedPayments,
  getEfficientScorers,
  getFirstAttemptLeaders,
  getRecentBatches,
  getRecentDiscussions,
  getReportedQuestionsByCourse,
  getTimeSpentLeaders,
  getTodayClasses,
  type DashboardScope,
} from "../src/server/services/dashboard-widgets-service";

function line(label: string, detail: string) {
  console.log(`  ${label.padEnd(26)} ${detail}`);
}

async function run(name: string, scope: DashboardScope) {
  console.log(`\n${name}  ${JSON.stringify(scope)}`);

  const classes = await getTodayClasses(scope, 6);
  line("today's classes", `${classes.items.length} of ${classes.total}`);
  for (const c of classes.items.slice(0, 2)) {
    line("", `· ${c.title} — ${c.instructor} — ${c.status}`);
  }

  const batches = await getRecentBatches(scope, 5);
  line("recent batches", `${batches.items.length} of ${batches.total}`);
  for (const b of batches.items.slice(0, 2)) {
    line("", `· ${b.name} — ${b.course} — ${b.enrolled}/${b.capacity ?? "∞"}`);
  }

  const fees = await getDefaultedPayments(scope, 5);
  line("defaulted fees", `${fees.items.length} of ${fees.total}`);
  for (const f of fees.items.slice(0, 2)) {
    line("", `· ${f.learner} — ₹${f.outstanding} — ${f.daysLate ?? "?"}d late`);
  }

  const discussions = await getRecentDiscussions(scope, 5, 7);
  line("new questions (7d)", `${discussions.items.length} of ${discussions.total}`);
  for (const d of discussions.items.slice(0, 2)) {
    line("", `· ${d.title.slice(0, 50)} — ${d.answered ? "answered" : "open"}`);
  }

  const reported = await getReportedQuestionsByCourse(scope, 5);
  line("reported questions", `${reported.items.length} courses, ${reported.total} open`);
  for (const r of reported.items.slice(0, 2)) {
    line("", `· ${r.course} — ${r.open} open`);
  }

  const first = await getFirstAttemptLeaders(scope, 5);
  line("first-attempt leaders", `${first.length}`);
  for (const a of first.slice(0, 2)) {
    line("", `· ${a.student} — ${a.percent}% (${a.score}/${a.maxScore}) — ${a.quiz}`);
  }

  const efficient = await getEfficientScorers(scope, 5);
  line("fewest-attempt leaders", `${efficient.length}`);
  for (const a of efficient.slice(0, 2)) {
    line("", `· ${a.student} — ${a.percent}% (${a.score}/${a.maxScore}) on attempt ${a.attemptNo}`);
  }

  const time = await getTimeSpentLeaders(scope, 5);
  line("time spent", `${time.length}`);
  for (const t of time.slice(0, 2)) {
    const h = (t.totalSeconds / 3600).toFixed(1);
    line("", `· ${t.student} — ${h}h (${t.lessonSeconds}s + ${t.quizSeconds}s)`);
  }

  const opts = await getDashboardFilterOptions(scope, !scope.instructorId);
  line(
    "filter options",
    `${opts.courses.length} courses, ${opts.batches.length} batches, ${opts.instructors.length} instructors`,
  );
}

async function main() {
  // The admin view: no scope at all.
  await run("ADMIN, unfiltered", {});

  // An admin narrowing to one course, and to one instructor — the two
  // filters that change the shape of the queries rather than just the rows.
  const course = await prisma.course.findFirst({ select: { id: true, title: true } });
  if (course) await run(`ADMIN, course=${course.title}`, { courseId: course.id });

  const batch = await prisma.batch.findFirst({ select: { id: true, name: true } });
  if (batch) await run(`ADMIN, batch=${batch.name}`, { batchId: batch.id });

  // An instructor's own dashboard: someone who actually teaches.
  const teacher = await prisma.user.findFirst({
    where: { OR: [{ coursesAuthored: { some: {} } }, { batchesLed: { some: {} } }] },
    select: { id: true, name: true },
  });
  if (teacher) await run(`INSTRUCTOR ${teacher.name}`, { instructorId: teacher.id });

  // And one who teaches nothing — the case that must come back empty rather
  // than falling through to the whole platform.
  const idle = await prisma.user.findFirst({
    where: {
      role: { is: { slug: "INSTRUCTOR" } },
      coursesAuthored: { none: {} },
      batchesLed: { none: {} },
    },
    select: { id: true, name: true },
  });
  if (idle) await run(`INSTRUCTOR ${idle.name} (teaches nothing)`, { instructorId: idle.id });
  else
    console.log(
      "\n(no instructor who teaches nothing — checking that case with a made-up id)",
    );
  if (!idle) await run("INSTRUCTOR nobody", { instructorId: "does-not-exist" });

  console.log("\nAll widget queries ran.");
}

main()
  .catch((e) => {
    console.error("\nFAILED:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
