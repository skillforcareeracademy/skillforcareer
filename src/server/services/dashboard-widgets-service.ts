// What the office wants on the dashboard the moment it opens.
//
// "Dashboard pr sabse upar today's classes dikhao sabhi instructors ki",
// "Recent 5 batches dikhao", "Default payment list dikhni chahiye",
// "Discussion me koi new question aaya hai to wo dashboard pr dikhe — recent
// one week", "jo questions report krte hain students wo mujhe course wise
// dashboard pr dikhe".
//
// And who sees what: "Instructor ko ye sab sirf dashboard pr uski cheezen
// dikhe and mujhe dashboard pr sabki dikhein. With an option to filter
// everything as per instructor, courses, batches…".
//
// So every read takes the same `DashboardScope`. An admin passes an empty one
// and sees the platform; an instructor's is built from their own id and they
// see their own work. Crucially the scope is applied in the QUERY, not by
// filtering afterwards — an instructor's dashboard must not fetch a hundred
// other people's classes and then hide them, because that is the version that
// leaks the day somebody adds a count or a total.
//
// Each read is capped and ordered by the thing that makes it useful: the next
// class first, the newest batch first, the longest-overdue payment first.
// Each also reports a total, so a "View all" link can say how many more there
// are rather than implying the five it shows are everything.

import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

export interface DashboardScope {
  /**
   * Limit everything to one instructor's work. Undefined means no limit —
   * the admin view. An instructor's own dashboard always sets it to their id,
   * and an admin may set it to anyone's to look through their eyes.
   */
  instructorId?: string;
  courseId?: string;
  batchId?: string;
}

/** Midnight-to-midnight for the server's day. */
// "Today" is the academy's day in India, not the server's. The VPS runs in
// UTC, so `setHours(0,...)` floored to the wrong midnight and a 10:30 AM IST
// class landed under the previous UTC day (and read back as "5:00 AM"). Floor
// in IST and return the two instants as UTC, which is what the DB stores.
const IST_OFFSET_MS = 330 * 60_000; // Asia/Kolkata, +05:30
function todayRange(now = new Date()) {
  const shifted = new Date(now.getTime() + IST_OFFSET_MS);
  shifted.setUTCHours(0, 0, 0, 0);
  const from = new Date(shifted.getTime() - IST_OFFSET_MS);
  const to = new Date(from.getTime() + 24 * 60 * 60_000);
  return { from, to };
}

/**
 * The courses an instructor is responsible for: the ones they own, plus any
 * whose batch they teach or assist on. Used to scope things that hang off a
 * course rather than off a person — discussions and reported questions.
 */
async function courseIdsFor(instructorId: string): Promise<string[]> {
  const [owned, viaBatch, viaAssist] = await Promise.all([
    prisma.course.findMany({ where: { instructorId }, select: { id: true } }),
    prisma.batch.findMany({ where: { instructorId }, select: { courseId: true } }),
    prisma.batchInstructor.findMany({
      where: { userId: instructorId },
      select: { batch: { select: { courseId: true } } },
    }),
  ]);

  return [
    ...new Set([
      ...owned.map((c) => c.id),
      ...viaBatch.map((b) => b.courseId),
      ...viaAssist.map((b) => b.batch.courseId),
    ]),
  ];
}

/**
 * A course filter for a scope.
 *
 * Returns undefined when nothing should be narrowed, and an impossible filter
 * when an instructor teaches nothing — which must show an empty panel, not
 * the whole platform. Getting that backwards is the classic scoping bug.
 */
async function courseFilter(scope: DashboardScope): Promise<{ in: string[] } | string | undefined> {
  if (scope.courseId) return scope.courseId;
  if (!scope.instructorId) return undefined;
  const ids = await courseIdsFor(scope.instructorId);
  return { in: ids.length ? ids : ["__none__"] };
}

// ── Today's classes ────────────────────────────────────────────────────────

