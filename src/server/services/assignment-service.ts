import { prisma } from "@/lib/prisma";
import { moveToTrash } from "./trash-service";
import { copyTitle, type ImportMode } from "@/lib/validations/import-mode";
import { notify } from "./notification-service";
import {
  groupsOfMany,
  groupOptions,
  groupsOf,
  setGroupsFor,
} from "./content-group-service";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/api/errors";
import { ASSIGNMENT_CSV_COLUMNS } from "@/lib/validations/assignment";
import type {
  AssignmentInput,
  GradeSubmissionInput,
  AssignmentQuestionInput,
  ImportAssignmentQuestionsInput,
  ImportAssignmentsInput,
} from "@/lib/validations/assignment";

function toDate(value?: string): Date | null {
  return value ? new Date(value) : null;
}

// ── Reads ────────────────────────────────────────────────────────────────────

export interface AssignmentListQuery {
  page: number;
  pageSize: number;
  search?: string;
  courseId?: string;
  /** Only assignments set for this cohort. */
  batchId?: string;
  /** Due-date window, as `yyyy-MM-dd` from a date input. */
  dueFrom?: string;
  /**
   * Only papers with work still to mark — what the "Needs grading" figure
   * counts, so tapping it narrows to exactly those.
   */
  needsGrading?: boolean;
  dueTo?: string;
  type?: string;
  /** Scope to assignments in one instructor's courses. */
  instructorId?: string;
}

/** `yyyy-MM-dd` → the instant that day starts / ends, in the server's zone. */
function dayStart(value?: string): Date | undefined {
  return value ? new Date(`${value}T00:00:00`) : undefined;
}
function dayEnd(value?: string): Date | undefined {
  return value ? new Date(`${value}T23:59:59.999`) : undefined;
}

export async function listAssignmentsAdmin(q: AssignmentListQuery) {
  const and: Prisma.AssignmentWhereInput[] = [];
  if (q.search) and.push({ title: { contains: q.search } });
  if (q.courseId) and.push({ courseId: q.courseId });
  if (q.batchId) and.push({ batches: { some: { batchId: q.batchId } } });
  if (q.type) and.push({ type: q.type as Prisma.AssignmentWhereInput["type"] });
  const from = dayStart(q.dueFrom);
  const to = dayEnd(q.dueTo);
  if (from || to) {
    and.push({ dueDate: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } });
  }
  if (q.needsGrading) {
    and.push({ submissions: { some: { status: { in: ["SUBMITTED", "LATE"] } } } });
  }
  if (q.instructorId) {
    // Same reading of "whose" as the quiz list, which this sat out of step
    // with: a paper is an instructor's if they wrote it OR if it belongs to a
    // course they run. Matching on the course alone hid every assignment that
    // has no course yet from the person who created it.
    and.push({
      OR: [
        { createdById: q.instructorId },
        { course: { instructorId: q.instructorId } },
      ],
    });
  }
  const where: Prisma.AssignmentWhereInput = and.length ? { AND: and } : {};

  const [total, rows] = await Promise.all([
    prisma.assignment.count({ where }),
    prisma.assignment.findMany({
      where,
      orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
      skip: (q.page - 1) * q.pageSize,
      take: q.pageSize,
      include: {
        course: { select: { title: true } },
        createdBy: { select: { name: true } },
        _count: {
          select: {
            submissions: true,
          },
        },
        submissions: {
          where: { status: { in: ["SUBMITTED", "LATE"] } },
          select: { id: true },
        },
        batches: { select: { batch: { select: { id: true, name: true } } } },
      },
    }),
  ]);

  // The folders an assignment is filed under, from the shared group system —
  // the same tree quizzes and study material use.
  const [membership, options] = await Promise.all([
    groupsOfMany("ASSIGNMENT", rows.map((a) => a.id)),
    groupOptions("ASSIGNMENT"),
  ]);
  const pathOf = new Map(options.map((o) => [o.id, o.path]));

  return {
    total,
    assignments: rows.map((a) => {
      const groupIds = membership.get(a.id) ?? [];
      return {
      id: a.id,
      assignmentNo: a.assignmentNo,
      sequence: a.sequence,
      groupIds,
      groupPaths: groupIds.map((g) => pathOf.get(g) ?? "").filter(Boolean),
      title: a.title,
      type: a.type,
      gradingMode: a.gradingMode,
      courseId: a.courseId,
      courseTitle: a.course?.title ?? null,
      batchIds: a.batches.map((b) => b.batch.id),
      batchNames: a.batches.map((b) => b.batch.name),
      createdByName: a.createdBy.name,
      maxScore: a.maxScore,
      dueDate: a.dueDate ? a.dueDate.toISOString() : null,
      isOverdue: a.dueDate ? a.dueDate.getTime() < Date.now() : false,
      allowLate: a.allowLate,
      releaseAt: a.releaseAt ? a.releaseAt.toISOString() : null,
      maxAttempts: a.maxAttempts,
      submissions: a._count.submissions,
      needsGrading: a.submissions.length,
      };
    }),
  };
}

