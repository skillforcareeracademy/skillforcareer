"use client";

import { useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyX,
  Loader2,
  Plus,
  Pencil,
  Trash2,
  Send,
  Undo2,
  Check,
  ListChecks,
  Upload,
  Download,
  Sparkles,
  ArrowUp,
  ArrowDown,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { GroupField } from "@/components/admin/groups/group-field";
import { api, ApiError } from "@/lib/api-client";
import { parseQuestionBank } from "@/lib/question-csv";
import {
  GRADING_MODES,
  GRADING_MODE_LABEL,
  QUESTION_TYPE_LABEL,
  QUIZ_DIFFICULTIES,
  QUIZ_DIFFICULTY_LABEL,
} from "@/lib/validations/quiz";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  CourseCategoryPicker,
  type CourseOption,
} from "@/components/shared/course-category-picker";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
import { QuestionDialog, type EditableQuestion } from "@/components/admin/quizzes/question-dialog";

/** How closely two questions must agree to count as the same one. */
type DupMatch = "exact" | "text";

/** What the duplicate scan reports back. */
interface DuplicateScan {
  match: DupMatch;
  /** One entry per set of copies, the kept one included in `copies`. */
  groups: { text: string; copies: number; hasResponses: boolean }[];
  /** How many questions would actually be removed. */
  duplicates: number;
  /** How many of those sets a learner has already answered. */
  answered: number;
}
import { QuizGenerateDialog } from "@/components/admin/quizzes/quiz-generate-dialog";
import { SampleSheetMenu } from "@/components/shared/sample-sheet-menu";
import { startDownload } from "@/lib/download";
import { RelatedContent } from "@/components/shared/related-content";
import { QUIZ_TYPES, QUIZ_TYPE_LABEL } from "@/lib/validations/quiz";

/** The Select needs a value for "nothing chosen"; the form stores "". */
const NONE_TYPE = "__none";
import { QuizSourcesCard, type QuizSourceRow } from "@/components/admin/quizzes/quiz-sources-card";
import { AudiencePicker } from "@/components/shared/audience-picker";
import { cn } from "@/lib/utils";

interface Quiz {
  id: string;
  title: string;
  description: string | null;
  courseId: string | null;
  timeLimitMinutes: number | null;
  perQuestionSeconds: number | null;
  passingScore: number;
  gradingMode: string;
  maxAttempts: number;
  shuffleQuestions: boolean;
  allowPause: boolean;
  quizType: string | null;
  showAnswers: boolean;
  showAnswerPerQuestion: boolean;
  isPublic: boolean;
  categoryId: string | null;
  subCategoryId: string | null;
  sequence: number;
  /** Permanent, never renumbered — the academy's handle on this paper. */
  quizNo: number;
  difficulty: string;
  isPublished: boolean;
  releaseAt: string;
  batchIds: string[];
  studentIds: string[];
  sources: QuizSourceRow[];
  questions: EditableQuestion[];
  totalPoints: number;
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
interface StudentOpt {
  id: string;
  name: string;
  email: string;
}

export function QuizEditor({
  quiz,
  courses,
  batches,
  categories = [],
  students = [],
  basePath = "/admin/quizzes",
  canExport = true,
  attemptDefault = 0,
  neighbors,
}: {
  quiz: Quiz;
  courses: CourseOption[];
  batches: BatchOpt[];
  /** Quiz groups: parents, and sub-categories carrying their `parentId`. */
  categories?: CategoryOpt[];
  /** Individuals who can be set the quiz on top of the chosen cohorts. */
  students?: StudentOpt[];
  basePath?: string;
  /** Instructors may import a question bank but not download the answer key. */
  canExport?: boolean;
  /** Settings → Learning's attempt cap, used when this quiz names none. */
  attemptDefault?: number;
  /** The quiz before/after this one in its group, for the Prev/Next buttons. */
  neighbors?: { prevId: string | null; nextId: string | null };
}) {
  const router = useRouter();
  const [form, setForm] = useState({
    title: quiz.title,
    description: quiz.description ?? "",
    courseId: quiz.courseId ?? "",
    timeLimitMinutes: quiz.timeLimitMinutes != null ? String(quiz.timeLimitMinutes) : "",
    perQuestionSeconds: quiz.perQuestionSeconds != null ? String(quiz.perQuestionSeconds) : "",
    passingScore: String(quiz.passingScore),
    gradingMode: quiz.gradingMode,
    maxAttempts: String(quiz.maxAttempts),
    shuffleQuestions: quiz.shuffleQuestions,
    allowPause: quiz.allowPause,
    quizType: quiz.quizType ?? "",
    showAnswers: quiz.showAnswers,
    showAnswerPerQuestion: quiz.showAnswerPerQuestion,
    isPublic: quiz.isPublic,
    difficulty: quiz.difficulty,
    categoryId: quiz.categoryId ?? "",
    subCategoryId: quiz.subCategoryId ?? "",
    releaseAt: quiz.releaseAt,
    batchIds: quiz.batchIds,
    studentIds: quiz.studentIds,
  });
  // How the course list above is narrowed. A view only — nothing is saved,
  // and it starts on whatever the quiz's own course is filed under.
  /**
   * "Add Remove duplicate questions option here."
   *
   * Two steps, not one: the scan reports what it found and the dialog lists
   * it, and only then is anything deleted. On a 200-question paper a
   * one-click "remove duplicates" is a button nobody could safely press.
   */
  async function scanDuplicates(match: DupMatch) {
    setDupMatch(match);
    setDupScanning(true);
    setDupOpen(true);
    setDupFound(null);
    try {
      setDupFound(
        await api.get<DuplicateScan>(
          `/api/quizzes/${quiz.id}/questions/duplicates?match=${match}`,
        ),
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't check for duplicates.",
      );
      setDupOpen(false);
    } finally {
      setDupScanning(false);
    }
  }

  async function removeDuplicates() {
    setDupRemoving(true);
    try {
      const res = await api.del<{ message: string; removed: number }>(
        `/api/quizzes/${quiz.id}/questions/duplicates?match=${dupMatch}`,
      );
      toast.success(res.message);
      setDupOpen(false);
      setDupFound(null);
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't remove the duplicates.",
      );
    } finally {
      setDupRemoving(false);
    }
  }