export interface TodayClass {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  status: string;
  instructor: string;
  course: string | null;
  batch: string | null;
  isOffline: boolean;
  /** First few learners in the class's batch, so the office can tell whose it is. */
  students: string[];
  /** How many are enrolled in that batch in all (names show the first handful). */
  studentCount: number;
}

/** Up to this many names are shown inline; the rest fold into "+N more". */
const NAME_PREVIEW = 8;
const ACTIVE_ENROLMENT = {
  status: { in: ["ACTIVE", "COMPLETED"] as ("ACTIVE" | "COMPLETED")[] },
};

/**
 * Every class scheduled today — all instructors for an admin, only their own
 * for an instructor.
 *
 * An instructor's classes are the ones they host OR whose batch is theirs;
 * co-teaching through BatchInstructor counts too, or an assistant's dashboard
 * would be empty on a day they are teaching.
 */
export async function getTodayClasses(
  scope: DashboardScope = {},
  limit = 6,
): Promise<{ items: TodayClass[]; total: number }> {
  const { from, to } = todayRange();

  const where: Record<string, unknown> = {
    scheduledStart: { gte: from, lt: to },
    status: { not: "CANCELLED" },
  };
  if (scope.courseId) where.courseId = scope.courseId;
  if (scope.batchId) where.batchId = scope.batchId;
  if (scope.instructorId) {
    where.OR = [
      { hostId: scope.instructorId },
      { batch: { instructorId: scope.instructorId } },
      { batch: { associates: { some: { userId: scope.instructorId } } } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.meeting.findMany({
      where,
      orderBy: { scheduledStart: "asc" },
      take: limit,
      select: {
        id: true,
        title: true,
        scheduledStart: true,
        scheduledEnd: true,
        status: true,
        location: true,
        host: { select: { name: true } },
        course: { select: { title: true } },
        batch: {
          select: {
            name: true,
            enrolledCount: true,
            enrollments: {
              where: ACTIVE_ENROLMENT,
              take: NAME_PREVIEW,
              orderBy: { createdAt: "asc" },
              select: { user: { select: { name: true } } },
            },
          },
        },
      },
    }),
    prisma.meeting.count({ where }),
  ]);

  return {
    total,
    items: rows.map((m) => ({
      id: m.id,
      title: m.title,
      startsAt: m.scheduledStart,
      endsAt: m.scheduledEnd,
      status: m.status,
      instructor: m.host?.name ?? "Unassigned",
      course: m.course?.title ?? null,
      batch: m.batch?.name ?? null,
      // A venue is what separates an offline class from a live one here.
      isOffline: Boolean(m.location),
      students: m.batch?.enrollments.map((e) => e.user.name) ?? [],
      studentCount: m.batch?.enrolledCount ?? 0,
    })),
  };
}

// ── Recent batches ─────────────────────────────────────────────────────────

export interface RecentBatch {
  id: string;
  name: string;
  code: string;
  status: string;
  course: string;
  instructor: string | null;
  enrolled: number;
  capacity: number | null;
  startDate: Date | null;
  endDate: Date | null;
  /** First few learners, so a batch is recognisable without opening it. */
  students: string[];
  /** Classes held (ended) out of how many the batch has on its calendar. */
  classesHeld: number;
  classesTotal: number;
}

export async function getRecentBatches(
  scope: DashboardScope = {},
  limit = 5,
): Promise<{ items: RecentBatch[]; total: number }> {
  const where: Record<string, unknown> = {};
  if (scope.courseId) where.courseId = scope.courseId;
  if (scope.batchId) where.id = scope.batchId;
  if (scope.instructorId) {
    where.OR = [
      { instructorId: scope.instructorId },
      { associates: { some: { userId: scope.instructorId } } },
    ];
  }

  const [rows, total] = await Promise.all([
    prisma.batch.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        name: true,
        code: true,
        status: true,
        enrolledCount: true,
        capacity: true,
        startDate: true,
        endDate: true,
        course: { select: { title: true } },
        instructor: { select: { name: true } },
        enrollments: {
          where: ACTIVE_ENROLMENT,
          take: NAME_PREVIEW,
          orderBy: { createdAt: "asc" },
          select: { user: { select: { name: true } } },
        },
        _count: { select: { meetings: true } },
      },
    }),
    prisma.batch.count({ where }),
  ]);

  // Held classes for the whole page in one grouped query, not one per batch.
  const heldByBatch = new Map<string, number>();
  if (rows.length) {
    const held = await prisma.meeting.groupBy({
      by: ["batchId"],
      where: { batchId: { in: rows.map((b) => b.id) }, status: "ENDED" },
      _count: { _all: true },
    });
    for (const h of held) if (h.batchId) heldByBatch.set(h.batchId, h._count._all);
  }

  return {
    total,
    items: rows.map((b) => ({
      id: b.id,
      name: b.name,
      code: b.code,
      status: b.status,
      course: b.course?.title ?? "—",
      instructor: b.instructor?.name ?? null,
      enrolled: b.enrolledCount,
      capacity: b.capacity,
      startDate: b.startDate,
      endDate: b.endDate,
      students: b.enrollments.map((e) => e.user.name),
      classesHeld: heldByBatch.get(b.id) ?? 0,
      classesTotal: b._count.meetings,
    })),
  };
}