/** Renumber one folder of assignments 1…n; the body is ids in their new order. */
export async function reorderAssignments(
  ids: string[],
  instructorId?: string,
): Promise<number> {
  const rows = await prisma.assignment.findMany({
    where: {
      AND: [
        { id: { in: ids } },
        instructorId ? { course: { instructorId } } : {},
      ],
    },
    select: { id: true },
  });
  const allowed = new Set(rows.map((r) => r.id));
  const ordered = ids.filter((id) => allowed.has(id));
  if (ordered.length === 0) throw AppError.badRequest("Nothing to reorder.");

  const cases = ordered.map((id, i) => Prisma.sql`WHEN ${id} THEN ${i + 1}`);
  await prisma.$executeRaw`
    UPDATE \`Assignment\`
    SET \`sequence\` = CASE id ${Prisma.join(cases, " ")} END
    WHERE id IN (${Prisma.join(ordered.map((id) => Prisma.sql`${id}`))})`;
  return ordered.length;
}

export interface AssignmentStats {
  total: number;
  upcoming: number;
  submissions: number;
  needsGrading: number;
}

export async function assignmentStats(instructorId?: string): Promise<AssignmentStats> {
  const aScope: Prisma.AssignmentWhereInput = instructorId ? { course: { instructorId } } : {};
  const sScope: Prisma.AssignmentSubmissionWhereInput = instructorId
    ? { assignment: { course: { instructorId } } }
    : {};
  const [total, upcoming, submissions, needsGrading] = await Promise.all([
    prisma.assignment.count({ where: aScope }),
    prisma.assignment.count({ where: { ...aScope, dueDate: { gte: new Date() } } }),
    prisma.assignmentSubmission.count({ where: sScope }),
    prisma.assignmentSubmission.count({
      where: { ...sScope, status: { in: ["SUBMITTED", "LATE"] } },
    }),
  ]);
  return { total, upcoming, submissions, needsGrading };
}

/**
 * Full assignment view for the admin sheet: the paper, who it's set for, and
 * every submission — each tagged with the learner's batch, so submissions can
 * be read cohort by cohort.
 */
export async function getAssignmentDetail(id: string) {
  const a = await prisma.assignment.findUnique({
    where: { id },
    include: {
      course: { select: { title: true, slug: true } },
      createdBy: { select: { name: true, avatarUrl: true } },
      submissions: {
        take: 500,
        orderBy: { submittedAt: "desc" },
        include: { student: { select: { id: true, name: true, email: true, avatarUrl: true } } },
      },
      questions: {
        orderBy: { order: "asc" },
        include: { options: { orderBy: { order: "asc" } } },
      },
      batches: { select: { batch: { select: { id: true, name: true } } } },
      students: {
        select: { user: { select: { id: true, name: true, email: true } } },
      },
    },
  });
  if (!a) throw AppError.notFound("Assignment not found.");

  // Which cohort each submitter belongs to, for the batch filter on the sheet.
  const studentIds = a.submissions.map((s) => s.studentId);
  const enrolments =
    a.courseId && studentIds.length > 0
      ? await prisma.enrollment.findMany({
          where: { courseId: a.courseId, userId: { in: studentIds } },
          select: { userId: true, batchId: true, batch: { select: { name: true } } },
        })
      : [];
  const batchByUser = new Map(
    enrolments.map((e) => [e.userId, { id: e.batchId, name: e.batch?.name ?? null }]),
  );

  return {
    id: a.id,
    title: a.title,
    type: a.type,
    gradingMode: a.gradingMode,
    description: a.description,
    instructions: a.instructions,
    maxScore: a.maxScore,
    maxScoreManual: a.maxScoreManual,
    dueDate: a.dueDate ? a.dueDate.toISOString() : null,
    allowLate: a.allowLate,
    courseId: a.courseId,
    course: a.course,
    createdBy: a.createdBy,
    batches: a.batches.map((b) => b.batch),
    students: a.students.map((s) => s.user),
    questions: a.questions.map((q) => ({
      id: q.id,
      type: q.type,
      text: q.text,
      points: q.points,
      order: q.order,
      correctAnswer: q.correctAnswer,
      explanation: q.explanation,
      options: q.options.map((o) => ({
        id: o.id,
        text: o.text,
        isCorrect: o.isCorrect,
        order: o.order,
      })),
    })),
    submissions: a.submissions.map((s) => ({
      id: s.id,
      status: s.status,
      score: s.score,
      autoScore: s.autoScore,
      feedback: s.feedback,
      content: s.content,
      fileUrl: s.fileUrl,
      answers: s.answers,
      submittedAt: s.submittedAt ? s.submittedAt.toISOString() : null,
      student: s.student,
      batchId: batchByUser.get(s.studentId)?.id ?? null,
      batchName: batchByUser.get(s.studentId)?.name ?? null,
    })),
  };
}