  /** Throw the ticked questions away in one request. */
  async function deletePicked() {
    setBulkDeleting(true);
    try {
      const res = await api.del<{ message: string }>(
        `/api/quizzes/${quiz.id}/questions`,
        { ids: [...picked] },
      );
      toast.success(res.message);
      setPicked(new Set());
      setPicking(false);
      router.refresh();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't delete those.",
      );
    } finally {
      setBulkDeleting(false);
      setConfirmBulk(false);
    }
  }

  const chosenCourse = courses.find((c) => c.id === quiz.courseId);
  const [courseCategory, setCourseCategory] = useState(
    chosenCourse?.categoryId ?? "",
  );
  const [courseSubCategory, setCourseSubCategory] = useState(
    chosenCourse?.subCategoryId ?? "",
  );
  /** Bulk selection of questions. Opt-in, so the ticks stay out of the way. */
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [confirmBulk, setConfirmBulk] = useState(false);
  /** The duplicate scan: what it looked for, what it found, where it is up to. */
  const [dupOpen, setDupOpen] = useState(false);
  const [dupMatch, setDupMatch] = useState<DupMatch>("exact");
  const [dupScanning, setDupScanning] = useState(false);
  const [dupRemoving, setDupRemoving] = useState(false);
  const [dupFound, setDupFound] = useState<DuplicateScan | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [dialogNonce, setDialogNonce] = useState(0);
  const [dialog, setDialog] = useState<{ open: boolean; editing: EditableQuestion | null }>({
    open: false,
    editing: null,
  });
  const [deletingQuestion, setDeletingQuestion] = useState<EditableQuestion | null>(null);
  const [importing, setImporting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [moving, setMoving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((prev) => {
      const next = { ...prev, [key]: value };
      // Switching course invalidates cohorts picked from the previous one.
      if (key === "courseId") {
        next.batchIds = prev.batchIds.filter(
          (id) => batches.find((b) => b.id === id)?.courseId === value,
        );
      }
      // A sub-category only belongs under its own category.
      if (key === "categoryId") {
        next.subCategoryId = categories.find((c) => c.id === prev.subCategoryId)?.parentId === value
          ? prev.subCategoryId
          : "";
      }
      return next;
    });
  }

  /**
   * Cohorts of the course this quiz belongs to.
   *
   * A batch already ticked stays in the list even after the course is changed
   * beneath it: it is still in `batchIds` and still being saved, and hiding it
   * would leave the paper set for a cohort nobody can see or untick.
   */
  const formBatches = form.courseId
    ? batches.filter(
        (b) => b.courseId === form.courseId || form.batchIds.includes(b.id),
      )
    : batches;


  /** Move one question up or down — the paper's own order, saved as it changes. */
  async function moveQuestion(index: number, delta: number) {
    const ids = quiz.questions.map((q) => q.id);
    const to = index + delta;
    if (to < 0 || to >= ids.length || moving) return;
    [ids[index], ids[to]] = [ids[to], ids[index]];
    setMoving(true);
    try {
      await api.patch(`/api/quizzes/${quiz.id}/questions`, { ids });
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Couldn't reorder.");
    } finally {
      setMoving(false);
    }
  }

  /**
   * Read a question bank back in, appending to what's here.
   *
   * The sheet is parsed in the browser so a bad row can be named before
   * anything is sent; the API still validates every question it is given.
   * Accepts the CSV the export now produces, and the JSON older exports did.
   */
  async function onImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImporting(true);
    try {
      const { questions, errors } = parseQuestionBank(await file.text());
      if (questions.length === 0) {
        toast.error(errors[0]?.message ?? "That file has no questions in it.");
        return;
      }
      const res = await api.post<{ message: string }>(
        `/api/quizzes/${quiz.id}/questions/import`,
        { questions, replace: false },
      );
      // Rows the sheet got wrong are worth saying out loud — silently importing
      // 48 of 50 questions is how a paper goes out with two missing.
      toast.success(
        errors.length > 0
          ? `${res.message} ${errors.length} row${errors.length === 1 ? "" : "s"} skipped — row ${errors[0].row}: ${errors[0].message}`
          : res.message,
      );
      router.refresh();
    } catch (err) {
      const d =
        err instanceof ApiError ? (err.details as { issues?: { message: string }[] }) : undefined;
      toast.error(
        d?.issues?.[0]?.message ??
          (err instanceof ApiError ? err.message : "That file isn't a question export."),
      );
    } finally {
      setImporting(false);
    }
  }

  async function saveSettings() {
    setSavingSettings(true);
    try {
      await api.patch(`/api/quizzes/${quiz.id}`, {
        title: form.title,
        description: form.description || undefined,
        courseId: form.courseId || undefined,
        timeLimitMinutes: form.timeLimitMinutes ? Number(form.timeLimitMinutes) : undefined,
        perQuestionSeconds: form.perQuestionSeconds ? Number(form.perQuestionSeconds) : undefined,
        passingScore: Number(form.passingScore) || 0,
        gradingMode: form.gradingMode,
        maxAttempts: Number(form.maxAttempts) || 0,
        shuffleQuestions: form.shuffleQuestions,
        allowPause: form.allowPause,
        quizType: form.quizType,
        showAnswers: form.showAnswers,
        showAnswerPerQuestion: form.showAnswerPerQuestion,
        difficulty: form.difficulty,
        categoryId: form.categoryId || undefined,
        subCategoryId: form.subCategoryId || undefined,
        releaseAt: form.releaseAt || undefined,
        batchIds: form.batchIds,
        studentIds: form.studentIds,
      });
      toast.success("Settings saved.");
      // The commonest "quiz assign ki par student ko nahi dikh rahi" is a paper
      // that is set for a cohort but never published, or one whose "Opens on" is
      // still in the future. Say so right here, where the batches were just set.
      const future =
        form.releaseAt && new Date(form.releaseAt).getTime() > Date.now();
      if (!quiz.isPublished) {
        toast.message("Still a draft — students can't see it yet", {
          description:
            "Click Publish (top right) so the batches you picked get this quiz.",
        });
      } else if (future) {
        toast.message("Published, but scheduled for later", {
          description: `Students see it from ${new Date(form.releaseAt).toLocaleString("en-IN")}. Use Clear on “Opens on” to show it now.`,
        });
      }
      router.refresh();
    } catch (err) {
      if (err instanceof ApiError) {
        const d = err.details as { issues?: { message: string }[] } | undefined;
        toast.error(d?.issues?.[0]?.message ?? err.message);
      } else toast.error("Save failed.");
    } finally {
      setSavingSettings(false);
    }
  }

  /**
   * Copy this paper and open the copy — the same action the list offers, put
   * here too because the office is already inside the quiz when they decide to
   * reuse it ("duplicate quiz ka option yaha bhi de do … duplicate hote hi khul
   * jaaye new wali"). The copy keeps the batches, folder and settings and comes
   * up with an empty question bank, ready to fill in.
   */
  async function duplicate() {
    setDuplicating(true);
    try {
      const res = await api.post<{ id: string; message: string }>(
        `/api/quizzes/${quiz.id}/duplicate`,
        {},
      );
      toast.success(res.message);
      router.push(`${basePath}/${res.id}`);
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't copy that quiz.",
      );
      setDuplicating(false);
    }
  }

  async function togglePublish() {
    setPublishing(true);
    try {
      await api.post(`/api/quizzes/${quiz.id}/publish`, { publish: !quiz.isPublished });
      toast.success(quiz.isPublished ? "Unpublished." : "Published.");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Action failed.");
    } finally {
      setPublishing(false);
    }
  }

  function openAdd() {
    setDialog({ open: true, editing: null });
    setDialogNonce((n) => n + 1);
  }
  function openEdit(q: EditableQuestion) {
    setDialog({ open: true, editing: q });
    setDialogNonce((n) => n + 1);
  }

  async function confirmDeleteQuestion() {
    if (!deletingQuestion) return;
    try {
      await api.del(`/api/questions/${deletingQuestion.id}`);
      toast.success("Question deleted.");
      setDeletingQuestion(null);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Delete failed.");
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link
            href={basePath}
            className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 text-sm"
          >
            <ArrowLeft className="size-4" /> Back to quizzes
          </Link>
          {/* Walk the folder of papers without going back to the list —
              "open next and previous quiz ka button bna do". */}
          {neighbors && (neighbors.prevId || neighbors.nextId) && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={!neighbors.prevId}
                onClick={() =>
                  neighbors.prevId &&
                  router.push(`${basePath}/${neighbors.prevId}`)
                }
              >
                <ChevronLeft className="size-4" /> Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={!neighbors.nextId}
                onClick={() =>
                  neighbors.nextId &&
                  router.push(`${basePath}/${neighbors.nextId}`)
                }
              >
                Next <ChevronRight className="size-4" />
              </Button>
            </div>
          )}
        </div>
        <PageHeader
          title={quiz.sequence > 0 ? `${quiz.sequence}. ${quiz.title}` : quiz.title}
          description={`${quiz.quizNo > 0 ? `Quiz no. Q${quiz.quizNo} · ` : ""}${quiz.isPublished ? "Published" : "Draft"}`}
          actions={
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="outline"
                onClick={duplicate}
                disabled={duplicating}
              >
                {duplicating ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Copy className="size-4" />
                )}
                Duplicate
              </Button>
              <Button
                variant={quiz.isPublished ? "outline" : "default"}
                onClick={togglePublish}
                disabled={publishing}
              >
                {publishing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : quiz.isPublished ? (
                  <Undo2 className="size-4" />
                ) : (
                  <Send className="size-4" />
                )}
                {quiz.isPublished ? "Unpublish" : "Publish"}
              </Button>
            </div>
          }
        />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Settings */}
        <Card className="lg:col-span-1">
          <CardHeader>
            <CardTitle>Settings</CardTitle>
            <CardDescription>How this quiz behaves.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Which folders it is filed in — as many as suit, saved as ticked. */}
            <GroupField kind="QUIZ" itemId={quiz.id} />
            <div className="space-y-1.5">
              <Label htmlFor="q-title">Title</Label>
              <Input id="q-title" value={form.title} onChange={(e) => set("title", e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="q-desc">Description</Label>
              <Textarea
                id="q-desc"
                rows={2}
                value={form.description}
                onChange={(e) => set("description", e.target.value)}
                placeholder="Optional"
              />
            </div>
            {/* Narrowed by the subject the course is filed under, because a
                flat list of the whole catalogue is no help here. */}
            <CourseCategoryPicker
              courses={courses}
              value={form.courseId}
              onChange={(id) => set("courseId", id)}
              category={courseCategory}
              subCategory={courseSubCategory}
              onCategoryChange={setCourseCategory}
              onSubCategoryChange={setCourseSubCategory}
              noneLabel="None"
            />
            {/* Who sits this quiz. Nothing chosen = everyone on the course,
                which is how quizzes behaved before cohorts could be named. */}
            <AudiencePicker
              label="Batches"
              emptyMeans="No batch chosen — everyone on the course sits it."
              searchPlaceholder="Search batches…"
              options={formBatches.map((b) => ({
                id: b.id,
                label: b.name,
                hint: b.courseTitle,
              }))}
              selected={form.batchIds}
              onChange={(ids) => set("batchIds", ids)}
              maxHeight="11rem"
            />

            {students.length > 0 && (
              <AudiencePicker
                label="Additional students"
                emptyMeans="Nobody named individually."
                searchPlaceholder="Search learners…"
                options={students.map((st) => ({ id: st.id, label: st.name, hint: st.email }))}
                selected={form.studentIds}
                onChange={(ids) => set("studentIds", ids)}
                maxHeight="11rem"
              />
            )}

            {/* Release date — a published quiz stays out of sight until this
                moment, so a paper can be prepared well before the class sits it. */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="q-rel">Opens on</Label>
                {form.releaseAt && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-muted-foreground h-7"
                    onClick={() => set("releaseAt", "")}
                  >
                    <X className="size-3.5" /> Clear
                  </Button>
                )}
              </div>
              <Input
                id="q-rel"
                type="datetime-local"
                value={form.releaseAt}
                onChange={(e) => set("releaseAt", e.target.value)}
              />
              <p className="text-muted-foreground text-xs">
                Leave blank to open as soon as it&apos;s published. A date in the
                future keeps it hidden from students until then.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="q-pass">Pass %</Label>
                <Input
                  id="q-pass"
                  type="number"
                  min={0}
                  max={100}
                  value={form.passingScore}
                  onChange={(e) => set("passingScore", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="q-time">Whole quiz (min)</Label>
                <Input
                  id="q-time"
                  type="number"
                  min={1}
                  value={form.timeLimitMinutes}
                  onChange={(e) => set("timeLimitMinutes", e.target.value)}
                  placeholder="none"
                />
              </div>
            </div>
            {/* Two clocks, either or both — the academy's own wording: "per
                question ka time bhi hona chahiye aur puri quiz ka total time
                bhi ... admin ki choice hai". A per-question limit paces the
                paper one question at a time. */}
            <div className="space-y-1.5">
              <Label htmlFor="q-perq">Each question (sec)</Label>
              <Input
                id="q-perq"
                type="number"
                min={5}
                max={600}
                value={form.perQuestionSeconds}
                onChange={(e) => set("perQuestionSeconds", e.target.value)}
                placeholder="none"
              />
              <p className="text-muted-foreground text-xs">
                {form.perQuestionSeconds
                  ? "Learners get one question at a time, and it locks when its seconds run out."
                  : "Leave blank for no per-question limit. Set both clocks if you want each."}
              </p>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="q-att">Attempts per user</Label>
                <Input
                  id="q-att"
                  type="number"
                  min={0}
                  value={form.maxAttempts}
                  onChange={(e) => set("maxAttempts", e.target.value)}
                  placeholder="0 = unlimited"
                />
              </div>
              <div className="space-y-1.5">
                <Label>Difficulty</Label>
                <Select value={form.difficulty} onValueChange={(v) => v && set("difficulty", v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v) => QUIZ_DIFFICULTY_LABEL[String(v)]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {QUIZ_DIFFICULTIES.map((d) => (
                      <SelectItem key={d} value={d}>
                        {QUIZ_DIFFICULTY_LABEL[d]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Quiz type</Label>
                <Select
                  value={form.quizType || NONE_TYPE}
                  onValueChange={(v) => set("quizType", v === NONE_TYPE ? "" : (v ?? ""))}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue>
                      {(v) =>
                        !v || v === NONE_TYPE
                          ? "Not set"
                          : (QUIZ_TYPE_LABEL[String(v)] ?? "Not set")
                      }
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {/* Optional: a paper with no type is listed under
                        "Not set" rather than being forced into one. */}
                    <SelectItem value={NONE_TYPE}>Not set</SelectItem>
                    {QUIZ_TYPES.map((t) => (
                      <SelectItem key={t} value={t}>
                        {QUIZ_TYPE_LABEL[t]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Grading</Label>
                <Select value={form.gradingMode} onValueChange={(v) => v && set("gradingMode", v)}>
                  <SelectTrigger className="w-full">
                    <SelectValue>{(v) => GRADING_MODE_LABEL[String(v)]}</SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    {GRADING_MODES.map((g) => (
                      <SelectItem key={g} value={g}>
                        {GRADING_MODE_LABEL[g]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <p className="text-muted-foreground -mt-2 text-xs">
              How many times one learner may sit this quiz.{" "}
              {form.maxAttempts === "0"
                ? attemptDefault > 0
                  ? `0 uses the platform default of ${attemptDefault}.`
                  : "0 means unlimited."
                : ""}
            </p>
            <label className="flex items-center justify-between gap-4 text-sm">
              <span>Shuffle questions</span>
              <Switch
                checked={form.shuffleQuestions}
                onCheckedChange={(v) => set("shuffleQuestions", v)}
              />
            </label>
            {/* "Admin and instructor should have access to allow students or
                not to pause the quiz." Off by default: a timed assessment that
                can be stopped and resumed is not timed. */}
            <label className="flex items-start justify-between gap-4 text-sm">
              <span>
                Let learners pause and come back
                <span className="text-muted-foreground block text-xs">
                  Their answers and the time spent are kept; resuming does not
                  use up another attempt.
                </span>
              </span>
              <Switch
                checked={form.allowPause}
                onCheckedChange={(v) => set("allowPause", v)}
                className="mt-0.5"
              />
            </label>
            {/* The two ways a paper can give itself away, asked as the academy
                asks them: as each question is answered, and all at once at the
                end. They are independent — practice sets want both, a real
                assessment usually wants neither. */}
            <label className="flex items-center justify-between gap-4 text-sm">
              <span>Show answer after every question attempted?</span>
              <Switch
                checked={form.showAnswerPerQuestion}
                onCheckedChange={(v) => set("showAnswerPerQuestion", v)}
              />
            </label>
            <label className="flex items-center justify-between gap-4 text-sm">
              <span>Show all answers at once after the whole quiz?</span>
              <Switch checked={form.showAnswers} onCheckedChange={(v) => set("showAnswers", v)} />
            </label>
            {/* "Mai chahta hu ek quiz free bahar koi bhi attempt kr ske.
                Bina login ke." Off by default, and it does nothing until the
                paper is published as well. */}
            <label className="flex items-start justify-between gap-4 text-sm">
              <span>
                Offer this on the website as a free taster?
                <span className="text-muted-foreground block text-xs">
                  Anyone can take it without an account, once the quiz is
                  published. One free for a stranger, three once they
                  register.
                </span>
              </span>
              <Switch
                checked={form.isPublic}
                onCheckedChange={(v) => set("isPublic", v)}
                className="mt-0.5"
              />
            </label>
            <Button onClick={saveSettings} disabled={savingSettings} className="w-full">
              {savingSettings && <Loader2 className="size-4 animate-spin" />}
              Save settings
            </Button>
          </CardContent>
        </Card>

        {/* Question builder */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
            <div>
              <CardTitle>Questions</CardTitle>
              <CardDescription>
                {quiz.questions.length} question{quiz.questions.length === 1 ? "" : "s"} ·{" "}
                {quiz.totalPoints} points
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* The blank sheet first: an admin who has never imported a paper
                  needs to see the columns before the Import button means
                  anything. */}
              <SampleSheetMenu
                endpoint={`/api/quizzes/${quiz.id}/questions/template`}
              />
              <Button
                variant="outline"
                onClick={() => fileRef.current?.click()}
                disabled={importing}
              >
                {importing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Upload className="size-4" />
                )}
                Import
              </Button>
              {canExport && (
                <Button
                  variant="outline"
                  onClick={() =>
                    startDownload(`/api/quizzes/${quiz.id}/questions/export`)
                  }
                >
                  <Download className="size-4" /> Export
                </Button>
              )}
              <Button variant="outline" onClick={() => setGenerating(true)}>
                <Sparkles className="size-4" /> Generate questions
              </Button>
              <Button
                variant="outline"
                onClick={() => scanDuplicates("exact")}
                disabled={quiz.questions.length < 2 || dupScanning}
              >
                {dupScanning ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <CopyX className="size-4" />
                )}
                Remove duplicates
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setPicking((on) => !on);
                  setPicked(new Set());
                }}
                disabled={quiz.questions.length === 0}
              >
                <CheckSquare className="size-4" /> {picking ? "Done" : "Select"}
              </Button>
              <Button onClick={openAdd}>
                <Plus className="size-4" /> Add question
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept=".csv,text/csv,application/json,.json"
                className="hidden"
                onChange={onImport}
              />
            </div>
          </CardHeader>
          <CardContent>
            {/* Clearing a paper one question at a time was the complaint —
                "there should be an option to delete questions from quiz in
                bulk". Selection is opt-in so the tick boxes are not in the
                way of the ordinary job of writing questions. */}
            {picking && (
              <div className="bg-muted/50 mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2">
                <span className="text-sm">
                  {picked.size} of {quiz.questions.length} selected
                </span>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setPicked(
                        picked.size === quiz.questions.length
                          ? new Set()
                          : new Set(quiz.questions.map((q) => q.id)),
                      )
                    }
                  >
                    {picked.size === quiz.questions.length
                      ? "Clear selection"
                      : "Select all"}
                  </Button>
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={picked.size === 0 || bulkDeleting}
                    onClick={() => setConfirmBulk(true)}
                  >
                    {bulkDeleting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Trash2 className="size-4" />
                    )}
                    Delete {picked.size > 0 ? picked.size : ""}
                  </Button>
                </div>
              </div>
            )}

            {quiz.questions.length === 0 ? (
              <div className="rounded-xl border border-dashed py-12 text-center">
                <ListChecks className="text-muted-foreground mx-auto mb-2 size-7" />
                <p className="text-sm font-medium">No questions yet</p>
                <p className="text-muted-foreground mx-auto mt-1 max-w-xs text-xs">
                  Add questions to build your quiz. You need at least one to publish.
                </p>
              </div>
            ) : (
              <ol className="space-y-3">
                {quiz.questions.map((q, i) => (
                  <li key={q.id} className="rounded-xl border p-4">
                    <div className="flex items-start justify-between gap-3">
                      {picking && (
                        <Checkbox
                          className="mt-1"
                          checked={picked.has(q.id)}
                          onCheckedChange={() =>
                            setPicked((prev) => {
                              const next = new Set(prev);
                              if (next.has(q.id)) next.delete(q.id);
                              else next.add(q.id);
                              return next;
                            })
                          }
                          aria-label={`Select question ${i + 1}`}
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex flex-wrap items-center gap-2">
                          <span className="text-muted-foreground text-xs font-medium">Q{i + 1}</span>
                          <Badge variant="secondary" className="text-[10px]">
                            {QUESTION_TYPE_LABEL[q.type] ?? q.type}
                          </Badge>
                          <span className="text-muted-foreground text-xs">
                            {q.points} pt{q.points === 1 ? "" : "s"}
                          </span>
                        </div>
                        <p className="text-sm font-medium">{q.text}</p>
                      </div>
                      <div className="flex shrink-0 gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={i === 0 || moving}
                          onClick={() => moveQuestion(i, -1)}
                          aria-label={`Move question ${i + 1} up`}
                        >
                          <ArrowUp className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={i === quiz.questions.length - 1 || moving}
                          onClick={() => moveQuestion(i, 1)}
                          aria-label={`Move question ${i + 1} down`}
                        >
                          <ArrowDown className="size-4" />
                        </Button>
                        <Button variant="ghost" size="icon-sm" onClick={() => openEdit(q)} aria-label="Edit">
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-muted-foreground"
                          onClick={() => setDeletingQuestion(q)}
                          aria-label="Delete"
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>

                    {q.options.length > 0 && (
                      <ul className="mt-3 space-y-1.5">
                        {q.options.map((o) => (
                          <li
                            key={o.id}
                            className={cn(
                              "flex items-center gap-2 text-sm",
                              o.isCorrect ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground",
                            )}
                          >
                            <span
                              className={cn(
                                "grid size-4 shrink-0 place-items-center rounded-full border",
                                o.isCorrect ? "border-emerald-500 bg-emerald-500 text-white" : "border-input",
                              )}
                            >
                              {o.isCorrect && <Check className="size-3" />}
                            </span>
                            {o.text}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <QuizSourcesCard
        quizId={quiz.id}
        sources={quiz.sources}
        onGenerate={() => setGenerating(true)}
      />

      {/* The reading this paper tests and the work that follows it. */}
      <RelatedContent kind="QUIZ" id={quiz.id} canEdit />

      {generating && (
        <QuizGenerateDialog
          open={generating}
          onOpenChange={setGenerating}
          quizId={quiz.id}
        />
      )}

      {dialog.open && (
        <QuestionDialog
          key={`${dialog.editing?.id ?? "new"}-${dialogNonce}`}
          open={dialog.open}
          onOpenChange={(o) => setDialog((prev) => ({ ...prev, open: o }))}
          quizId={quiz.id}
          question={dialog.editing}
          onSaved={() => router.refresh()}
        />
      )}

      <AlertDialog open={confirmBulk} onOpenChange={setConfirmBulk}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {picked.size} question{picked.size === 1 ? "" : "s"}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              They go for good, along with any answers learners have already
              given to them. This can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => void deletePicked()}
              disabled={bulkDeleting}
            >
              {bulkDeleting && <Loader2 className="size-4 animate-spin" />}
              Delete them
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* The duplicate scan: what it found, before anything is removed. */}
      <AlertDialog
        open={dupOpen}
        onOpenChange={(o) => {
          if (!dupRemoving) setDupOpen(o);
        }}
      >
        <AlertDialogContent className="max-w-xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {dupScanning
                ? "Checking for duplicates…"
                : !dupFound || dupFound.duplicates === 0
                  ? "No duplicates found"
                  : `Remove ${dupFound.duplicates} duplicate question${
                      dupFound.duplicates === 1 ? "" : "s"
                    }?`}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {dupScanning ? (
                <>Reading all {quiz.questions.length} questions on this paper.</>
              ) : !dupFound || dupFound.duplicates === 0 ? (
                dupMatch === "exact" ? (
                  <>
                    No two questions on this paper have both the same wording and
                    the same options. If copies were reworded slightly, try
                    matching on the question text alone.
                  </>
                ) : (
                  <>No two questions on this paper share the same wording.</>
                )
              ) : (
                <>
                  Found {dupFound.groups.length} question
                  {dupFound.groups.length === 1 ? "" : "s"} that appear
                  {dupFound.groups.length === 1 ? "s" : ""} more than once. The
                  first copy of each stays where it is on the paper; the later
                  ones go.
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>

          {!dupScanning && dupFound && dupFound.duplicates > 0 && (
            <div className="space-y-3">
              <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                {dupFound.groups.map((g, i) => (
                  <li
                    key={i}
                    className="bg-muted/50 flex items-start gap-2 rounded-lg px-3 py-2 text-sm"
                  >
                    <Badge variant="secondary" className="mt-0.5 shrink-0">
                      ×{g.copies}
                    </Badge>
                    <span className="min-w-0 flex-1 line-clamp-2">
                      {g.text.replace(/<[^>]*>/g, " ").trim()}
                    </span>
                    {g.hasResponses && (
                      <Badge variant="outline" className="mt-0.5 shrink-0">
                        answered
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
              {dupFound.answered > 0 && (
                <p className="text-destructive text-xs">
                  {dupFound.answered} of these ha
                  {dupFound.answered === 1 ? "s" : "ve"} already been answered by
                  a learner. Removing a copy throws those answers away with it.
                </p>
              )}
            </div>
          )}

          {/* The looser pass is offered rather than assumed: it groups
              questions that merely share wording, which on a coding paper can
              be two genuinely different questions with the same stem. */}
          {!dupScanning && (
            <div className="text-muted-foreground text-xs">
              Matching on{" "}
              {dupMatch === "exact" ? "question and options" : "question text only"}.{" "}
              <button
                type="button"
                className="text-foreground underline underline-offset-2"
                onClick={() =>
                  void scanDuplicates(dupMatch === "exact" ? "text" : "exact")
                }
                disabled={dupRemoving}
              >
                {dupMatch === "exact"
                  ? "Match on the question text alone"
                  : "Match on question and options"}
              </button>
            </div>
          )}

          <AlertDialogFooter>
            <AlertDialogCancel disabled={dupRemoving}>
              {dupFound && dupFound.duplicates > 0 ? "Cancel" : "Close"}
            </AlertDialogCancel>
            {dupFound && dupFound.duplicates > 0 && (
              <AlertDialogAction
                onClick={(e) => {
                  e.preventDefault();
                  void removeDuplicates();
                }}
                disabled={dupRemoving}
              >
                {dupRemoving && <Loader2 className="size-4 animate-spin" />}
                Remove {dupFound.duplicates}
              </AlertDialogAction>
            )}
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deletingQuestion} onOpenChange={(o) => !o && setDeletingQuestion(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this question?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the question and its options. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmDeleteQuestion}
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