// ── Defaulted fees ─────────────────────────────────────────────────────────

export interface DefaultedPayment {
  id: string;
  learner: string;
  course: string | null;
  outstanding: number;
  nextDueAt: Date | null;
  daysLate: number | null;
}

/**
 * Fees that have gone into default.
 *
 * Admin-only by nature — an instructor has no business seeing what a learner
 * owes — so the dashboard does not render it for them. It still honours a
 * course filter, for an admin narrowing to one course.
 */
export async function getDefaultedPayments(
  scope: DashboardScope = {},
  limit = 5,
): Promise<{ items: DefaultedPayment[]; total: number }> {
  const where: Record<string, unknown> = { status: "DEFAULTED" };
  if (scope.courseId) where.courseId = scope.courseId;

  const [rows, total] = await Promise.all([
    prisma.payment.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        amount: true,
        user: { select: { name: true } },
        course: { select: { title: true } },
        installments: {
          where: { status: { in: ["SCHEDULED", "OVERDUE"] } },
          orderBy: { dueDate: "asc" },
          select: { dueDate: true, amount: true, paidAmount: true },
        },
      },
    }),
    prisma.payment.count({ where }),
  ]);

  const now = Date.now();
  return {
    total,
    items: rows.map((p) => {
      const owed = p.installments.reduce(
        (sum: number, i) => sum + (Number(i.amount) - Number(i.paidAmount)),
        0,
      );
      const next = p.installments[0]?.dueDate ?? null;
      return {
        id: p.id,
        learner: p.user?.name ?? "—",
        course: p.course?.title ?? null,
        // Falls back to the payment total when no instalment is outstanding,
        // so a defaulted one-off still shows a figure rather than zero.
        outstanding: owed > 0 ? owed : Number(p.amount),
        nextDueAt: next,
        daysLate: next ? Math.max(0, Math.floor((now - next.getTime()) / 86_400_000)) : null,
      };
    }),
  };
}

// ── New discussion questions ───────────────────────────────────────────────

export interface NewDiscussion {
  id: string;
  title: string;
  askedBy: string;
  course: string | null;
  isReply: boolean;
  answered: boolean;
  createdAt: Date;
}

/**
 * Questions asked in discussions over the last week.
 *
 * Replies are included but marked: a reply on somebody else's thread may
 * still need an eye, but it is not a new question and the panel should not
 * pretend it is.
 */