/** Cohorts to offer when setting an assignment (all, or one course's). */
export async function listBatchesForSelect(courseId?: string, instructorId?: string) {
  const rows = await prisma.batch.findMany({
    where: {
      ...(courseId ? { courseId } : {}),
      ...(instructorId ? { course: { instructorId } } : {}),
    },
    select: { id: true, name: true, courseId: true, course: { select: { title: true } } },
    orderBy: [{ startDate: "desc" }, { name: "asc" }],
    take: 300,
  });
  return rows.map((b) => ({
    id: b.id,
    name: b.name,
    courseId: b.courseId,
    courseTitle: b.course.title,
  }));
}

/**
 * Learners who can be set an assignment individually. Scoped to a course when
 * one is chosen — setting work for someone with no access to it helps nobody.
 */
export async function listStudentsForSelect(courseId?: string, search?: string) {
  const rows = await prisma.user.findMany({
    where: {
      ...(courseId ? { enrollments: { some: { courseId } } } : {}),
      ...(search
        ? { OR: [{ name: { contains: search } }, { email: { contains: search } }] }
        : {}),
    },
    select: { id: true, name: true, email: true },
    orderBy: { name: "asc" },
    take: 200,
  });
  return rows;
}

export async function listCoursesForSelect(instructorId?: string) {
  return prisma.course.findMany({
    where: instructorId ? { instructorId } : {},
    select: { id: true, title: true },
    orderBy: { title: "asc" },
  });
}

// ── Writes ───────────────────────────────────────────────────────────────────

function coreData(input: AssignmentInput) {
  return {
    title: input.title,
    description: input.description || null,
    instructions: input.instructions || null,
    courseId: input.courseId || null,
    type: input.type,
    // Written answers can be marked automatically now: the learner's text is
    // compared with the model answer, so a paper of short codes marks itself.
    // See `matchesModelAnswer` in `student-assignment-service.ts` for the rule.
    gradingMode: input.gradingMode,
    maxScore: input.maxScore,
    maxScoreManual: input.maxScoreManual,
    dueDate: toDate(input.dueDate),
    allowLate: input.allowLate,
    releaseAt: toDate(input.releaseAt),
    maxAttempts: input.maxAttempts,
  };
}

/**
 * Replace an assignment's audience. Rows are deleted and re-created rather than
 * diffed: the lists are tens of entries at most, and two statements beat a
 * per-row reconciliation against a database a region away.
 */
async function setAudience(
  assignmentId: string,
  batchIds: string[] | undefined,
  studentIds: string[] | undefined,
): Promise<void> {
  const batches = [...new Set(batchIds ?? [])];
  const students = [...new Set(studentIds ?? [])];

  await prisma.$transaction([
    prisma.assignmentBatch.deleteMany({ where: { assignmentId } }),
    prisma.assignmentStudent.deleteMany({ where: { assignmentId } }),
    ...(batches.length
      ? [
          prisma.assignmentBatch.createMany({
            data: batches.map((batchId) => ({ assignmentId, batchId })),
          }),
        ]
      : []),
    ...(students.length
      ? [
          prisma.assignmentStudent.createMany({
            data: students.map((userId) => ({ assignmentId, userId })),
          }),
        ]
      : []),
  ]);
}

/**
 * A copy is never live on arrival. A quiz or a piece of material has a draft
 * flag to hold it back; an assignment has none — the only gate learners see is
 * `releaseAt` — so the copy is parked far in the future and stays hidden until
 * the office opens it. Duplicate drops the editor on the copy with "Opens on"
 * set to this, ready to clear (go live now) or set to a real date.
 */
