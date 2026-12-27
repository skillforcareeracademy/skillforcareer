"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  Plus,
  MoreHorizontal,
  PlayCircle,
  Pencil,
  Trash2,
  Download,
  Copy,
  Loader2,
  FileQuestion,
  Send,
  Undo2,
  ListChecks,
  Users,
  X,
  ArrowUp,
  ArrowDown,
  FolderTree,
  Globe,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { DataTable, type Column } from "@/components/shared/data-table";
import { PageHeader } from "@/components/shared/page-header";
import { StatCards, type StatCard } from "@/components/shared/stat-cards";
import { ExportDialog } from "@/components/shared/export-dialog";
import { ImportButton } from "@/components/shared/import-button";
import type { ImportMode } from "@/lib/validations/import-mode";
import {
  QUIZ_EXPORT_COLUMNS,
  DEFAULT_QUIZ_COLUMNS,
  QUIZ_TYPES,
  QUIZ_TYPE_LABEL,
  QUIZ_TYPE_NONE,
} from "@/lib/validations/quiz";
import type { GroupOption } from "@/server/services/content-group-service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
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
  QUIZ_DIFFICULTIES,
  QUIZ_DIFFICULTY_LABEL,
} from "@/lib/validations/quiz";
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
import {
  CourseCategoryPicker,
  type CourseOption,
} from "@/components/shared/course-category-picker";
import {
  FolderDepthFilter,
  deepestLevel,
  type FolderDepth,
} from "@/components/shared/folder-depth-filter";
import {
  FolderExplorer,
  segmentsOf,
} from "@/components/shared/folder-explorer";

interface QuizRow {
  id: string;
  title: string;
  /** Permanent, never renumbered. */
  quizNo: number;
  sequence: number;
  difficulty: string;
  quizType: string | null;
  courseId: string | null;
  courseTitle: string | null;
  categoryId: string | null;
  categoryName: string | null;
  subCategoryId: string | null;
  subCategoryName: string | null;
  /** The folders it is filed in, from the shared group system. */
  groupIds: string[];
  groupPaths: string[];
  batchIds: string[];
  batchNames: string[];
  createdByName: string;
  passingScore: number;
  timeLimitMinutes: number | null;
  isPublished: boolean;
  isPublic: boolean;
  questions: number;
  attempts: number;
}
interface Stats {
  total: number;
  published: number;
  draft: number;
  attempts: number;
}
interface Query {
  page: number;
  pageSize: number;
  search?: string;
  courseId?: string;
  batchId?: string;
  status?: string;
  categoryId?: string;
  subCategoryId?: string;
  difficulty?: string;
  quizType?: string;
  /** Scope to one instructor's quizzes. */
  ownerId?: string;
  sort?: string;
  /** "folders" or the table. Kept in the URL so the page can load them all. */
  view?: string;
}
interface CategoryOpt {
  id: string;
  name: string;
  parentId: string | null;
}
interface BatchOpt {
  id: string;
  name: string;
  courseId: string;
  courseTitle: string;
}

const ALL = "all";
/** Filter value for quizzes nobody has grouped yet — matches the service. */
const UNGROUPED = "none";
const STATUS_OPTIONS = [
  { value: "PUBLISHED", label: "Published" },
  { value: "DRAFT", label: "Draft" },
];