export async function getRecentDiscussions(
  scope: DashboardScope = {},
  limit = 5,
  days = 7,
): Promise<{ items: NewDiscussion[]; total: number }> {
  const since = new Date(Date.now() - days * 86_400_000);
  const where: Record<string, unknown> = { createdAt: { gte: since } };

  const course = await courseFilter(scope);
  if (course) where.courseId = course;

  const [rows, total] = await Promise.all([
    prisma.discussion.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        title: true,
        body: true,
        parentId: true,
        isResolved: true,
        createdAt: true,
        user: { select: { name: true } },
        course: { select: { title: true } },
        _count: { select: { replies: true } },
      },
    }),
    prisma.discussion.count({ where }),
  ]);

  return {
    total,
    items: rows.map((d) => ({
      id: d.id,
      // Threads often carry only a body, so its first line stands in.
      title: d.title?.trim() || d.body.trim().split("\n")[0].slice(0, 110) || "(no text)",
      askedBy: d.user?.name ?? "—",
      course: d.course?.title ?? null,
      isReply: d.parentId != null,
      answered: d.isResolved || d._count.replies > 0,
      createdAt: d.createdAt,
    })),
  };
}

// ── Reported questions, by course ──────────────────────────────────────────

export interface ReportedByCourse {
  courseId: string | null;
  course: string;
  open: number;
  newestAt: Date;
}

/**
 * Questions learners have reported, grouped by course.
 *
 * "course wise" is the right shape: a report is nearly always about a quiz in
 * one course, and the office wants to know which course needs attention
 * rather than reading thirty individual complaints.
 *
 * Grouped in application code rather than SQL because the course is two
 * relations away (review -> quiz -> course) and only the OPEN ones matter,
 * which is a small set.
 */
export async function getReportedQuestionsByCourse(
  scope: DashboardScope = {},
  limit = 5,
): Promise<{ items: ReportedByCourse[]; total: number }> {
  const where: Record<string, unknown> = { status: "OPEN" };

  const course = await courseFilter(scope);
  if (course) where.quiz = { courseId: course };

  const rows = await prisma.questionReview.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    select: {
      createdAt: true,
      quiz: { select: { course: { select: { id: true, title: true } } } },
    },
  });

  const byCourse = new Map<string, ReportedByCourse>();
  for (const r of rows) {
    const c = r.quiz?.course ?? null;
    const key = c?.id ?? "__none";
    const existing = byCourse.get(key);
    if (existing) {
      existing.open += 1;
      if (r.createdAt > existing.newestAt) existing.newestAt = r.createdAt;
    } else {
      byCourse.set(key, {
        courseId: c?.id ?? null,
        course: c?.title ?? "No course",
        open: 1,
        newestAt: r.createdAt,
      });
    }
  }

  const items = [...byCourse.values()].sort((a, b) => b.open - a.open);
  return { items: items.slice(0, limit), total: rows.length };
}

// ── Filter options ─────────────────────────────────────────────────────────

/**
 * What the dashboard's filter bar offers.
 *
 * Scoped like everything else: an instructor filtering their own dashboard is
 * offered only their own courses and batches, so the control cannot be used
 * to discover what else exists.
 *
 * `withInstructors` is separate from the scope on purpose. An admin looking
 * through one instructor's eyes sets `scope.instructorId` — which must narrow
 * the course and batch lists, but must NOT empty the instructor picker they
 * just used, or there is no way back to anybody else. So the caller states
 * who is asking: an admin always wants the list, an instructor never does.
 */
export async function getDashboardFilterOptions(
  scope: DashboardScope = {},
  withInstructors = !scope.instructorId,
) {
  const courseWhere: Record<string, unknown> = {};
  const batchWhere: Record<string, unknown> = {};

  if (scope.instructorId) {
    const ids = await courseIdsFor(scope.instructorId);
    courseWhere.id = { in: ids.length ? ids : ["__none__"] };
    batchWhere.OR = [
      { instructorId: scope.instructorId },
      { associates: { some: { userId: scope.instructorId } } },
    ];
  }
  if (scope.courseId) batchWhere.courseId = scope.courseId;

  const [courses, batches, instructors] = await Promise.all([
    prisma.course.findMany({
      where: courseWhere,
      orderBy: { title: "asc" },
      take: 200,
      select: { id: true, title: true },
    }),
    prisma.batch.findMany({
      where: batchWhere,
      orderBy: { createdAt: "desc" },
      take: 200,
      select: { id: true, name: true },
    }),
    // Only an admin gets the instructor picker; for an instructor the answer
    // is always themselves.
    !withInstructors
      ? Promise.resolve([])
      : prisma.user.findMany({
          // Anyone who authors a course or leads a batch — "as per
          // instructor" has to list the people who actually teach.
          where: {
            OR: [
              { coursesAuthored: { some: {} } },
              { batchesLed: { some: {} } },
            ],
          },
          orderBy: { name: "asc" },
          take: 200,
          select: { id: true, name: true },
        }),
  ]);

  return { courses, batches, instructors };
}