const HIDDEN_RELEASE = new Date("2999-12-31T18:30:00.000Z");

/**
 * Copy an assignment, the same way a quiz is duplicated — keep everything that
 * says WHO and WHERE (course, batches, named learners, folders, settings) and
 * start the copy with an empty question bank for the office to fill. The
 * questions are deliberately NOT copied: with relationMode="prisma" every row
 * is its own insert across the Singapore link, so stamping out a 100-question
 * paper took a full minute — and like the quiz, "Duplicate" is used to make a
 * fresh paper for the same cohort, not a byte-for-byte clone. The copy comes up
 * hidden (see `HIDDEN_RELEASE`) so an empty draft never shows to learners.
 * "ye bhi sahi hona chahiye assignment … me duplicate."
 */
export async function duplicateAssignment(
  id: string,
  createdById: string,
): Promise<string> {
  const source = await prisma.assignment.findUnique({
    where: { id },
    include: {
      batches: { select: { batchId: true } },
      students: { select: { userId: true } },
    },
  });
  if (!source) throw AppError.notFound("That assignment no longer exists.");

  // Independent reads up front, in parallel — each is a round-trip to a database
  // a region away, so doing them one after another is the slow way.
  const [siblings, assignmentNo, sequence, groups] = await Promise.all([
    prisma.assignment.findMany({
      where: { courseId: source.courseId },
      select: { title: true },
    }),
    nextAssignmentNo(),
    nextAssignmentSequence(source.courseId),
    groupsOf("ASSIGNMENT", source.id),
  ]);
  const title = copyTitle(
    source.title,
    new Set(siblings.map((a) => a.title.toLowerCase())),
  );

  const copy = await prisma.assignment.create({
    data: {
      title,
      description: source.description,
      instructions: source.instructions,
      courseId: source.courseId,
      type: source.type,
      gradingMode: source.gradingMode,
      maxScore: source.maxScore,
      maxScoreManual: source.maxScoreManual,
      dueDate: source.dueDate,
      allowLate: source.allowLate,
      releaseAt: HIDDEN_RELEASE,
      maxAttempts: source.maxAttempts,
      allowPause: source.allowPause,
      assignmentNo,
      sequence,
      createdById,
    },
    select: { id: true },
  });

  await setAudience(
    copy.id,
    source.batches.map((b) => b.batchId),
    source.students.map((s) => s.userId),
  );

  if (groups.length > 0) await setGroupsFor("ASSIGNMENT", copy.id, groups);

  return copy.id;
}

export async function createAssignment(input: AssignmentInput, createdById: string): Promise<string> {
  const a = await prisma.assignment.create({
    data: {
      ...coreData(input),
      assignmentNo: await nextAssignmentNo(),
      // Numbered as it is created, so a new paper lands at the end of its
      // course rather than at "0" among everything else.
      sequence: await nextAssignmentSequence(input.courseId || null),
      createdById,
    },
    select: { id: true },
  });
  await setAudience(a.id, input.batchIds, input.studentIds);
  await announceAssignment(a.id);
  return a.id;
}

/**
 * The next permanent assignment number — one run across the whole academy,
 * never reused or renumbered. (`sequence`, below, is the order within a course
 * and can be rearranged; this cannot.)
 */
async function nextAssignmentNo(): Promise<number> {
  const top = await prisma.assignment.findFirst({
    orderBy: { assignmentNo: "desc" },
    select: { assignmentNo: true },
  });
  return (top?.assignmentNo ?? 0) + 1;
}

/**
 * The next number within a course, which is what makes them read as
 * "Medical Coding assignment 1, 2, 3" rather than as one list across the
 * academy. Assignments with no course are numbered among themselves.
 */
async function nextAssignmentSequence(courseId: string | null): Promise<number> {
  const last = await prisma.assignment.findFirst({
    where: { courseId },
    orderBy: { sequence: "desc" },
    select: { sequence: true },
  });
  return (last?.sequence ?? 0) + 1;
}

/**
 * Number anything still sitting at 0 — assignments made before numbering
 * existed. Runs on the assignments page, so the numbers an admin sees are
 * always the numbers in the table.
 */