export function QuizzesClient({
  quizzes,
  total,
  query,
  stats,
  courses,
  batches,
  categories = [],
  groups = [],
  instructors = [],
  basePath = "/admin/quizzes",
}: {
  quizzes: QuizRow[];
  total: number;
  query: Query;
  stats: Stats;
  courses: CourseOption[];
  batches: BatchOpt[];
  /** Quiz groups: parents, and sub-categories carrying their `parentId`. */
  categories?: CategoryOpt[];
  /** The shared folder tree, for narrowing an export to one shelf. */
  groups?: GroupOption[];
  /**
   * Who the office may narrow the list to. Empty on an instructor's own
   * page, where the answer is always themselves and the picker would only
   * let them enumerate their colleagues.
   */
  instructors?: { id: string; name: string }[];
  basePath?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  // Where this list's filters are remembered between visits, per panel (admin
  // vs instructor). "jab mai back jane pr mere filter hatt jaate hain so filter
  // hatna nhi chahiye jab tak mai khud na htau" — so they survive leaving the
  // list for a quiz and coming back, however the office comes back.
  const FILTERS_KEY = `sfc:quiz-filters:${basePath}`;
  const [search, setSearch] = useState(query.search ?? "");
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  /** Folders, as the learner sees them, or the flat table. */


  /**
   * How deep the folder list goes. First level by default — the academy's
   * tree is several deep and all of it at once is unreadable.
   */
  const [depth, setDepth] = useState<FolderDepth>(0);

  /** This page's quizzes, gathered under the folders they are filed in. */

  const deepest = useMemo(
    () => deepestLevel(quizzes.flatMap((z) => z.groupPaths)),
    [quizzes],
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  /** Which quiz is being copied, so its menu row can show it working. */
  const [duplicating, setDuplicating] = useState<string | null>(null);
  // Duplicate: the quiz being copied and how many copies to make.
  const [multiCopy, setMultiCopy] = useState<QuizRow | null>(null);
  const [copyCount, setCopyCount] = useState("1");
  const [newCourse, setNewCourse] = useState("");
  /** How the course list in the new-quiz dialog is narrowed. A view only. */
  const [newCourseCategory, setNewCourseCategory] = useState("");
  const [newCourseSubCategory, setNewCourseSubCategory] = useState("");
  const [newCategory, setNewCategory] = useState("");
  const [newSubCategory, setNewSubCategory] = useState("");
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<QuizRow | null>(null);
  const [moving, setMoving] = useState(false);

  const totalPages = Math.max(1, Math.ceil(total / query.pageSize));
  const hasFilters = Boolean(
    query.search ||
    query.courseId ||
    query.batchId ||
    query.status ||
    query.categoryId ||
    query.subCategoryId ||
    query.difficulty,
  );
  const parentCategories = categories.filter((c) => !c.parentId);
  const subCategories = categories.filter(
    (c) => c.parentId === query.categoryId,
  );
  const formSubCategories = categories.filter(
    (c) => c.parentId === newCategory,
  );
  /** Numbering is per group, so only neighbours in the same group can swap. */
  const inSameGroup = (a: QuizRow, b: QuizRow) =>
    a.categoryId === b.categoryId && a.subCategoryId === b.subCategoryId;
  const bySequence = query.sort !== "recent";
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
        status: query.status,
        category: query.categoryId,
        sub: query.subCategoryId,
        difficulty: query.difficulty,
        type: query.quizType,
        instructor: query.ownerId,
        sort: query.sort,
        view: query.view,
        page: query.page,
        ...next,
      };
      const p = new URLSearchParams();
      if (merged.search) p.set("search", String(merged.search));
      if (merged.course) p.set("course", String(merged.course));
      if (merged.batch) p.set("batch", String(merged.batch));
      if (merged.status) p.set("status", String(merged.status));
      if (merged.category) p.set("category", String(merged.category));
      if (merged.sub) p.set("sub", String(merged.sub));
      if (merged.difficulty) p.set("difficulty", String(merged.difficulty));
      if (merged.type) p.set("type", String(merged.type));
      if (merged.instructor) p.set("instructor", String(merged.instructor));
      if (merged.sort) p.set("sort", String(merged.sort));
      if (merged.view) p.set("view", String(merged.view));
      if (merged.page && Number(merged.page) > 1)
        p.set("page", String(merged.page));
      const qs = p.toString();
      // Remember the current filters (an empty string when the office clears
      // them) so a later bare visit to the list can put them back.
      try {
        sessionStorage.setItem(FILTERS_KEY, qs);
      } catch {
        /* storage unavailable — persistence is a nicety, not a requirement */
      }
      router.push(qs ? `${pathname}?${qs}` : pathname);
    },
    [router, pathname, query, FILTERS_KEY],
  );

  // On arriving at the list: if the URL already carries filters (a bookmark, or
  // the browser's Back button), remember them; if it is bare but the office had
  // filters set earlier, put them back. Runs once — never loops, because the
  // restore is a replace and this is guarded.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const current = window.location.search.replace(/^\?/, "");
    try {
      if (current) {
        sessionStorage.setItem(FILTERS_KEY, current);
        return;
      }
      const saved = sessionStorage.getItem(FILTERS_KEY);
      if (saved) router.replace(`${pathname}?${saved}`);
    } catch {
      /* storage unavailable — skip restoring */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function clearFilters() {
    setSearch("");
    setParams({
      search: undefined,
      course: undefined,
      batch: undefined,
      status: undefined,
      category: undefined,
      sub: undefined,
      difficulty: undefined,
      page: 1,
    });
  }

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    setCreating(true);
    try {
      const { id } = await api.post<{ id: string }>("/api/quizzes", {
        title: newTitle,
        courseId: newCourse || undefined,
        categoryId: newCategory || undefined,
        subCategoryId: newSubCategory || undefined,
      });
      toast.success("Quiz created.");
      router.push(`${basePath}/${id}`);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't create quiz.",
      );
      setCreating(false);
    }
  }

  /**
   * "Ye duplicate pr click krne pr popup aana chahiye ki kitni copy bnani hain."
   * Duplicate always asks how many. One copy opens it, which is where the office
   * wants to be; several stay on the list, where they now are.
   */
  async function duplicateMany(e: FormEvent) {
    e.preventDefault();
    if (!multiCopy) return;
    const count = Math.floor(Number(copyCount));
    if (!Number.isFinite(count) || count < 1 || count > 50) {
      toast.error("Enter a number from 1 to 50.");
      return;
    }
    setDuplicating(multiCopy.id);
    try {
      const res = await api.post<{ id: string; ids: string[]; message: string }>(
        `/api/quizzes/${multiCopy.id}/duplicate`,
        { count },
      );
      toast.success(res.message);
      setMultiCopy(null);
      if (count === 1) {
        router.push(`${basePath}/${res.id}`);
        return;
      }
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't copy that quiz.",
      );
    } finally {
      setDuplicating(null);
    }
  }

  /** The free taster on the website's /quizzes page. */
  async function togglePublic(z: QuizRow) {
    try {
      const res = await api.post<{ message: string }>(
        `/api/quizzes/${z.id}/publish`,
        { isPublic: !z.isPublic },
      );
      toast.success(res.message);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Action failed.");
    }
  }

  async function togglePublish(z: QuizRow) {
    const publish = !z.isPublished;
    try {
      await api.post(`/api/quizzes/${z.id}/publish`, { publish });
      toast.success(publish ? "Published." : "Unpublished.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Action failed.");
    }
  }

  /**
   * Swap a quiz with its neighbour and renumber the group. The whole visible
   * group goes up in one request, so the numbers in the table are the numbers
   * in the database even if two people are reordering at once.
   */
  async function move(index: number, delta: number) {
    const to = index + delta;
    if (to < 0 || to >= quizzes.length || moving) return;
    if (!inSameGroup(quizzes[index], quizzes[to])) return;

    const group = quizzes.filter((z) => inSameGroup(z, quizzes[index]));
    const from = group.findIndex((z) => z.id === quizzes[index].id);
    const target = group.findIndex((z) => z.id === quizzes[to].id);
    const ids = group.map((z) => z.id);
    [ids[from], ids[target]] = [ids[target], ids[from]];

    setMoving(true);
    try {
      await api.patch("/api/quizzes/reorder", { ids });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't reorder.");
    } finally {
      setMoving(false);
    }
  }

  /** Drag-and-drop in the folder view: one folder's ids in their new order. */
  async function reorderGroup(ids: string[]) {
    setMoving(true);
    try {
      await api.patch("/api/quizzes/reorder", { ids });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't reorder.");
    } finally {
      setMoving(false);
    }
  }

  async function confirmDelete() {
    if (!deleting) return;
    try {
      await api.del(`/api/quizzes/${deleting.id}`);
      toast.success("Quiz deleted.");
      setDeleting(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Delete failed.");
    }
  }

  /**
   * Each figure narrows the list to exactly what it counts, and tapping the
   * same card again clears that — so the card is also the way back.
   */
  const statCards: StatCard[] = [
    {
      label: "Quizzes",
      value: stats.total,
      icon: FileQuestion,
      tone: "text-rose-500",
      hint: "Every quiz. Tap to clear the filters.",
      active: !hasFilters,
      onClick: () =>
        setParams({
          status: undefined,
          course: undefined,
          batch: undefined,
          category: undefined,
          sub: undefined,
          difficulty: undefined,
          search: undefined,
          sort: undefined,
          page: 1,
        }),
    },
    {
      label: "Published",
      value: stats.published,
      icon: Send,
      tone: "text-emerald-500",
      hint: "Quizzes learners can see.",
      active: query.status === "PUBLISHED",
      onClick: () =>
        setParams({
          status: query.status === "PUBLISHED" ? undefined : "PUBLISHED",
          page: 1,
        }),
    },
    {
      label: "Drafts",
      value: stats.draft,
      icon: Pencil,
      tone: "text-amber-500",
      hint: "Not published yet.",
      active: query.status === "DRAFT",
      onClick: () =>
        setParams({
          status: query.status === "DRAFT" ? undefined : "DRAFT",
          page: 1,
        }),
    },
    {
      label: "Attempts",
      value: stats.attempts,
      icon: Users,
      tone: "text-violet-500",
      // There is no "has attempts" filter to narrow to, so this orders the
      // list by the most-sat papers, which is the question behind the number.
      hint: "Sit the most-attempted papers at the top.",
      active: query.sort === "attempts",
      onClick: () =>
        setParams({
          sort: query.sort === "attempts" ? undefined : "attempts",
          view: "table",
          page: 1,
        }),
    },
  ];

  function statusBadge(z: QuizRow) {
    return z.isPublished ? (
      <span className="inline-flex flex-wrap gap-1">
        <Badge
          variant="secondary"
          className="bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
        >
          Published
        </Badge>
        {z.isPublic && (
          <Badge
            variant="secondary"
            className="bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300"
          >
            Free on website
          </Badge>
        )}
      </span>
    ) : (
      <Badge variant="secondary" className="bg-muted text-muted-foreground">
        Draft
      </Badge>
    );
  }

  function rowActions(z: QuizRow) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" />}
          aria-label="Actions"
        >
          <MoreHorizontal className="size-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem
            onClick={() => router.push(`${basePath}/${z.id}/preview`)}
          >
            <PlayCircle className="size-4" /> Preview as student
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => router.push(`${basePath}/${z.id}`)}>
            <Pencil className="size-4" /> Edit &amp; questions
          </DropdownMenuItem>
          {/* "Here provide an option to duplicate in quiz, assignment,
              batches, courses, study material and all." */}
          <DropdownMenuItem
            disabled={duplicating === z.id}
            onClick={() => {
              setCopyCount("1");
              setMultiCopy(z);
            }}
          >
            {duplicating === z.id ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Copy className="size-4" />
            )}
            Duplicate…
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => togglePublic(z)}>
            <Globe className="size-4" />
            {z.isPublic ? "Remove from website" : "Offer free on website"}
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => togglePublish(z)}>
            {z.isPublished ? (
              <>
                <Undo2 className="size-4" /> Unpublish
              </>
            ) : (
              <>
                <Send className="size-4" /> Publish
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuItem
            className="text-destructive focus:text-destructive"
            onClick={() => setDeleting(z)}
          >
            <Trash2 className="size-4" /> Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  const columns: Column<QuizRow>[] = [
    {
      key: "actions",
      header: <span className="sr-only">Actions</span>,
      headerClassName: "w-10",
      cell: (z) => rowActions(z),
    },
    {
      key: "sequence",
      header: "#",
      headerClassName: "w-20",
      cell: (z) => {
        const i = quizzes.indexOf(z);
        const upTo = i - 1;
        const downTo = i + 1;
        return (
          <div className="flex items-center gap-0.5">
            <span className="text-muted-foreground w-5 text-sm tabular-nums">
              {z.sequence}
            </span>
            {bySequence && (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={
                    moving || upTo < 0 || !inSameGroup(z, quizzes[upTo])
                  }
                  onClick={() => move(i, -1)}
                  aria-label={`Move ${z.title} up`}
                >
                  <ArrowUp className="size-3.5" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  disabled={
                    moving ||
                    downTo >= quizzes.length ||
                    !inSameGroup(z, quizzes[downTo])
                  }
                  onClick={() => move(i, 1)}
                  aria-label={`Move ${z.title} down`}
                >
                  <ArrowDown className="size-3.5" />
                </Button>
              </>
            )}
          </div>
        );
      },
    },
    {
      key: "quizNo",
      header: "Quiz no.",
      headerClassName: "w-24",
      className: "tabular-nums",
      cell: (z) => (
        <span className="text-muted-foreground text-sm">
          {z.quizNo > 0 ? `Q${z.quizNo}` : "—"}
        </span>
      ),
    },
    {
      key: "title",
      header: "Quiz",
      cell: (z) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{z.title}</p>
          <p className="text-muted-foreground truncate text-xs">
            {z.courseTitle ?? "No course"} · {z.createdByName}
          </p>
        </div>
      ),
    },
    {
      key: "group",
      header: "Group",
      cell: (z) =>
        z.categoryName ? (
          <span className="flex max-w-[12rem] flex-wrap gap-1">
            <Badge
              variant="secondary"
              className="cursor-pointer text-[10px] font-normal"
              onClick={() =>
                setParams({
                  category: z.categoryId ?? undefined,
                  sub: undefined,
                  page: 1,
                })
              }
            >
              {z.categoryName}
            </Badge>
            {z.subCategoryName && (
              <Badge
                variant="secondary"
                className="cursor-pointer text-[10px] font-normal"
                onClick={() =>
                  setParams({
                    category: z.categoryId ?? undefined,
                    sub: z.subCategoryId ?? undefined,
                    page: 1,
                  })
                }
              >
                {z.subCategoryName}
              </Badge>
            )}
          </span>
        ) : (
          <span className="text-muted-foreground text-sm">Ungrouped</span>
        ),
    },
    {
      key: "batches",
      header: "Set for",
      cell: (z) =>
        z.batchNames.length === 0 ? (
          <span className="text-muted-foreground text-sm">Whole course</span>
        ) : (
          <span className="flex max-w-[13rem] flex-wrap gap-1">
            {z.batchNames.slice(0, 2).map((name, i) => (
              <Badge
                key={name}
                variant="secondary"
                className="cursor-pointer text-[10px] font-normal"
                onClick={() => setParams({ batch: z.batchIds[i], page: 1 })}
              >
                {name}
              </Badge>
            ))}
            {z.batchNames.length > 2 && (
              <span className="text-muted-foreground text-xs">
                +{z.batchNames.length - 2}
              </span>
            )}
          </span>
        ),
    },
    {
      key: "questions",
      header: "Questions",
      className: "tabular-nums",
      cell: (z) => (
        <span className="flex items-center gap-1 text-sm">
          <ListChecks className="text-muted-foreground size-3.5" />{" "}
          {z.questions}
        </span>
      ),
    },
    {
      key: "difficulty",
      header: "Level",
      cell: (z) => (
        <span className="text-muted-foreground text-xs">
          {QUIZ_DIFFICULTY_LABEL[z.difficulty] ?? z.difficulty}
        </span>
      ),
    },
    {
      key: "pass",
      header: "Pass %",
      cell: (z) => `${z.passingScore}%`,
      className: "tabular-nums",
    },
    {
      key: "attempts",
      header: "Attempts",
      cell: (z) => z.attempts,
      className: "tabular-nums",
    },
    { key: "status", header: "Status", cell: statusBadge },
  ];

  function renderCard(z: QuizRow) {
    return (
      <div className="rounded-xl border p-4">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={() => router.push(`${basePath}/${z.id}`)}
            className="min-w-0 flex-1 text-left"
          >
            <p className="truncate font-medium">
              {z.sequence > 0 && (
                <span className="text-muted-foreground">{z.sequence}. </span>
              )}
              {z.title}
            {z.quizType && (
              <Badge variant="outline" className="ms-2 shrink-0 text-[10px]">
                {QUIZ_TYPE_LABEL[z.quizType]}
              </Badge>
            )}
            </p>
            {z.quizNo > 0 && (
              <p className="text-muted-foreground text-[11px]">
                Quiz no. Q{z.quizNo}
              </p>
            )}
            <p className="text-muted-foreground truncate text-xs">
              {z.categoryName
                ? `${z.categoryName}${z.subCategoryName ? ` · ${z.subCategoryName}` : ""}`
                : (z.courseTitle ?? "No course")}{" "}
              · {z.createdByName}
            </p>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            {statusBadge(z)}
            {rowActions(z)}
          </div>
        </div>
        <div className="text-muted-foreground mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <span className="flex items-center gap-1">
            <ListChecks className="size-3.5" /> {z.questions} questions
          </span>
          <span>Pass {z.passingScore}%</span>
          <span className="flex items-center gap-1">
            <Users className="size-3.5" /> {z.attempts}
          </span>
          {bySequence && (
            <span className="ml-auto flex items-center gap-1">
              <Button
                variant="outline"
                size="icon-sm"
                disabled={
                  moving ||
                  quizzes.indexOf(z) === 0 ||
                  !inSameGroup(z, quizzes[quizzes.indexOf(z) - 1])
                }
                onClick={() => move(quizzes.indexOf(z), -1)}
                aria-label={`Move ${z.title} up`}
              >
                <ArrowUp className="size-3.5" />
              </Button>
              <Button
                variant="outline"
                size="icon-sm"
                disabled={
                  moving ||
                  quizzes.indexOf(z) === quizzes.length - 1 ||
                  !inSameGroup(z, quizzes[quizzes.indexOf(z) + 1])
                }
                onClick={() => move(quizzes.indexOf(z), 1)}
                aria-label={`Move ${z.title} down`}
              >
                <ArrowDown className="size-3.5" />
              </Button>
            </span>
          )}
        </div>
      </div>
    );
  }

  /** Read a sheet of quizzes in. Matching is by title, so an export can be
   *  edited and sent straight back. */
  async function onImport(file: File, mode: ImportMode) {
    // The mode decides what happens to a quiz of the same name.
    setImporting(true);
    try {
      const text = await file.text();
      const res = await api.post<{
        message: string;
        skipped: { row: number; reason: string }[];
      }>(`/api/quizzes/import?mode=${mode}`, text, {
        "Content-Type": "text/csv",
      });
      toast.success(res.message);
      res.skipped
        .slice(0, 3)
        .forEach((s) => toast.warning(`Row ${s.row}: ${s.reason}`));
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't read that sheet.",
      );
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Quizzes"
        description="Create quizzes, build questions and track attempts."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              nativeButton={false}
              render={
                <Link
                  href={`${basePath.replace("/quizzes", "")}/groups/quiz`}
                />
              }
            >
              <FolderTree className="size-4" /> Groups
            </Button>
            <Button variant="outline" onClick={() => setExporting(true)}>
              <Download className="size-4" /> Export
            </Button>
            <ImportButton
              busy={importing}
              onImport={onImport}
              title="Import quizzes"
              description="Rows are matched by title. Choose what should happen when a quiz of that name is already here."
            />
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="size-4" /> New quiz
            </Button>
          </div>
        }
      />

      <ExportDialog
        open={exporting}
        onOpenChange={setExporting}
        title="Export quizzes"
        description="Pick which papers go in the sheet and which columns it carries. The blank sample sheet comes out with the same columns, ready to fill in and import. Questions have their own import and export inside each quiz."
        endpoint="/api/quizzes/export"
        bundleEndpoint="/api/quizzes/export/bundle"
        bundleLabel="With questions (ZIP)"
        columns={[...QUIZ_EXPORT_COLUMNS]}
        defaultColumns={[...DEFAULT_QUIZ_COLUMNS]}
        scopes={[
          {
            key: "group",
            label: "Folder",
            anyLabel: "Every folder",
            options: groups.map((g) => ({
              value: g.id,
              label: g.path,
            })),
          },
          {
            key: "course",
            label: "Course",
            anyLabel: "Every course",
            options: courses.map((c) => ({
              value: c.id,
              label: c.title,
            })),
          },
          {
            key: "batch",
            label: "Batch",
            anyLabel: "Every batch",
            options: batches.map((b) => ({
              value: b.id,
              label: b.name,
            })),
          },
          {
            key: "ids",
            label: "A single quiz",
            anyLabel: "Everything that matches",
            options: quizzes.map((z) => ({
              value: z.id,
              label: z.title,
            })),
          },
          {
            key: "status",
            label: "Status",
            anyLabel: "Published and draft",
            options: [
              { value: "yes", label: "Published only" },
              { value: "no", label: "Drafts only" },
            ],
          },
          {
            key: "difficulty",
            label: "Difficulty",
            anyLabel: "Any difficulty",
            options: QUIZ_DIFFICULTIES.map((d) => ({
              value: d,
              label: QUIZ_DIFFICULTY_LABEL[d] ?? d,
            })),
          },
        ]}
      />

      {/* Summary */}
      <StatCards cards={statCards} />

      {/* Practice, exam, or neither — the academy asked for tabs as well as a
          filter, so the two drive the same parameter. */}
      <div className="flex flex-wrap gap-2">
        {[
          { value: "", label: "All quizzes" },
          ...QUIZ_TYPES.map((t) => ({ value: t, label: QUIZ_TYPE_LABEL[t] })),
          { value: QUIZ_TYPE_NONE, label: "Not set" },
        ].map((t) => (
          <Button
            key={t.value || "all"}
            size="sm"
            variant={(query.quizType ?? "") === t.value ? "default" : "outline"}
            onClick={() => setParams({ type: t.value || undefined, page: 1 })}
          >
            {t.label}
          </Button>
        ))}
      </div>

      {/* Folder view, the learner's own drill-in — "admin me bhi quiz folder
          wise dikhni chahiye jaise student panel me dikh rhi hai": sub-folders
          first, then the papers in the folder you are in. */}
      {/* Folder view and table view show together — "upar folder niche table". */}
      <div>
        <FolderExplorer
          items={quizzes}
          keyOf={(z) => z.id}
          getPaths={(z) =>
            z.groupPaths.length ? z.groupPaths.map(segmentsOf) : [["Ungrouped"]]
          }
          depth={depth}
          query={query.search}
          noun={{ one: "quiz", many: "quizzes" }}
          emptyLabel={hasFilters ? "No matching quizzes." : "No quizzes yet."}
          onReorder={(ids) => void reorderGroup(ids)}
          renderItem={(z) => (
            <div className="flex items-center gap-2 py-2.5 pr-3 pl-1">
              <div className="shrink-0">{rowActions(z)}</div>
              <span className="text-muted-foreground w-10 shrink-0 text-xs tabular-nums">
                Q{z.quizNo}
              </span>
              <div className="min-w-0 flex-1">
                <Link
                  href={`${basePath}/${z.id}`}
                  className="hover:text-primary block truncate text-sm font-medium"
                >
                  {z.title}
                </Link>
                <p className="text-muted-foreground truncate text-xs">
                  {z.courseTitle ?? "Any course"}
                  {z.batchNames.length ? ` · ${z.batchNames.join(", ")}` : ""}
                </p>
              </div>
              <Badge variant="secondary" className="shrink-0 text-[10px]">
                {z.questions} Qs
              </Badge>
              <Badge
                variant="secondary"
                className={cn(
                  "shrink-0 text-[10px]",
                  z.isPublished &&
                    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
                )}
              >
                {z.isPublished ? "Published" : "Draft"}
              </Badge>
            </div>
          )}
        />
      </div>

      <DataTable
        columns={columns}
        data={quizzes}
        rowKey={(z) => z.id}
        renderCard={renderCard}
        emptyIcon={FileQuestion}
        emptyTitle={hasFilters ? "No matching quizzes" : "No quizzes yet"}
        emptyDescription={
          hasFilters
            ? "Try adjusting your search or filters."
            : "Create your first quiz to get started."
        }
        toolbar={
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setParams({ search: search || undefined, page: 1 });
              }}
              className="w-full sm:w-72"
            >
              <Input
                placeholder="Search quizzes…"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </form>
            <div className="flex flex-wrap gap-2">
              {instructors.length > 0 && (
                <Select
                  value={query.ownerId ?? ALL}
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
                          : (instructors.find((i) => i.id === v)?.name ??
                            "Instructor")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All instructors</SelectItem>
                    {instructors.map((i) => (
                      <SelectItem key={i.id} value={i.id}>
                        {i.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Select
                value={query.status ?? ALL}
                onValueChange={(v) =>
                  setParams({
                    status: !v || v === ALL ? undefined : v,
                    page: 1,
                  })
                }
              >
                <SelectTrigger className="flex-1 sm:w-36">
                  <SelectValue>
                    {(v) =>
                      !v || v === ALL
                        ? "All statuses"
                        : (STATUS_OPTIONS.find((s) => s.value === v)?.label ??
                          "Status")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All statuses</SelectItem>
                  {STATUS_OPTIONS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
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
                <SelectTrigger className="flex-1 sm:w-48">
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
                <SelectTrigger className="flex-1 sm:w-44">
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
              <Select
                value={query.categoryId ?? ALL}
                onValueChange={(v) =>
                  setParams({
                    category: !v || v === ALL ? undefined : v,
                    // A sub-category of another category filters out everything.
                    sub: undefined,
                    page: 1,
                  })
                }
              >
                <SelectTrigger className="flex-1 sm:w-44">
                  <SelectValue>
                    {(v) =>
                      !v || v === ALL
                        ? "All categories"
                        : v === UNGROUPED
                          ? "Ungrouped"
                          : (categories.find((c) => c.id === v)?.name ??
                            "Category")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All categories</SelectItem>
                  <SelectItem value={UNGROUPED}>Ungrouped</SelectItem>
                  {parentCategories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {subCategories.length > 0 && (
                <Select
                  value={query.subCategoryId ?? ALL}
                  onValueChange={(v) =>
                    setParams({ sub: !v || v === ALL ? undefined : v, page: 1 })
                  }
                >
                  <SelectTrigger className="flex-1 sm:w-40">
                    <SelectValue>
                      {(v) =>
                        !v || v === ALL
                          ? "All sub-categories"
                          : (categories.find((c) => c.id === v)?.name ??
                            "Sub-category")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>All sub-categories</SelectItem>
                    {subCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
              <Select
                value={query.difficulty ?? ALL}
                onValueChange={(v) =>
                  setParams({
                    difficulty: !v || v === ALL ? undefined : v,
                    page: 1,
                  })
                }
              >
                <SelectTrigger className="flex-1 sm:w-40">
                  <SelectValue>
                    {(v) =>
                      !v || v === ALL
                        ? "All levels"
                        : (QUIZ_DIFFICULTY_LABEL[String(v)] ?? "Level")
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>All levels</SelectItem>
                  {QUIZ_DIFFICULTIES.map((d) => (
                    <SelectItem key={d} value={d}>
                      {QUIZ_DIFFICULTY_LABEL[d]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={query.sort ?? "sequence"}
                onValueChange={(v) =>
                  setParams({
                    sort: !v || v === "sequence" ? undefined : v,
                    page: 1,
                  })
                }
              >
                <SelectTrigger className="flex-1 sm:w-40">
                  <SelectValue>
                    {(v) =>
                      v === "recent" ? "Recently edited" : "In sequence"
                    }
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sequence">In sequence</SelectItem>
                  <SelectItem value="recent">Recently edited</SelectItem>
                </SelectContent>
              </Select>
              <FolderDepthFilter
                value={depth}
                onChange={setDepth}
                deepest={deepest}
              />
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
              {total} {total === 1 ? "quiz" : "quizzes"}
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

      {/* Duplicate — asks how many copies */}
      <Dialog
        open={multiCopy !== null}
        onOpenChange={(open) => {
          if (!open && !duplicating) setMultiCopy(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <form onSubmit={duplicateMany} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Duplicate quiz</DialogTitle>
              <DialogDescription>
                How many copies of &ldquo;{multiCopy?.title}&rdquo;? Each keeps
                the batches, folder and settings, starts with no questions and
                stays a draft until you publish it.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-1.5">
              <Label htmlFor="copy-count">Number of copies</Label>
              <Input
                id="copy-count"
                type="number"
                min={1}
                max={50}
                step={1}
                required
                autoFocus
                value={copyCount}
                onChange={(e) => setCopyCount(e.target.value)}
              />
              <p className="text-muted-foreground text-xs">Up to 50 at a time.</p>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={duplicating !== null}
                onClick={() => setMultiCopy(null)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={duplicating !== null}>
                {duplicating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Copy className="size-4" />
                )}
                Make {Number(copyCount) > 0 ? Math.floor(Number(copyCount)) : ""}{" "}
                {Number(copyCount) === 1 ? "copy" : "copies"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>New quiz</DialogTitle>
            <DialogDescription>
              Give it a title — add questions and settings next.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onCreate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-quiz-title">Quiz title</Label>
              <Input
                id="new-quiz-title"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g. Python Fundamentals Quiz"
              />
            </div>
            {/* "similarly yahan pr bhi cat and sub cat ke according course
                dikha chahiye" — the same narrowing the editor has. */}
            <CourseCategoryPicker
              courses={courses}
              value={newCourse}
              onChange={setNewCourse}
              category={newCourseCategory}
              subCategory={newCourseSubCategory}
              onCategoryChange={setNewCourseCategory}
              onSubCategoryChange={setNewCourseSubCategory}
              label="Course (optional)"
              noneLabel="Choose a course"
            />
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Quiz group</Label>
                <Select
                  value={newCategory || "none"}
                  onValueChange={(v) => {
                    setNewCategory(v === "none" ? "" : (v ?? ""));
                    setNewSubCategory("");
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(v) =>
                        !v || v === "none"
                          ? "Ungrouped"
                          : (parentCategories.find((c) => c.id === v)?.name ??
                            "Ungrouped")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Ungrouped</SelectItem>
                    {parentCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Sub-group</Label>
                <Select
                  value={newSubCategory || "none"}
                  onValueChange={(v) =>
                    setNewSubCategory(v === "none" ? "" : (v ?? ""))
                  }
                  disabled={formSubCategories.length === 0}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(v) =>
                        !v || v === "none"
                          ? formSubCategories.length === 0
                            ? "None available"
                            : "None"
                          : (formSubCategories.find((c) => c.id === v)?.name ??
                            "None")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {formSubCategories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-muted-foreground text-xs">
              These are the folders from <strong>Quiz groups</strong>. The quiz
              is numbered automatically inside the one you pick, and the arrows
              in the list reorder it.
            </p>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={creating || newTitle.trim().length < 3}
              >
                {creating && <Loader2 className="size-4 animate-spin" />}
                Create &amp; edit
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={!!deleting}
        onOpenChange={(o) => !o && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{deleting?.title}”?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the quiz, its questions and all attempts.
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