// ── Quiz performance ───────────────────────────────────────────────────────

export interface QuizAchiever {
  studentId: string;
  student: string;
  quiz: string;
  course: string | null;
  /** Marks earned, as recorded on the attempt. */
  score: number;
  /** Marks available. Quizzes here run from 2 to 200 marks. */
  maxScore: number;
  /** score/maxScore as a 0–100 figure. What the ranking is actually on. */
  percent: number;
  attemptNo: number;
  takenAt: Date;
}

/** One row as the leaderboard SQL returns it. */
interface AchieverRow {
  studentId: string;
  student: string;
  quiz: string | null;
  course: string | null;
  score: number;
  maxScore: number;
  attemptNo: number;
  takenAt: Date;
}

function toAchiever(r: AchieverRow): QuizAchiever {
  const score = Number(r.score);
  const maxScore = Number(r.maxScore);
  return {
    studentId: r.studentId,
    student: r.student,
    quiz: r.quiz ?? "—",
    course: r.course,
    score,
    maxScore,
    percent: maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0,
    attemptNo: Number(r.attemptNo),
    takenAt: new Date(r.takenAt),
  };
}

/**
 * The course filter as a SQL fragment, for the two leaderboards below.
 * `q` is the Quiz table's alias in those queries.
 */
function courseSql(course: { in: string[] } | string | undefined) {
  if (!course) return Prisma.empty;
  if (typeof course === "string") return Prisma.sql`AND q.courseId = ${course}`;
  if (course.in.length === 0) return Prisma.sql`AND 1 = 0`;
  return Prisma.sql`AND q.courseId IN (${Prisma.join(course.in)})`;
}

/**
 * "Kon se student ne first attempt me highest score kiya."
 *
 * First attempt only — attemptNo 1 — because that is the question. A top
 * score on a fifth try is a different achievement and shows in the list
 * below instead.
 *
 * Ranked on score/maxScore, not on score. The academy's quizzes are worth
 * anywhere from 2 to 200 marks, so ordering by the raw figure answers "who
 * sat the biggest quiz" — it put 188/200 above a perfect 100/100. That
 * division is why this is SQL: Prisma's `orderBy` can only name a column.
 */
export async function getFirstAttemptLeaders(
  scope: DashboardScope = {},
  limit = 5,
): Promise<QuizAchiever[]> {
  const course = await courseFilter(scope);

  const rows = await prisma.$queryRaw<AchieverRow[]>`
    SELECT a.studentId                            AS studentId,
           u.name                                 AS student,
           q.title                                AS quiz,
           c.title                                AS course,
           a.score                                AS score,
           a.maxScore                             AS maxScore,
           a.attemptNo                            AS attemptNo,
           COALESCE(a.submittedAt, a.startedAt)   AS takenAt
      FROM \`QuizAttempt\` a
      JOIN \`User\` u  ON u.id = a.studentId
      JOIN \`Quiz\` q  ON q.id = a.quizId
      LEFT JOIN \`Course\` c ON c.id = q.courseId
     WHERE a.attemptNo = 1
       AND a.score IS NOT NULL
       AND a.submittedAt IS NOT NULL
       -- A quiz worth nothing has no percentage to rank by.
       AND a.maxScore > 0
       ${courseSql(course)}
     ORDER BY a.score / a.maxScore DESC, a.submittedAt ASC
     LIMIT ${limit}`;

  return rows.map(toAchiever);
}