export async function backfillAssignmentNumbers(): Promise<number> {
  const rows = await prisma.assignment.findMany({
    where: { assignmentNo: { lte: 0 } },
    orderBy: { createdAt: "asc" },
    select: { id: true, courseId: true },
  });
  if (rows.length === 0) return 0;

  let nextNo = await nextAssignmentNo();
  // Where each course has got to, so a backfill lands after the numbered ones.
  const seqByCourse = new Map<string, number>();
  const noCases: Prisma.Sql[] = [];
  const seqCases: Prisma.Sql[] = [];

  for (const row of rows) {
    const key = row.courseId ?? "";
    if (!seqByCourse.has(key)) {
      seqByCourse.set(key, await nextAssignmentSequence(row.courseId));
    }
    const seq = seqByCourse.get(key)!;
    seqByCourse.set(key, seq + 1);
    noCases.push(Prisma.sql`WHEN ${row.id} THEN ${nextNo++}`);
    seqCases.push(Prisma.sql`WHEN ${row.id} THEN ${seq}`);
  }

  // One statement: a row-at-a-time update is one round-trip each to a database
  // a region away, and this runs on every page load.
  await prisma.$executeRaw`
    UPDATE \`Assignment\`
    SET assignmentNo = CASE id ${Prisma.join(noCases, " ")} END,
        sequence = CASE id ${Prisma.join(seqCases, " ")} END
    WHERE id IN (${Prisma.join(rows.map((r) => Prisma.sql`${r.id}`))})
  `;
  return rows.length;
}

/** Blank, "no", "false" and "0" are all false; anything else is true. */
function truthy(raw: string): boolean {
  const v = raw.trim().toLowerCase();
  return v === "yes" || v === "y" || v === "true" || v === "1";
}

/** `2026-09-30` → `2026-09-30T23:59`; a full datetime is taken as written. */
function normaliseDue(raw: string): string {
  const value = raw.trim();
  if (!value) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return `${value}T23:59`;
  // Excel writes "30/09/2026" when the sheet was typed by hand in India.
  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T23:59`;
  }
  return value.replace(" ", "T").slice(0, 16);
}

function matchType(raw: string): AssignmentInput["type"] {
  const v = raw.trim().toLowerCase().replace(/[^a-z]/g, "");
  if (v.startsWith("mcq") || v.startsWith("multiple")) return "MCQ";
  if (v.startsWith("qna") || v.startsWith("written") || v.startsWith("question")) return "QNA";
  return "FILE";
}

function matchGrading(raw: string): AssignmentInput["gradingMode"] {
  const v = raw.trim().toLowerCase();
  return v.startsWith("auto") ? "AUTO" : "MANUAL";
}

export interface ImportAssignmentsResult {
  imported: number;
  skipped: number;
  errors: { row: number; message: string }[];
}

/**
 * Create many assignments from one sheet.
 *
 * Asked for directly: "there is not bulk upload assignment option in lms".
 * Setting a term's worth of work one dialog at a time is the slow part, and the
 * timetable already exists as a spreadsheet.
 *
 * Courses and batches are matched by name — the sheet is written against the
 * timetable, not the database. A row that can't be read is reported and skipped
 * rather than aborting the run, so a mostly-good sheet still lands.
 */
export async function importAssignments(
  input: ImportAssignmentsInput,
  createdById: string,
  mode: ImportMode = "update",
): Promise<ImportAssignmentsResult> {
  // Three reads for the whole file, not three per row.
  const [courses, batches, existing] = await Promise.all([
    prisma.course.findMany({ select: { id: true, title: true, slug: true } }),
    prisma.batch.findMany({ select: { id: true, name: true, code: true, courseId: true } }),
    prisma.assignment.findMany({ select: { id: true, title: true } }),
  ]);
  const assignmentByTitle = new Map(
    existing.map((a) => [a.title.trim().toLowerCase(), a.id]),
  );

  const key = (v: string) => v.trim().toLowerCase();
  const courseByName = new Map<string, string>();
  for (const c of courses) {
    courseByName.set(key(c.title), c.id);
    courseByName.set(key(c.slug), c.id);
    courseByName.set(c.id, c.id);
  }
  const batchByName = new Map<string, { id: string; courseId: string }>();
  for (const b of batches) {
    batchByName.set(key(b.name), { id: b.id, courseId: b.courseId });
    batchByName.set(key(b.code), { id: b.id, courseId: b.courseId });
    batchByName.set(b.id, { id: b.id, courseId: b.courseId });
  }

  const errors: ImportAssignmentsResult["errors"] = [];
  let imported = 0;

  for (const [index, row] of input.rows.entries()) {
    // +2: one for the header row, one because people count from 1.
    const lineNo = index + 2;

    const courseId = row.course.trim() ? courseByName.get(key(row.course)) : undefined;
    if (row.course.trim() && !courseId) {
      errors.push({ row: lineNo, message: `No course called "${row.course}".` });
      continue;
    }

    const batchIds: string[] = [];
    let batchProblem: string | null = null;
    for (const name of row.batches.split(/[,;|]+/)) {
      if (!name.trim()) continue;
      const batch = batchByName.get(key(name));
      if (!batch) {
        batchProblem = `No batch called "${name.trim()}".`;
        break;
      }
      if (courseId && batch.courseId !== courseId) {
        batchProblem = `Batch "${name.trim()}" isn't on that course.`;
        break;
      }
      batchIds.push(batch.id);
    }
    if (batchProblem) {
      errors.push({ row: lineNo, message: batchProblem });
      continue;
    }

    const type = matchType(row.type);
    // Written answers need a person to read them — the same rule the form has.
    const gradingMode = matchGrading(row.gradingMode);

    const already = assignmentByTitle.get(row.title.trim().toLowerCase());
    if (already && mode === "skip") {
      errors.push({ row: lineNo, message: `"${row.title}" is already here.` });
      continue;
    }

    try {
      const title =
        already && mode === "copy"
          ? copyTitle(row.title, new Set(assignmentByTitle.keys()))
          : row.title;
      const fields = {
          title,
          description: row.description,
          instructions: row.instructions,
          courseId: courseId ?? "",
          type,
          gradingMode,
          maxScore: row.maxScore,
          // A spreadsheet total is a starting point, not a decision: a paper
          // imported with questions still follows their points.
          maxScoreManual: false,
          dueDate: normaliseDue(row.dueDate),
          allowLate: truthy(row.allowLate),
          // The CSV carries neither, so an imported assignment opens straight
          // away with the platform's own submission cap.
          releaseAt: "",
          maxAttempts: 0,
          batchIds,
          studentIds: [],
      };
      if (already && mode === "update") {
        await updateAssignment(already, fields);
      } else {
        const id = await createAssignment(fields, createdById);
        assignmentByTitle.set(title.trim().toLowerCase(), id);
      }
      imported += 1;
    } catch (e) {
      errors.push({
        row: lineNo,
        message: e instanceof Error ? e.message : "Couldn't create this assignment.",
      });
    }
  }

  return { imported, skipped: input.rows.length - imported, errors };
}

