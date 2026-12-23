"use client";

import { useCallback, useState, type FormEvent } from "react";
import { useRouter, usePathname } from "next/navigation";
import { format } from "date-fns";
import {
  Plus,
  Upload,
  MoreHorizontal,
  Pencil,
  Copy,
  Trash2,
  Loader2,
  ClipboardList,
  CalendarClock,
  FileCheck2,
  Hourglass,
  X,
  Eye,
  Users,
  Award,
  FolderTree,
  ListChecks,
} from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";
import { GroupField } from "@/components/admin/groups/group-field";
import { api, ApiError } from "@/lib/api-client";
import { DataTable, type Column } from "@/components/shared/data-table";
import {
  FolderExplorer,
  segmentsOf,
} from "@/components/shared/folder-explorer";
import {
  FolderDepthFilter,
  deepestLevel,
  type FolderDepth,
} from "@/components/shared/folder-depth-filter";
import { PageHeader } from "@/components/shared/page-header";
import { StatCards, type StatCard } from "@/components/shared/stat-cards";
import { AssignmentImportDialog } from "./assignment-import-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { AssignmentDetailSheet } from "@/components/admin/assignments/assignment-detail-sheet";
import { AssignmentQuestionsSheet } from "@/components/admin/assignments/assignment-questions-sheet";
import { AudiencePicker } from "@/components/shared/audience-picker";
import {
  ASSIGNMENT_TYPES,
  ASSIGNMENT_TYPE_LABEL,
  ASSIGNMENT_GRADING_MODES,
  ASSIGNMENT_GRADING_MODE_LABEL,
} from "@/lib/validations/assignment";

interface AssignmentRow {
  id: string;
  /** Permanent academy-wide number, and the order within the course. */
  assignmentNo: number;
  sequence: number;
  groupIds: string[];
  groupPaths: string[];
  title: string;
  type: string;
  gradingMode: string;
  courseId: string | null;
  courseTitle: string | null;
  batchIds: string[];
  batchNames: string[];
  createdByName: string;
  maxScore: number;
  maxScoreManual?: boolean;
  dueDate: string | null;
  isOverdue: boolean;
  allowLate: boolean;
  releaseAt: string | null;
  maxAttempts: number;
  submissions: number;
  needsGrading: number;
}
interface Stats {
  total: number;
  upcoming: number;
  submissions: number;
  needsGrading: number;
}
interface Query {
  page: number;
  pageSize: number;
  search?: string;
  courseId?: string;
  batchId?: string;
  type?: string;
  dueFrom?: string;
  dueTo?: string;
  needsGrading?: boolean;
  /** Scope to one instructor's courses. */
  instructorId?: string;
  view?: string;
}
interface Opt {
  id: string;
  title: string;
}
interface BatchOpt {
  id: string;
  name: string;
  courseId: string;
  courseTitle: string;
}
interface StudentOpt {
  id: string;
  name: string;
  email: string;
}

const ALL = "all";
const NONE = "none";

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function fmtDue(iso: string | null): string {
  return iso ? format(new Date(iso), "d MMM yyyy, h:mm a") : "No due date";
}

interface FormState {
  title: string;
  description: string;
  instructions: string;
  courseId: string;
  type: string;
  gradingMode: string;
  maxScore: string;
  maxScoreManual: boolean;
  dueDate: string;
  allowLate: boolean;
  releaseAt: string;
  maxAttempts: string;
  batchIds: string[];
  studentIds: string[];
}
const EMPTY: FormState = {
  title: "",
  description: "",
  instructions: "",
  courseId: "",
  type: "FILE",
  gradingMode: "MANUAL",
  maxScore: "100",
  maxScoreManual: false,
  dueDate: "",
  allowLate: false,
  releaseAt: "",
  maxAttempts: "0",
  batchIds: [],
  studentIds: [],
};
/**
 * Prefill from the row while the full record loads. The list carries enough for
 * the dialog to open populated; description, instructions and the individual
 * learners come from the detail fetch a moment later.
 */
function fromRow(a: AssignmentRow): FormState {
  return {
    title: a.title,
    description: "",
    instructions: "",
    courseId: a.courseId ?? "",
    type: a.type,
    gradingMode: a.gradingMode,
    maxScore: String(a.maxScore),
    maxScoreManual: a.maxScoreManual ?? false,
    dueDate: a.dueDate ? toLocalInput(a.dueDate) : "",
    allowLate: a.allowLate,
    releaseAt: a.releaseAt ? toLocalInput(a.releaseAt) : "",
    maxAttempts: String(a.maxAttempts),
    batchIds: a.batchIds,
    studentIds: [],
  };
}