/**
 * "Kisne minimum attempt me maximum score kiya hai quiz me."
 *
 * Percentage first, then fewest attempts — 90% on the second go beats 90% on
 * the sixth. One row per learner-and-quiz, so somebody acing one quiz does
 * not fill the panel with their own retries; the NOT EXISTS keeps the best
 * run of each pair and rides the unique index on (quizId, studentId,
 * attemptNo).
 *
 * This replaced a read of the top 300 rows by raw score that was then ranked
 * in memory. Both halves of that were wrong: the ranking ignored maxScore,
 * and the window itself was chosen by raw score, so a perfect run at a short
 * quiz could fall outside it and never be considered at all.
 */
export async function getEfficientScorers(
  scope: DashboardScope = {},
  limit = 5,
): Promise<QuizAchiever[]> {
  const course = await courseFilter(scope);

  const rows = await prisma.$queryRaw<AchieverRow[]>`
    SELECT a.studentId                            AS studentId,
           u.name                                 AS student,
           q.title                                AS quiz,
           c.title                                AS course,
           a.score                                AS score,
           a.maxScore                             AS maxScore,
           a.attemptNo                            AS attemptNo,
           COALESCE(a.submittedAt, a.startedAt)   AS takenAt
      FROM \`QuizAttempt\` a
      JOIN \`User\` u  ON u.id = a.studentId
      JOIN \`Quiz\` q  ON q.id = a.quizId
      LEFT JOIN \`Course\` c ON c.id = q.courseId
     WHERE a.score IS NOT NULL
       AND a.submittedAt IS NOT NULL
       AND a.maxScore > 0
       ${courseSql(course)}
       AND NOT EXISTS (
             SELECT 1
               FROM \`QuizAttempt\` b
              WHERE b.studentId = a.studentId
                AND b.quizId    = a.quizId
                AND b.score IS NOT NULL
                AND b.submittedAt IS NOT NULL
                AND b.maxScore > 0
                AND ( b.score / b.maxScore > a.score / a.maxScore
                   OR ( b.score / b.maxScore = a.score / a.maxScore
                        AND b.attemptNo < a.attemptNo ) )
           )
     ORDER BY a.score / a.maxScore DESC, a.attemptNo ASC
     LIMIT ${limit}`;

  return rows.map(toAchiever);
}

// ── Time spent ─────────────────────────────────────────────────────────────

export interface TimeSpent {
  studentId: string;
  student: string;
  lessonSeconds: number;
  quizSeconds: number;
  totalSeconds: number;
}

/**
 * "Kisne kitna time spend kiya hai."
 *
 * Two sources added together, because either alone is misleading: lesson
 * watch time misses the learner who lives in the quizzes, and quiz time
 * misses the one working through the material.
 *
 * Grouped in the database rather than read row by row — this is the one
 * panel whose underlying tables are large.
 */
export async function getTimeSpentLeaders(
  scope: DashboardScope = {},
  limit = 5,
): Promise<TimeSpent[]> {
  const course = await courseFilter(scope);

  const lessonWhere: Record<string, unknown> = {};
  const quizWhere: Record<string, unknown> = {};
  if (course) {
    // Lesson -> Chapter -> Course. There is no "module" in this schema; the
    // level between a course and its lessons is a Chapter.
    lessonWhere.lesson = { chapter: { courseId: course } };
    quizWhere.quiz = { courseId: course };
  }

  const [lessons, quizzes] = await Promise.all([
    prisma.lessonProgress.groupBy({
      by: ["userId"],
      where: lessonWhere,
      _sum: { watchedSeconds: true },
      orderBy: { _sum: { watchedSeconds: "desc" } },
      take: limit * 4,
    }),
    prisma.quizAttempt.groupBy({
      by: ["studentId"],
      where: quizWhere,
      _sum: { timeSpentSeconds: true },
      orderBy: { _sum: { timeSpentSeconds: "desc" } },
      take: limit * 4,
    }),
  ]);

  const totals = new Map<string, { lesson: number; quiz: number }>();
  for (const l of lessons) {
    totals.set(l.userId, { lesson: l._sum.watchedSeconds ?? 0, quiz: 0 });
  }
  for (const q of quizzes) {
    const held = totals.get(q.studentId) ?? { lesson: 0, quiz: 0 };
    held.quiz = q._sum.timeSpentSeconds ?? 0;
    totals.set(q.studentId, held);
  }

  const top = [...totals.entries()]
    .map(([id, t]) => ({ id, ...t, total: t.lesson + t.quiz }))
    .sort((a, b) => b.total - a.total)
    .slice(0, limit);

  if (top.length === 0) return [];

  // One lookup for the names, after the ranking — not a join across every
  // progress row.
  const names = await prisma.user.findMany({
    where: { id: { in: top.map((t) => t.id) } },
    select: { id: true, name: true },
  });
  const nameOf = new Map(names.map((n) => [n.id, n.name]));

  return top.map((t) => ({
    studentId: t.id,
    student: nameOf.get(t.id) ?? "—",
    lessonSeconds: t.lesson,
    quizSeconds: t.quiz,
    totalSeconds: t.total,
  }));
}