/** A one-row sample sheet, so the columns the importer expects are visible. */
export function assignmentImportTemplate(): { headers: string[]; data: string[][] } {
  return {
    headers: [...ASSIGNMENT_CSV_COLUMNS],
    data: [
      [
        "Module 1 — Coding practice set",
        "Medical Coding Course with Exam Guidance",
        "MC-SEP26",
        "MCQ",
        "Auto",
        "50",
        "2026-09-30",
        "Yes",
        "Twenty coding scenarios from module 1.",
        "Attempt every question. One mark each, no negative marking.",
      ],
    ],
  };
}

export async function updateAssignment(id: string, input: AssignmentInput): Promise<void> {
  const existing = await prisma.assignment.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw AppError.notFound("Assignment not found.");
  await prisma.assignment.update({ where: { id }, data: coreData(input) });
  await setAudience(id, input.batchIds, input.studentIds);
}

/**
 * Everyone an assignment is set for: the chosen cohorts plus any individuals,
 * or — when neither is chosen — everyone enrolled on the course.
 */
export async function assignmentAudienceUserIds(assignmentId: string): Promise<string[]> {
  const a = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    select: {
      courseId: true,
      batches: { select: { batchId: true } },
      students: { select: { userId: true } },
    },
  });
  if (!a) return [];

  const ids = new Set(a.students.map((s) => s.userId));
  const batchIds = a.batches.map((b) => b.batchId);

  if (batchIds.length > 0) {
    const rows = await prisma.enrollment.findMany({
      where: { batchId: { in: batchIds }, status: { in: ["ACTIVE", "COMPLETED"] } },
      select: { userId: true },
    });
    rows.forEach((r) => ids.add(r.userId));
  } else if (ids.size === 0 && a.courseId) {
    const rows = await prisma.enrollment.findMany({
      where: { courseId: a.courseId, status: { in: ["ACTIVE", "COMPLETED"] } },
      select: { userId: true },
    });
    rows.forEach((r) => ids.add(r.userId));
  }
  return [...ids];
}

