import type { Metadata } from "next";
import { requireRole } from "@/lib/auth/require";
import { ROLES } from "@/config/roles";
import { listInstructors } from "@/server/services/batch-service";
import {
  listAssignmentsAdmin,
  assignmentStats,
  backfillAssignmentNumbers,
  listCoursesForSelect,
  listBatchesForSelect,
  listStudentsForSelect,
} from "@/server/services/assignment-service";
import { AssignmentsClient } from "@/components/admin/assignments/assignments-client";

export const metadata: Metadata = { title: "Assignments" };

function str(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" && v.length ? v : undefined;
}

export default async function AssignmentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  const sp = await searchParams;
  const query = {
    page: Math.max(1, Number(sp.page) || 1),
    // The client opens on the folder view, which needs the whole tree; only an
    // explicit table view pages down to 10.
    pageSize: str(sp.view) === "table" ? 10 : 500,
    search: str(sp.search),
    courseId: str(sp.course),
    batchId: str(sp.batch),
    type: str(sp.type),
    dueFrom: str(sp.from),
    dueTo: str(sp.to),
    needsGrading: str(sp.grading) === "pending",
    // "filter everything as per instructor" — listAssignmentsAdmin already
    // scopes to one instructor's courses; this exposes it to the office.
    instructorId: str(sp.instructor),
    view: str(sp.view),
  };

  // Number anything made before numbering existed, so what an admin sees in the
  // table is what the assignment actually carries.
  await backfillAssignmentNumbers();

  const [{ assignments, total }, stats, courses, batches, students, instructors] =
    await Promise.all([
      listAssignmentsAdmin(query),
      assignmentStats(),
      listCoursesForSelect(),
      listBatchesForSelect(),
      listStudentsForSelect(),
      listInstructors(),
    ]);

  return (
    <AssignmentsClient
      assignments={assignments}
      total={total}
      query={query}
      stats={stats}
      instructors={instructors}
      courses={courses}
      batches={batches}
      students={students}
    />
  );
}