// ── Average quiz score ───────────────────────────────────────────────────────

export interface AverageScorer {
  studentId: string;
  student: string;
  /** Mean of score/maxScore across their submitted quizzes, as a 0–100 figure. */
  avgPercent: number;
  /** How many graded attempts that average is over. */
  quizzes: number;
}

/**
 * "Total attempted quiz me jo score aaya hai uska average." Each learner's mean
 * quiz result across everything they have sat, highest average first — the
 * lowest end of the same list is a click away on the quizzes page.
 */
export async function getAverageScorers(
  scope: DashboardScope = {},
  limit = 5,
): Promise<AverageScorer[]> {
  const course = await courseFilter(scope);
  const rows = await prisma.$queryRaw<
    { studentId: string; student: string; avgPercent: unknown; quizzes: bigint }[]
  >`
    SELECT a.studentId                       AS studentId,
           u.name                            AS student,
           AVG(a.score / a.maxScore) * 100   AS avgPercent,
           COUNT(*)                          AS quizzes
      FROM \`QuizAttempt\` a
      JOIN \`User\` u ON u.id = a.studentId
      JOIN \`Quiz\` q ON q.id = a.quizId
     WHERE a.submittedAt IS NOT NULL
       AND a.score IS NOT NULL
       AND a.maxScore > 0
       ${courseSql(course)}
     GROUP BY a.studentId, u.name
     ORDER BY avgPercent DESC, quizzes DESC
     LIMIT ${limit}`;
  return rows.map((r) => ({
    studentId: r.studentId,
    student: r.student,
    avgPercent: Math.round(Number(r.avgPercent) * 10) / 10,
    quizzes: Number(r.quizzes),
  }));
}

// ── Recently issued certificates ─────────────────────────────────────────────

export interface RecentCertificate {
  id: string;
  student: string;
  course: string | null;
  serialNumber: string;
  issuedAt: Date;
}

/** "Recently issued certificate list." The newest awards across the platform. */
export async function getRecentCertificates(
  scope: DashboardScope = {},
  limit = 5,
): Promise<{ items: RecentCertificate[]; total: number }> {
  const course = await courseFilter(scope);
  const where: Record<string, unknown> = { status: "ISSUED" };
  if (course) {
    where.courseId = typeof course === "string" ? course : { in: course.in };
  }

  const [rows, total] = await Promise.all([
    prisma.certificate.findMany({
      where,
      orderBy: { issuedAt: "desc" },
      take: limit,
      select: {
        id: true,
        serialNumber: true,
        issuedAt: true,
        user: { select: { name: true } },
        course: { select: { title: true } },
      },
    }),
    prisma.certificate.count({ where }),
  ]);

  return {
    total,
    items: rows.map((c) => ({
      id: c.id,
      student: c.user.name,
      course: c.course?.title ?? null,
      serialNumber: c.serialNumber,
      issuedAt: c.issuedAt,
    })),
  };
}

// ── Mock-exam pass / fail ────────────────────────────────────────────────────