/** Tell the learners it was set for that there's new work. Best effort. */
async function announceAssignment(assignmentId: string): Promise<void> {
  const a = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    select: { title: true },
  });
  if (!a) return;
  const userIds = await assignmentAudienceUserIds(assignmentId);
  if (userIds.length === 0) return;
  await notify({
    userIds,
    type: "ASSIGNMENT",
    title: "New assignment",
    message: `“${a.title}” has been set for you.`,
    actionUrl: "/student/assignments",
  });
}

export async function deleteAssignment(id: string, deletedById: string): Promise<void> {
  const existing = await prisma.assignment.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw AppError.notFound("Assignment not found.");
  await moveToTrash("ASSIGNMENT", id, deletedById);
  await prisma.assignment.delete({ where: { id } });
}

export async function gradeSubmission(
  submissionId: string,
  input: GradeSubmissionInput,
  graderId: string,
): Promise<void> {
  const sub = await prisma.assignmentSubmission.findUnique({
    where: { id: submissionId },
    select: {
      id: true,
      studentId: true,
      assignment: { select: { maxScore: true, title: true } },
    },
  });
  if (!sub) throw AppError.notFound("Submission not found.");
  if (input.score > sub.assignment.maxScore) {
    throw AppError.badRequest(`Score can't exceed the maximum of ${sub.assignment.maxScore}.`);
  }
  await prisma.assignmentSubmission.update({
    where: { id: submissionId },
    data: {
      score: input.score,
      feedback: input.feedback || null,
      status: input.status,
      gradedById: graderId,
      gradedAt: new Date(),
    },
  });

  await notify({
    userIds: [sub.studentId],
    type: "ASSIGNMENT",
    title: "Assignment graded",
    message: `“${sub.assignment.title}” — you scored ${input.score}/${sub.assignment.maxScore}.`,
    actionUrl: "/student/assignments",
  });
}

// ── Questions (MCQ / Q&A papers) ──────────────────────────────────────────────

export interface AssignmentQuestionRow {
  id: string;
  type: string;
  text: string;
  points: number;
  order: number;
  correctAnswer: string | null;
  explanation: string | null;
  options: { id: string; text: string; isCorrect: boolean; order: number }[];
}

export async function listAssignmentQuestions(
  assignmentId: string,
): Promise<AssignmentQuestionRow[]> {
  const rows = await prisma.assignmentQuestion.findMany({
    where: { assignmentId },
    orderBy: { order: "asc" },
    include: { options: { orderBy: { order: "asc" } } },
  });
  return rows.map((q) => ({
    id: q.id,
    type: q.type,
    text: q.text,
    points: q.points,
    order: q.order,
    correctAnswer: q.correctAnswer,
    explanation: q.explanation,
    options: q.options.map((o) => ({
      id: o.id,
      text: o.text,
      isCorrect: o.isCorrect,
      order: o.order,
    })),
  }));
}

/** Options belong to choice questions only — a written answer has none. */
function optionData(input: AssignmentQuestionInput) {
  if (input.type === "SHORT_ANSWER") return [];
  return input.options.map((o, i) => ({
    text: o.text,
    isCorrect: o.isCorrect,
    order: i,
  }));
}

export async function addAssignmentQuestion(
  assignmentId: string,
  input: AssignmentQuestionInput,
): Promise<string> {
  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    select: { id: true },
  });
  if (!assignment) throw AppError.notFound("Assignment not found.");

  const last = await prisma.assignmentQuestion.findFirst({
    where: { assignmentId },
    orderBy: { order: "desc" },
    select: { order: true },
  });

  const q = await prisma.assignmentQuestion.create({
    data: {
      assignmentId,
      type: input.type,
      text: input.text,
      points: input.points,
      order: (last?.order ?? -1) + 1,
      correctAnswer: input.correctAnswer || null,
      explanation: input.explanation || null,
      options: { create: optionData(input) },
    },
    select: { id: true },
  });
  await syncMaxScore(assignmentId);
  return q.id;
}