export function AssignmentsClient({
  assignments,
  total,
  query,
  stats,
  courses,
  batches,
  students,
  instructors = [],
  basePath = "/admin/assignments",
  canExport = true,
}: {
  assignments: AssignmentRow[];
  total: number;
  query: Query;
  stats: Stats;
  courses: Opt[];
  batches: BatchOpt[];
  students: StudentOpt[];
  /**
   * Who the office may narrow the list to. Empty on an instructor's own
   * page, where the answer is always themselves.
   */
  instructors?: { id: string; name: string }[];
  /** Instructors may import a question paper but not download the answer key. */
  /** Where this copy lives, so its links stay inside admin or instructor. */
  basePath?: string;
  canExport?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState(query.search ?? "");
  const [depth, setDepth] = useState<FolderDepth>(0);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [editing, setEditing] = useState<AssignmentRow | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState<AssignmentRow | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [questionsFor, setQuestionsFor] = useState<AssignmentRow | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [duplicating, setDuplicating] = useState<string | null>(null);

  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const hasFilters = Boolean(
    query.search ||
    query.courseId ||
    query.batchId ||
    query.type ||
    query.dueFrom ||
    query.dueTo ||
    query.needsGrading,
  );
  /** Picking a course narrows the batch filter to that course's cohorts. */
  const batchOptions = query.courseId
    ? batches.filter((b) => b.courseId === query.courseId)
    : batches;

  const setParams = useCallback(
    (next: Record<string, string | number | undefined>) => {
      const merged = {
        search: query.search,
        course: query.courseId,
        batch: query.batchId,
        type: query.type,
        from: query.dueFrom,
        to: query.dueTo,
        grading: query.needsGrading ? "pending" : undefined,
        instructor: query.instructorId,
        view: query.view,
        page: query.page,
        ...next,
      };
      const p = new URLSearchParams();
      if (merged.search) p.set("search", String(merged.search));
      if (merged.course) p.set("course", String(merged.course));
      if (merged.batch) p.set("batch", String(merged.batch));
      if (merged.type) p.set("type", String(merged.type));
      if (merged.from) p.set("from", String(merged.from));
      if (merged.to) p.set("to", String(merged.to));
      if (merged.grading) p.set("grading", String(merged.grading));
      if (merged.instructor) p.set("instructor", String(merged.instructor));
      if (merged.page && Number(merged.page) > 1)
        p.set("page", String(merged.page));
      const qs = p.toString();
      router.push(qs ? `${pathname}?${qs}` : pathname);
    },
    [router, pathname, query],
  );

  function clearFilters() {
    setSearch("");
    setParams({
      search: undefined,
      course: undefined,
      batch: undefined,
      type: undefined,
      from: undefined,
      to: undefined,
      page: 1,
    });
  }
  function set<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      // Switching course invalidates cohorts picked from the previous one.
      if (key === "courseId") {
        next.batchIds = prev.batchIds.filter(
          (id) => batches.find((b) => b.id === id)?.courseId === value,
        );
      }
      return next;
    });
  }
  /** Cohorts of the course chosen in the dialog. */
  const formBatches = form.courseId
    ? batches.filter((b) => b.courseId === form.courseId)
    : batches;

  function openCreate() {
    setEditing(null);
    setForm(EMPTY);
    setDialogOpen(true);
  }
  /**
   * Open the editor straight away on what the list already knows, then fill in
   * the long fields and the individually-set learners once they arrive — so the
   * dialog never sits blank waiting on a round-trip.
   */
  function openEdit(a: AssignmentRow) {
    setEditing(a);
    setForm(fromRow(a));
    setDialogOpen(true);
    setLoadingDetail(true);
    api
      .get<{
        description: string | null;
        instructions: string | null;
        students: { id: string }[];
      }>(`/api/assignments/${a.id}`)
      .then((d) =>
        setForm((f) => ({
          ...f,
          description: d.description ?? "",
          instructions: d.instructions ?? "",
          studentIds: d.students.map((s) => s.id),
        })),
      )
      .catch(() => {})
      .finally(() => setLoadingDetail(false));
  }

  /**
   * Copy an assignment — the same action quizzes and study material offer. The
   * copy keeps the course, batches, named learners, folder and settings and
   * starts with an empty question bank (like a quiz); it is created hidden so an
   * empty draft never shows to learners. It drops into the list as "… (copy)";
   * the office opens it to add the questions and set when it goes live.
   */
  async function duplicate(a: AssignmentRow) {
    setDuplicating(a.id);
    try {
      const res = await api.post<{ id: string; message: string }>(
        `/api/assignments/${a.id}/duplicate`,
        {},
      );
      toast.success(res.message);
      router.refresh();
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't duplicate.",
      );
    } finally {
      setDuplicating(null);
    }
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    const payload = {
      title: form.title,
      description: form.description || undefined,
      instructions: form.instructions || undefined,
      courseId: form.courseId || undefined,
      type: form.type,
      gradingMode: form.gradingMode,
      maxScore: Number(form.maxScore) || 100,
      maxScoreManual: form.maxScoreManual,
      dueDate: form.dueDate || undefined,
      allowLate: form.allowLate,
      releaseAt: form.releaseAt || undefined,
      maxAttempts: Number(form.maxAttempts) || 0,
      batchIds: form.batchIds,
      studentIds: form.studentIds,
    };
    try {
      if (editing) {
        await api.patch(`/api/assignments/${editing.id}`, payload);
        toast.success("Assignment updated.");
      } else {
        await api.post("/api/assignments", payload);
        toast.success("Assignment created.");
      }
      setDialogOpen(false);
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        const d = err.details as { issues?: { message: string }[] } | undefined;
        toast.error(d?.issues?.[0]?.message ?? err.message);
      } else toast.error("Save failed.");
    } finally {
      setSaving(false);
    }
  }

  /** Drag-and-drop in the folder view: one folder's ids in their new order. */
  async function reorderGroup(ids: string[]) {
    try {
      await api.patch("/api/assignments/reorder", { ids });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't reorder.");
    }
  }

  const deepestFolders = deepestLevel(
    assignments.flatMap((a) => a.groupPaths),
  );

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await api.del(`/api/assignments/${deleting.id}`);
      toast.success("Assignment deleted.");
      setDeleting(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Delete failed.");
    }
  }

  const statCards: StatCard[] = [
    {
      label: "Assignments",
      value: stats.total,
      icon: ClipboardList,
      tone: "text-rose-500",
      hint: "Every assignment. Tap to clear the filters.",
      active: !hasFilters,
      onClick: () =>
        setParams({
          course: undefined,
          batch: undefined,
          type: undefined,
          from: undefined,
          to: undefined,
          grading: undefined,
          search: undefined,
          page: 1,
        }),
    },
    {
      label: "Upcoming due",
      value: stats.upcoming,
      icon: CalendarClock,
      tone: "text-sky-500",
      hint: "Due today or later.",
      active: Boolean(query.dueFrom) && !query.dueTo,
      onClick: () =>
        setParams({
          from: query.dueFrom
            ? undefined
            : new Date().toISOString().slice(0, 10),
          to: undefined,
          page: 1,
        }),
    },
    {
      label: "Submissions",
      value: stats.submissions,
      icon: FileCheck2,
      tone: "text-violet-500",
    },
    {
      label: "Needs grading",
      value: stats.needsGrading,
      icon: Hourglass,
      tone: "text-amber-500",
      hint: "Papers with work still to mark.",
      active: Boolean(query.needsGrading),
      onClick: () =>
        setParams({
          grading: query.needsGrading ? undefined : "pending",
          page: 1,
        }),
    },
  ];

  function rowActions(a: AssignmentRow) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" />}
          aria-label="Actions"
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setDetailId(a.id)}>
            <Eye className="size-4" /> View &amp; grade
          </DropdownMenuItem>
          {a.type !== "FILE" && (
            <DropdownMenuItem onClick={() => setQuestionsFor(a)}>
              <ListChecks className="size-4" /> Questions
            </DropdownMenuItem>
          )}
          <DropdownMenuItem onClick={() => openEdit(a)}>
            <Pencil className="size-4" /> Edit
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={duplicating === a.id}
            onClick={() => void duplicate(a)}
          >
            {duplicating === a.id ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Copy className="size-4" />
            )}
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => setDeleting(a)}
          >
            <Trash2 className="size-4" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function submissionsCell(a: AssignmentRow) {
    return (
      <span className="flex items-center gap-2 text-sm">
        <span className="flex items-center gap-1 tabular-nums">
          <Users className="text-muted-foreground size-3.5" /> {a.submissions}
        </span>
        {a.needsGrading > 0 && (
          <Badge
            variant="secondary"
            className="bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
          >
            {a.needsGrading} to grade
          </Badge>
        )}
      </span>
    );
  }

  const columns: Column<AssignmentRow>[] = [
    {
      key: "title",
      header: "Assignment",
      cell: (a) => (
        <div className="min-w-0">
          <p className="flex items-center gap-2 truncate font-medium">
            {a.assignmentNo > 0 && (
              <span className="text-muted-foreground shrink-0 font-mono text-xs">
                #{a.assignmentNo}
              </span>
            )}
            <span className="truncate">{a.title}</span>
            {a.type !== "FILE" && (
              <Badge variant="secondary" className="shrink-0 text-[10px]">
                {a.type}
              </Badge>
            )}
          </p>
          <p className="text-muted-foreground truncate text-xs">
            {a.courseTitle ?? "No course"}
            {a.sequence > 0 && ` · no. ${a.sequence} on the course`} ·{" "}
            {a.createdByName}
          </p>
        </div>
      ),
    },
    {
      key: "batches",
      header: "Set for",
      cell: (a) =>
        a.batchNames.length === 0 ? (
          <span className="text-muted-foreground text-sm">Whole course</span>
        ) : (
          <span className="flex max-w-[13rem] flex-wrap gap-1">
            {a.batchNames.slice(0, 2).map((name, i) => (
              <Badge
                key={name}
                variant="secondary"
                className="cursor-pointer text-[10px] font-normal"
                onClick={() => setParams({ batch: a.batchIds[i], page: 1 })}
              >
                {name}
              </Badge>
            ))}
            {a.batchNames.length > 2 && (
              <span className="text-muted-foreground text-xs">
                +{a.batchNames.length - 2}
              </span>
            )}
          </span>
        ),
    },
    {
      key: "due",
      header: "Due",
      cell: (a) => (
        <span
          className={
            a.dueDate
              ? a.isOverdue
                ? "text-sm whitespace-nowrap text-rose-600"
                : "text-sm whitespace-nowrap"
              : "text-muted-foreground text-sm"
          }
        >
          {a.dueDate ? format(new Date(a.dueDate), "d MMM yyyy") : "—"}
        </span>
      ),
    },
    {
      key: "maxScore",
      header: "Max",
      cell: (a) => a.maxScore,
      className: "tabular-nums",
    },
    { key: "submissions", header: "Submissions", cell: submissionsCell },
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      headerClassName: "w-10",
      cell: (a) => rowActions(a),
    },
  ];

  function renderCard(a: AssignmentRow) {
    return (
      <div className="rounded-xl border p-4">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => setDetailId(a.id)}
            className="min-w-0 flex-1 text-left"
          >
            <p className="truncate font-medium">{a.title}</p>
            <p className="text-muted-foreground truncate text-xs">
              {a.courseTitle ?? "No course"} · {a.createdByName}
            </p>
          </button>
          {rowActions(a)}
        </div>
        <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="flex items-center gap-1">
            <CalendarClock className="size-3.5" /> {fmtDue(a.dueDate)}
          </span>
          <span className="flex items-center gap-1">
            <Award className="size-3.5" /> {a.maxScore} pts
          </span>
        </div>
        <div className="mt-2">{submissionsCell(a)}</div>
      </div>
    );
  }

  const canSave = form.title.trim().length >= 3 && Number(form.maxScore) >= 1;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Assignments"
        description="Create assignments, track submissions and grade your learners."
        actions={
          <div className="flex flex-wrap gap-2">
            {/* The folders existed and had no door: "assignment me grouping ka
                option nhi hai". Quizzes and study material both carry this
                button; assignments never did. */}
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <Link
                  href={`${basePath.replace("/assignments", "")}/groups/assignment`}
                />
              }
            >
              <FolderTree className="size-4" /> Groups
            </Button>
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload className="size-4" /> Bulk upload
            </Button>
            <Button onClick={openCreate}>
              <Plus className="size-4" /> New assignment
            </Button>
          </div>
        }
      />

      <AssignmentImportDialog open={importOpen} onOpenChange={setImportOpen} />

      {/* Summary */}
      <StatCards
        cards={statCards}
        className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4"
      />

      {/* Folder view: the shared drill-in the client asked for across every
          list — sub-folders first, then the assignments in the folder you are
          in, dragged to reorder. The table stays a tap away. */}
      {/* Folder view and table view show together — "upar folder niche table". */}
      <div>
        <FolderExplorer
          items={[...assignments].sort((a, b) => a.sequence - b.sequence)}
          keyOf={(a) => a.id}
          getPaths={(a) =>
            a.groupPaths.length ? a.groupPaths.map(segmentsOf) : [["Ungrouped"]]
          }
          depth={depth}
          query={query.search}
          noun={{ one: "assignment", many: "assignments" }}
          emptyLabel={
            hasFilters ? "No matching assignments." : "No assignments yet."
          }
          onReorder={(ids) => void reorderGroup(ids)}
          renderItem={(a) => (
            <div className="flex items-center gap-3 py-2.5 pr-3 pl-1">
              <span className="text-muted-foreground w-10 shrink-0 text-xs tabular-nums">
                #{a.assignmentNo}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{a.title}</p>
                <p className="text-muted-foreground truncate text-xs">
                  {a.courseTitle ?? "No course"}
                  {a.batchNames.length ? ` · ${a.batchNames.join(", ")}` : ""}
                </p>
              </div>
              {a.needsGrading > 0 && (
                <Badge
                  variant="secondary"
                  className="shrink-0 text-[10px] text-amber-700 dark:text-amber-300"
                >
                  {a.needsGrading} to grade
                </Badge>
              )}
              <Button
                size="icon-sm"
                variant="ghost"
                className="shrink-0"
                onClick={() => openEdit(a)}
                aria-label={`Edit ${a.title}`}
                title="Edit"
              >
                <Pencil className="size-4" />
              </Button>
            </div>
          )}
        />
      </div>

      <DataTable
        columns={columns}
        data={assignments}
        rowKey={(a) => a.id}
        renderCard={renderCard}
        emptyIcon={ClipboardList}
        emptyTitle={
          hasFilters ? "No matching assignments" : "No assignments yet"
        }
        emptyDescription={
          hasFilters
            ? "Try adjusting your search or filters."
            : "Create your first assignment to get started."
        }
        toolbar={
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setParams({ search: search || undefined, page: 1 });
              }}
              className="flex-1 sm:max-w-xs"
            >
              <Input
                placeholder="Search assignments…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </form>
            <div className="flex flex-wrap gap-2">
              <FolderDepthFilter
                value={depth}
                onChange={setDepth}
                deepest={deepestFolders}
              />
              <Select
                value={query.courseId ?? ALL}
                onValueChange={(v) =>
                  setParams({
                    course: !v || v === ALL ? undefined : v,
                    // A cohort from another course would filter everything out.
                    batch: undefined,
                    page: 1,
                  })
                }
              >
                <SelectTrigger className="w-44">
                  <SelectValue>
                    {(v) =>
                      !v || v === ALL
                        ? "All courses"
                        : (courses.find((c) => c.id === v)?.title ?? "Course")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All courses</SelectItem>
                  {courses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={query.batchId ?? ALL}
                onValueChange={(v) =>
                  setParams({ batch: !v || v === ALL ? undefined : v, page: 1 })
                }
              >
                <SelectTrigger className="w-40">
                  <SelectValue>
                    {(v) =>
                      !v || v === ALL
                        ? "All batches"
                        : (batches.find((b) => b.id === v)?.name ?? "Batch")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All batches</SelectItem>
                  {batchOptions.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {instructors.length > 0 && (
                <Select
                  value={query.instructorId ?? ALL}
                  onValueChange={(v) =>
                    setParams({
                      instructor: !v || v === ALL ? undefined : String(v),
                      page: 1,
                    })
                  }
                >
                  <SelectTrigger className="flex-1 sm:w-44">
                    <SelectValue>
                      {(v) =>
                        !v || v === ALL
                          ? "All instructors"
                          : (instructors.find((x) => x.id === v)?.name ??
                            "Instructor")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All instructors</SelectItem>
                    {instructors.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Select
                value={query.type ?? ALL}
                onValueChange={(v) =>
                  setParams({ type: !v || v === ALL ? undefined : v, page: 1 })
                }
              >
                <SelectTrigger className="w-36">
                  <SelectValue>
                    {(v) =>
                      !v || v === ALL
                        ? "All types"
                        : ASSIGNMENT_TYPE_LABEL[String(v)]
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All types</SelectItem>
                  {ASSIGNMENT_TYPES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {ASSIGNMENT_TYPE_LABEL[t]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {/* Due-date window — "what's due this week" is the question the
                  admin team actually asks of this page. */}
              <div className="flex items-center gap-1.5">
                <Input
                  type="date"
                  aria-label="Due on or after"
                  className="w-[9.5rem]"
                  value={query.dueFrom ?? ""}
                  onChange={(e) =>
                    setParams({ from: e.target.value || undefined, page: 1 })
                  }
                />
                <span className="text-muted-foreground text-sm">to</span>
                <Input
                  type="date"
                  aria-label="Due on or before"
                  className="w-[9.5rem]"
                  value={query.dueTo ?? ""}
                  onChange={(e) =>
                    setParams({ to: e.target.value || undefined, page: 1 })
                  }
                />
              </div>
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={clearFilters}
                  className="text-muted-foreground"
                >
                  <X className="size-4" /> Clear
                </Button>
              )}
            </div>
          </div>
        }
        footer={
          <div className="flex items-center justify-between">
            <p className="text-muted-foreground text-sm">
              {total} {total === 1 ? "assignment" : "assignments"}
            </p>
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={query.page <= 1}
                onClick={() => setParams({ page: query.page - 1 })}
              >
                Previous
              </Button>
              <span className="text-muted-foreground text-sm">
                Page {query.page} of {totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={query.page >= totalPages}
                onClick={() => setParams({ page: query.page + 1 })}
              >
                Next
              </Button>
            </div>
          </div>
        }
      />

      {/* Create / edit dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit assignment" : "New assignment"}
            </DialogTitle>
            <DialogDescription>
              {editing
                ? "Update this assignment."
                : "Create an assignment for a course."}
              {loadingDetail && (
                <span className="text-muted-foreground ml-2 inline-flex items-center gap-1">
                  <Loader2 className="size-3 animate-spin" /> loading details…
                </span>
              )}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="a-title">Title</Label>
              <Input
                id="a-title"
                value={form.title}
                onChange={(e) => set("title", e.target.value)}
                placeholder="e.g. Build a REST API with Node"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-desc">Short description</Label>
              <Input
                id="a-desc"
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="One-line summary (optional)"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="a-inst">Instructions</Label>
              <Textarea
                id="a-inst"
                rows={3}
                value={form.instructions}
                onChange={(e) => set("instructions", e.target.value)}
                placeholder="What should learners do and submit? (optional)"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Course</Label>
              <Select
                value={form.courseId || NONE}
                onValueChange={(v) =>
                  set("courseId", v === NONE ? "" : (v ?? ""))
                }
              >
                <SelectTrigger className="w-full">
                  <SelectValue>
                    {(v) =>
                      !v || v === NONE
                        ? "None"
                        : (courses.find((c) => c.id === v)?.title ?? "None")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>None</SelectItem>
                  {courses.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Assignment type</Label>
                <Select
                  value={form.type}
                  onValueChange={(v) => v && set("type", v)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(v) => ASSIGNMENT_TYPE_LABEL[String(v)]}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ASSIGNMENT_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {ASSIGNMENT_TYPE_LABEL[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Marking</Label>
                <Select
                  value={form.gradingMode}
                  onValueChange={(v) => v && set("gradingMode", v)}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(v) => ASSIGNMENT_GRADING_MODE_LABEL[String(v)]}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {ASSIGNMENT_GRADING_MODES.map((g) => (
                      <SelectItem key={g} value={g}>
                        {ASSIGNMENT_GRADING_MODE_LABEL[g]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {form.type !== "FILE" && (
              <p className="text-muted-foreground rounded-lg border border-dashed p-3 text-xs">
                {editing
                  ? "Add the questions from the row menu — Questions."
                  : "Create the assignment first, then add its questions from the row menu."}
                {form.type === "MCQ"
                  ? " Multiple-choice answers are marked automatically."
                  : form.gradingMode === "AUTO"
                    ? " Written answers are checked against the model answer you set — spacing, capitals and punctuation are ignored, and you can accept more than one wording by separating them with a | bar."
                    : " Written answers are marked by hand against the model answer you set."}
              </p>
            )}

            {/* Folders, so a whole set can be handed to a batch at once. On a
                new assignment this says "save it first" rather than hiding,
                which is what made grouping look missing. */}
            <div className="space-y-1.5">
              <Label>Groups</Label>
              <GroupField
                kind="ASSIGNMENT"
                itemId={editing?.id ?? null}
                label=""
              />
            </div>

            {/* Who it's set for. Nothing chosen = the whole course, which is how
                assignments behaved before cohorts could be named. */}
            <AudiencePicker
              label="Batches"
              emptyMeans="No batch chosen — everyone on the course gets it."
              searchPlaceholder="Search batches…"
              options={formBatches.map((b) => ({
                id: b.id,
                label: b.name,
                hint: b.courseTitle,
              }))}
              selected={form.batchIds}
              onChange={(ids) => set("batchIds", ids)}
              maxHeight="12rem"
            />

            <AudiencePicker
              label="Additional students"
              emptyMeans="Nobody added individually."
              searchPlaceholder="Search learners…"
              options={students.map((st) => ({
                id: st.id,
                label: st.name,
                hint: st.email,
              }))}
              selected={form.studentIds}
              onChange={(ids) => set("studentIds", ids)}
              maxHeight="12rem"
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="a-max">Max score</Label>
                  {/* A question paper sets its own total, but the academy
                      sometimes marks it out of something else — so the number
                      can be taken over by hand, and handed back. */}
                  {form.type !== "FILE" && (
                    <button
                      type="button"
                      className="text-primary text-xs font-medium hover:underline"
                      onClick={() =>
                        set("maxScoreManual", !form.maxScoreManual)
                      }
                    >
                      {form.maxScoreManual ? "Use questions’ total" : "Edit"}
                    </button>
                  )}
                </div>
                <Input
                  id="a-max"
                  type="number"
                  min={1}
                  value={form.maxScore}
                  onChange={(e) => set("maxScore", e.target.value)}
                  disabled={form.type !== "FILE" && !form.maxScoreManual}
                />
                {form.type !== "FILE" && (
                  <p className="text-muted-foreground text-xs">
                    {form.maxScoreManual
                      ? "Set by hand. Adding questions won’t change it."
                      : "Set from the questions’ total points."}
                  </p>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="a-due">Due date</Label>
                  {/* iPadOS opens its own calendar here and never gives the date
                      back — "select kr do phir hat ti nhi hai". This clears it
                      on every device. */}
                  {form.dueDate && (
                    <button
                      type="button"
                      className="text-primary text-xs font-medium hover:underline"
                      onClick={() => set("dueDate", "")}
                    >
                      Clear
                    </button>
                  )}
                </div>
                <Input
                  id="a-due"
                  type="datetime-local"
                  value={form.dueDate}
                  onChange={(e) => set("dueDate", e.target.value)}
                />
                <p className="text-muted-foreground text-xs">
                  Blank means no deadline.
                </p>
              </div>
            </div>

            {/* Release and attempts — the assignment half of "students ko saare
                assignment ek saath nhi denge". */}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="a-rel">Opens on</Label>
                  {form.releaseAt && (
                    <button
                      type="button"
                      className="text-primary text-xs font-medium hover:underline"
                      onClick={() => set("releaseAt", "")}
                    >
                      Clear
                    </button>
                  )}
                </div>
                <Input
                  id="a-rel"
                  type="datetime-local"
                  value={form.releaseAt}
                  onChange={(e) => set("releaseAt", e.target.value)}
                />
                <p className="text-muted-foreground text-xs">
                  Blank shows it straight away.
                </p>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="a-att">Submissions allowed</Label>
                <Input
                  id="a-att"
                  type="number"
                  min={0}
                  value={form.maxAttempts}
                  onChange={(e) => set("maxAttempts", e.target.value)}
                  placeholder="0 = platform default"
                />
                <p className="text-muted-foreground text-xs">
                  0 uses the limit in Settings → Learning.
                </p>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm">
              <Switch
                checked={form.allowLate}
                onCheckedChange={(v) => set("allowLate", v)}
              />
              Allow late submissions
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!canSave || saving}>
                {saving && <Loader2 className="size-4 animate-spin" />}
                {editing ? "Save changes" : "Create assignment"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AssignmentDetailSheet
        assignmentId={detailId}
        onOpenChange={(o) => !o && setDetailId(null)}
      />

      <AssignmentQuestionsSheet
        assignment={questionsFor}
        canExport={canExport}
        onOpenChange={(o) => !o && setQuestionsFor(null)}
      />

      <AlertDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the assignment and all its submissions.
              This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDelete}
              className="bg-destructive hover:bg-destructive/90 text-white"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