export interface MockResult {
  studentId: string;
  student: string;
  quiz: string;
  /** Their result, 0–100. */
  percent: number;
  /** The mark this exam passes at. */
  passingScore: number;
  takenAt: Date;
}

/**
 * "Exam mock quiz me failed students ki list and passed students ki list."
 * A mock exam is an EXAM-type quiz; its own `passingScore` decides which side
 * each submitted attempt falls on. Most recent first on both lists.
 */
export async function getMockExamResults(
  scope: DashboardScope = {},
  limit = 5,
): Promise<{ passed: MockResult[]; failed: MockResult[] }> {
  const course = await courseFilter(scope);

  const side = (passed: boolean) =>
    prisma.$queryRaw<
      {
        studentId: string;
        student: string;
        quiz: string | null;
        percent: unknown;
        passingScore: number;
        takenAt: Date;
      }[]
    >`
      SELECT a.studentId                           AS studentId,
             u.name                                AS student,
             q.title                               AS quiz,
             (a.score / a.maxScore) * 100          AS percent,
             q.passingScore                        AS passingScore,
             COALESCE(a.submittedAt, a.startedAt)  AS takenAt
        FROM \`QuizAttempt\` a
        JOIN \`User\` u ON u.id = a.studentId
        JOIN \`Quiz\` q ON q.id = a.quizId
       WHERE q.quizType = 'EXAM'
         AND a.submittedAt IS NOT NULL
         AND a.score IS NOT NULL
         AND a.maxScore > 0
         ${courseSql(course)}
         AND (a.score / a.maxScore) * 100 ${passed ? Prisma.sql`>=` : Prisma.sql`<`} q.passingScore
       ORDER BY a.submittedAt DESC
       LIMIT ${limit}`;

  const map = (
    rows: Awaited<ReturnType<typeof side>>,
  ): MockResult[] =>
    rows.map((r) => ({
      studentId: r.studentId,
      student: r.student,
      quiz: r.quiz ?? "—",
      percent: Math.round(Number(r.percent) * 10) / 10,
      passingScore: Number(r.passingScore),
      takenAt: new Date(r.takenAt),
    }));

  const [passed, failed] = await Promise.all([side(true), side(false)]);
  return { passed: map(passed), failed: map(failed) };
}

// ── Quiz attempts (most / fewest) ────────────────────────────────────────────

export interface AttemptCount {
  studentId: string;
  student: string;
  /** Total graded attempts. */
  attempts: number;
  /** Across how many distinct quizzes. */
  quizzes: number;
}

/**
 * "Quiz in minimum and maximum attempt." Who has sat the most quiz attempts,
 * and who the fewest — two ends of the same list, the busiest first on each.
 */
export async function getAttemptLeaders(
  scope: DashboardScope = {},
  limit = 5,
): Promise<{ most: AttemptCount[]; fewest: AttemptCount[] }> {
  const course = await courseFilter(scope);

  const side = (dir: Prisma.Sql) =>
    prisma.$queryRaw<
      { studentId: string; student: string; attempts: bigint; quizzes: bigint }[]
    >`
      SELECT a.studentId               AS studentId,
             u.name                    AS student,
             COUNT(*)                  AS attempts,
             COUNT(DISTINCT a.quizId)  AS quizzes
        FROM \`QuizAttempt\` a
        JOIN \`User\` u ON u.id = a.studentId
        JOIN \`Quiz\` q ON q.id = a.quizId
       WHERE a.submittedAt IS NOT NULL
         ${courseSql(course)}
       GROUP BY a.studentId, u.name
       ORDER BY attempts ${dir}
       LIMIT ${limit}`;

  const map = (rows: Awaited<ReturnType<typeof side>>): AttemptCount[] =>
    rows.map((r) => ({
      studentId: r.studentId,
      student: r.student,
      attempts: Number(r.attempts),
      quizzes: Number(r.quizzes),
    }));

  const [most, fewest] = await Promise.all([
    side(Prisma.sql`DESC`),
    side(Prisma.sql`ASC`),
  ]);
  return { most: map(most), fewest: map(fewest) };
}