export async function updateAssignmentQuestion(
  questionId: string,
  input: AssignmentQuestionInput,
): Promise<void> {
  const existing = await prisma.assignmentQuestion.findUnique({
    where: { id: questionId },
    select: { id: true, assignmentId: true },
  });
  if (!existing) throw AppError.notFound("Question not found.");

  // Options are replaced wholesale — editing a question's choices in place
  // would leave stale ids in any submission that referenced them anyway.
  await prisma.assignmentQuestionOption.deleteMany({ where: { questionId } });
  await prisma.assignmentQuestion.update({
    where: { id: questionId },
    data: {
      type: input.type,
      text: input.text,
      points: input.points,
      correctAnswer: input.correctAnswer || null,
      explanation: input.explanation || null,
      options: { create: optionData(input) },
    },
  });
  await syncMaxScore(existing.assignmentId);
}

export async function deleteAssignmentQuestion(questionId: string): Promise<void> {
  const existing = await prisma.assignmentQuestion.findUnique({
    where: { id: questionId },
    select: { assignmentId: true },
  });
  if (!existing) return;
  await prisma.assignmentQuestion.delete({ where: { id: questionId } });
  await syncMaxScore(existing.assignmentId);
}

/**
 * Clear the whole paper — "provide me an option to delete all questions at
 * once". Options go first: with `relationMode = "prisma"` the cascade is
 * emulated by Prisma one parent at a time, and on a hundred-question paper
 * that is a hundred round-trips where this is two.
 *
 * Returns how many questions went, so the panel can say so.
 */
export async function deleteAllAssignmentQuestions(assignmentId: string): Promise<number> {
  const questions = await prisma.assignmentQuestion.findMany({
    where: { assignmentId },
    select: { id: true },
  });
  if (questions.length === 0) return 0;

  const ids = questions.map((q) => q.id);
  await prisma.assignmentQuestionOption.deleteMany({ where: { questionId: { in: ids } } });
  await prisma.assignmentQuestion.deleteMany({ where: { assignmentId } });
  await syncMaxScore(assignmentId);
  return questions.length;
}

export async function reorderAssignmentQuestions(
  assignmentId: string,
  ids: string[],
): Promise<void> {
  await prisma.$transaction(
    ids.map((id, order) =>
      prisma.assignmentQuestion.updateMany({ where: { id, assignmentId }, data: { order } }),
    ),
  );
}

/**
 * Keep `maxScore` equal to the paper's total once it has questions, so the
 * grade a learner sees is out of what the paper is actually worth.
 */
async function syncMaxScore(assignmentId: string): Promise<void> {
  // A total the admin typed is theirs to keep — adding a question must not
  // quietly overwrite it. Only papers still on automatic follow the points.
  const a = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    select: { maxScoreManual: true },
  });
  if (!a || a.maxScoreManual) return;

  const agg = await prisma.assignmentQuestion.aggregate({
    where: { assignmentId },
    _sum: { points: true },
  });
  const total = agg._sum.points ?? 0;
  if (total > 0) {
    await prisma.assignment.update({ where: { id: assignmentId }, data: { maxScore: total } });
  }
}

/** The question bank in the shape `importAssignmentQuestions` reads back. */
export async function exportAssignmentQuestions(assignmentId: string) {
  const rows = await listAssignmentQuestions(assignmentId);
  return {
    questions: rows.map((q) => ({
      type: q.type,
      text: q.text,
      points: q.points,
      correctAnswer: q.correctAnswer ?? "",
      explanation: q.explanation ?? "",
      options: q.options.map((o) => ({ text: o.text, isCorrect: o.isCorrect })),
    })),
  };
}

export async function importAssignmentQuestions(
  assignmentId: string,
  input: ImportAssignmentQuestionsInput,
): Promise<number> {
  const assignment = await prisma.assignment.findUnique({
    where: { id: assignmentId },
    select: { id: true },
  });
  if (!assignment) throw AppError.notFound("Assignment not found.");

  if (input.replace) {
    await prisma.assignmentQuestion.deleteMany({ where: { assignmentId } });
  }
  const last = input.replace
    ? null
    : await prisma.assignmentQuestion.findFirst({
        where: { assignmentId },
        orderBy: { order: "desc" },
        select: { order: true },
      });

  let order = (last?.order ?? -1) + 1;
  // Sequential rather than a single createMany: each question owns its options,
  // and nested creates are the only way to write both in one statement each.
  for (const q of input.questions) {
    await prisma.assignmentQuestion.create({
      data: {
        assignmentId,
        type: q.type,
        text: q.text,
        points: q.points,
        order: order++,
        correctAnswer: q.correctAnswer || null,
        explanation: q.explanation || null,
        options: { create: optionData(q) },
      },
    });
  }
  await syncMaxScore(assignmentId);
  return input.questions.length;
}
