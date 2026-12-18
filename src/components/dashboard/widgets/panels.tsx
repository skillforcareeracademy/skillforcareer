import Link from "next/link";
import { format, formatDistanceToNow } from "date-fns";
import {
  ArrowRight,
  Award,
  CalendarClock,
  ClipboardCheck,
  Flag,
  Gauge,
  Hourglass,
  Layers,
  Repeat,
  MapPin,
  MessageSquare,
  Trophy,
  Users,
  Video,
  Wallet,
  Zap,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import type {
  AttemptCount,
  AverageScorer,
  DefaultedPayment,
  MockResult,
  NewDiscussion,
  QuizAchiever,
  RecentBatch,
  RecentCertificate,
  ReportedByCourse,
  TimeSpent,
  TodayClass,
} from "@/server/services/dashboard-widgets-service";

/**
 * The dashboard panels the office asked for, as plain presentational pieces.
 *
 * They take rows and render them — no queries, no session, no role checks.
 * Which panels appear, and whose rows they hold, is the page's decision
 * (`dashboard-widgets-service` does the scoping); keeping that out of here is
 * what lets the admin and instructor dashboards share the same components
 * without either of them being able to show the other's data by accident.
 *
 * Every panel takes `base` — "/admin" or "/instructor" — because the same
 * list lives under both prefixes and a hardcoded "/admin" link would 307 an
 * instructor straight back out again.
 */

interface PanelProps {
  title: string;
  icon: LucideIcon;
  /** Shown under the title when there is something to say about the rows. */
  description: string;
  /** Where "View all" goes. Omitted when there is no fuller list to see. */
  href?: string;
  /** The row count behind the panel, for the "View all 23" affordance. */
  total?: number;
  shown?: number;
  className?: string;
  children: React.ReactNode;
}

/**
 * One panel: a heading, a count, the rows, and a way to the full list.
 *
 * "View all" carries the real total rather than the number of rows shown, so
 * five classes out of twenty never reads as the whole day.
 */
function Panel({
  title,
  icon: Icon,
  description,
  href,
  total,
  shown,
  className,
  children,
}: PanelProps) {
  const more = total != null && shown != null ? total - shown : 0;

  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Icon className="text-muted-foreground size-4 shrink-0" />
          {title}
          {total != null && total > 0 && (
            <Badge variant="secondary" className="ml-auto tabular-nums">
              {total}
            </Badge>
          )}
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-1">
        <div className="flex-1">{children}</div>
        {href && (
          <Link
            href={href}
            className="text-muted-foreground hover:text-foreground mt-3 inline-flex items-center gap-1 self-start text-xs font-medium transition-colors"
          >
            {more > 0 ? `View all ${total}` : "View all"}
            <ArrowRight className="size-3" />
          </Link>
        )}
      </CardContent>
    </Card>
  );
}

/** What a panel shows instead of rows. A sentence, not a shrug. */
function Empty({ children }: { children: React.ReactNode }) {
  return (
    <p className="text-muted-foreground py-6 text-center text-sm">{children}</p>
  );
}

/** A row's own hairline, skipped on the first so panels don't start with a rule. */
const row =
  "flex items-start gap-3 border-t border-foreground/5 py-2.5 first:border-t-0 first:pt-0";

function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

/**
 * A time of day as India reads it. These panels render on the server (UTC),
 * where date-fns `format` printed a 10:30 AM IST class as "5:00 AM"; pinning
 * the zone to Asia/Kolkata shows the real class time wherever it renders.
 */
function istTime(d: Date): string {
  return d.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

/**
 * "Priya, Rahul, Amit +5 more" — the first few learners by name, then a count
 * of the rest. "50 students hain batch me to bhi maximum 10 naam dikhe."
 */
function namePreview(names: string[], total: number): string {
  if (names.length === 0) return "No learners yet";
  const more = total - names.length;
  return more > 0 ? `${names.join(", ")} +${more} more` : names.join(", ");
}

/** Seconds as the office reads them: "3h 20m", "18m", "—" for nothing. */
function duration(seconds: number): string {
  if (!seconds) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  if (h === 0) return `${m}m`;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

/** Live-class status as a chip. LIVE is the one worth looking at. */
function classStatus(status: string) {
  const live = status === "LIVE" || status === "ONGOING";
  const done = status === "ENDED" || status === "COMPLETED";
  return (
    <Badge
      variant={live ? "default" : done ? "outline" : "secondary"}
      className={cn(live && "bg-rose-600 text-white")}
    >
      {live ? "Live now" : status.charAt(0) + status.slice(1).toLowerCase()}
    </Badge>
  );
}

// ── Today's classes ────────────────────────────────────────────────────────

/**
 * "Dashboard pr sabse upar today's classes dikhao sabhi instructors ki."
 *
 * The instructor's name is the point of this panel for an admin, so it leads
 * each row rather than hiding in the metadata.
 */
export function TodayClassesPanel({
  items,
  total,
  base,
  showInstructor,
}: {
  items: TodayClass[];
  total: number;
  base: string;
  showInstructor: boolean;
}) {
  return (
    <Panel
      title="Today's classes"
      icon={CalendarClock}
      description={
        total === 0
          ? "Nothing on today's timetable."
          : `${total} scheduled today${showInstructor ? ", all instructors" : ""}`
      }
      href={`${base}/live`}
      total={total}
      shown={items.length}
      className="lg:col-span-2"
    >
      {items.length === 0 ? (
        <Empty>No classes are scheduled for today.</Empty>
      ) : (
        <ul>
          {items.map((c) => (
            <li key={c.id} className={row}>
              <div className="w-20 shrink-0 pt-0.5 text-xs tabular-nums">
                <div className="font-medium">{istTime(c.startsAt)}</div>
                {c.endsAt && (
                  <div className="text-muted-foreground">
                    {istTime(c.endsAt)}
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.title}</div>
                <div className="text-muted-foreground flex flex-wrap items-center gap-x-1.5 text-xs">
                  {showInstructor && <span>{c.instructor}</span>}
                  {showInstructor && (c.course || c.batch) && <span>·</span>}
                  {c.course && <span className="truncate">{c.course}</span>}
                  {c.batch && (
                    <>
                      <span>·</span>
                      <span className="truncate">{c.batch}</span>
                    </>
                  )}
                  {c.isOffline && (
                    <span className="inline-flex items-center gap-0.5">
                      · <MapPin className="size-3" /> In person
                    </span>
                  )}
                </div>
                {c.students.length > 0 && (
                  <div className="text-muted-foreground mt-0.5 flex items-center gap-1 text-xs">
                    <Users className="size-3 shrink-0" />
                    <span className="truncate">
                      {namePreview(c.students, c.studentCount)}
                    </span>
                  </div>
                )}
              </div>
              <div className="shrink-0">{classStatus(c.status)}</div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── Recent batches ─────────────────────────────────────────────────────────

/** "Recent 5 batches dikhao" — newest first, with how full each one is. */
export function RecentBatchesPanel({
  items,
  total,
  base,
}: {
  items: RecentBatch[];
  total: number;
  base: string;
}) {
  return (
    <Panel
      title="Recent batches"
      icon={Layers}
      description={total === 0 ? "No batches yet." : "The five most recently created"}
      href={`${base}/batches`}
      total={total}
      shown={items.length}
    >
      {items.length === 0 ? (
        <Empty>No batches have been created yet.</Empty>
      ) : (
        <ul>
          {items.map((b) => (
            <li key={b.id} className={row}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{b.name}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {b.course}
                  {b.instructor && ` · ${b.instructor}`}
                </div>
                {b.students.length > 0 && (
                  <div className="text-muted-foreground mt-0.5 flex items-center gap-1 text-xs">
                    <Users className="size-3 shrink-0" />
                    <span className="truncate">
                      {namePreview(b.students, b.enrolled)}
                    </span>
                  </div>
                )}
                {b.classesTotal > 0 && (
                  <div className="text-muted-foreground truncate text-xs">
                    {b.classesHeld} of {b.classesTotal} classes held
                    {b.endDate && ` · ends ${format(b.endDate, "d MMM yyyy")}`}
                  </div>
                )}
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm font-medium tabular-nums">
                  {b.enrolled}
                  {b.capacity != null && (
                    <span className="text-muted-foreground font-normal">
                      /{b.capacity}
                    </span>
                  )}
                </div>
                <div className="text-muted-foreground text-xs">
                  {b.startDate ? format(b.startDate, "d MMM") : "No start date"}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── Defaulted fees ─────────────────────────────────────────────────────────

/**
 * "Default payment list dikhni chahiye."
 *
 * Longest overdue carries the most urgency, so the days-late figure is the
 * loud part of the row.
 */
export function DefaultedFeesPanel({
  items,
  total,
}: {
  items: DefaultedPayment[];
  total: number;
}) {
  const owed = items.reduce((sum, p) => sum + p.outstanding, 0);
  return (
    <Panel
      title="Defaulted fees"
      icon={Wallet}
      description={
        total === 0
          ? "Nothing in default. "
          : `${inr(owed)} outstanding across the ${items.length} shown`
      }
      href="/admin/payments?status=DEFAULTED"
      total={total}
      shown={items.length}
    >
      {items.length === 0 ? (
        <Empty>No fees have gone into default.</Empty>
      ) : (
        <ul>
          {items.map((p) => (
            <li key={p.id} className={row}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{p.learner}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {p.course ?? "No course"}
                  {p.nextDueAt && ` · due ${format(p.nextDueAt, "d MMM yyyy")}`}
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm font-medium tabular-nums">
                  {inr(p.outstanding)}
                </div>
                {p.daysLate != null && p.daysLate > 0 && (
                  <div className="text-destructive text-xs tabular-nums">
                    {p.daysLate} day{p.daysLate === 1 ? "" : "s"} late
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── New discussion questions ───────────────────────────────────────────────

/**
 * "Discussion me koi new question aaya hai to wo dashboard pr dikhe — recent
 * one week."
 *
 * Answered threads stay in the list but are marked, because the useful read
 * is "what still needs me", and hiding the answered ones would make the
 * count disagree with the discussions page.
 */
export function NewDiscussionsPanel({
  items,
  total,
  base,
}: {
  items: NewDiscussion[];
  total: number;
  base: string;
}) {
  const open = items.filter((d) => !d.answered).length;
  return (
    <Panel
      title="New questions"
      icon={MessageSquare}
      description={
        total === 0
          ? "Nothing asked this week."
          : `${total} this week${open > 0 ? ` · ${open} unanswered here` : ""}`
      }
      href={`${base}/discussions`}
      total={total}
      shown={items.length}
    >
      {items.length === 0 ? (
        <Empty>No questions have been asked in the last week.</Empty>
      ) : (
        <ul>
          {items.map((d) => (
            <li key={d.id} className={row}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{d.title}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {d.askedBy}
                  {d.course && ` · ${d.course}`} ·{" "}
                  {formatDistanceToNow(d.createdAt, { addSuffix: true })}
                </div>
              </div>
              <div className="shrink-0">
                {d.isReply ? (
                  <Badge variant="outline">Reply</Badge>
                ) : d.answered ? (
                  <Badge variant="secondary">Answered</Badge>
                ) : (
                  <Badge variant="default">New</Badge>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── Reported questions, by course ──────────────────────────────────────────

/**
 * "Jo questions report krte hain students wo mujhe course wise dashboard pr
 * dikhe."
 *
 * Busiest course first — the one with eleven open reports is the one to open.
 */
export function ReportedQuestionsPanel({
  items,
  total,
  base,
}: {
  items: ReportedByCourse[];
  total: number;
  base: string;
}) {
  return (
    <Panel
      title="Reported questions"
      icon={Flag}
      description={
        total === 0
          ? "Nothing reported."
          : `${total} open, across ${items.length} course${items.length === 1 ? "" : "s"}`
      }
      href={`${base}/quiz-reviews`}
      total={total}
      shown={items.length}
    >
      {items.length === 0 ? (
        <Empty>No learner has reported a question.</Empty>
      ) : (
        <ul>
          {items.map((c) => (
            <li key={c.courseId ?? "none"} className={row}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.course}</div>
                <div className="text-muted-foreground text-xs">
                  newest {formatDistanceToNow(c.newestAt, { addSuffix: true })}
                </div>
              </div>
              <Link
                href={
                  c.courseId
                    ? `${base}/quiz-reviews?course=${c.courseId}`
                    : `${base}/quiz-reviews`
                }
                className="shrink-0"
              >
                <Badge variant="destructive" className="tabular-nums">
                  {c.open} open
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── Quiz achievers ─────────────────────────────────────────────────────────

/**
 * The two leaderboards the office asked for, side by side in one panel.
 *
 * "Kon se student ne first attempt me highest score kiya" and "kisne minimum
 * attempt me maximum score kiya hai" are genuinely different questions, so
 * they are different lists — but they belong next to each other, because the
 * comparison between them is the interesting part.
 */
export function QuizAchieversPanel({
  firstAttempt,
  efficient,
  base,
}: {
  firstAttempt: QuizAchiever[];
  efficient: QuizAchiever[];
  base: string;
}) {
  return (
    <Panel
      title="Quiz achievers"
      icon={Trophy}
      description="Top scores, by how they were earned"
      href={`${base}/performance`}
      className="lg:col-span-2"
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <Leaderboard
          heading="Highest on the first attempt"
          icon={Zap}
          items={firstAttempt}
          showAttempt={false}
          emptyMeans="No first attempts have been submitted yet."
        />
        <Leaderboard
          heading="Best score in fewest attempts"
          icon={Trophy}
          items={efficient}
          showAttempt
          emptyMeans="No quiz attempts have been submitted yet."
        />
      </div>
    </Panel>
  );
}

function Leaderboard({
  heading,
  icon: Icon,
  items,
  showAttempt,
  emptyMeans,
}: {
  heading: string;
  icon: LucideIcon;
  items: QuizAchiever[];
  showAttempt: boolean;
  emptyMeans: string;
}) {
  return (
    <div>
      <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-medium">
        <Icon className="size-3.5" />
        {heading}
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground py-3 text-sm">{emptyMeans}</p>
      ) : (
        <ol>
          {items.map((a, i) => (
            <li key={`${a.studentId}-${a.quiz}-${i}`} className={row}>
              <span className="text-muted-foreground w-4 shrink-0 pt-0.5 text-xs tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{a.student}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {a.quiz}
                  {a.course && ` · ${a.course}`}
                </div>
              </div>
              <div className="shrink-0 text-right">
                {/* The percentage leads because that is what the ranking is
                    on; the marks follow it, because "94%" on its own hides
                    whether that was a two-mark quiz or a two-hundred. */}
                <div className="text-sm font-medium tabular-nums">
                  {a.percent}%
                </div>
                <div className="text-muted-foreground text-xs tabular-nums">
                  {a.score}/{a.maxScore}
                  {showAttempt && ` · attempt ${a.attemptNo}`}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ── Average quiz score ───────────────────────────────────────────────────────

/** "Average ho score ka — total attempted quiz ka." Highest average first. */
export function AverageScorersPanel({
  items,
  base,
}: {
  items: AverageScorer[];
  base: string;
}) {
  return (
    <Panel
      title="Average quiz score"
      icon={Gauge}
      description="Mean result across every quiz sat"
      href={`${base}/performance`}
    >
      {items.length === 0 ? (
        <Empty>No quizzes have been graded yet.</Empty>
      ) : (
        <ol>
          {items.map((a, i) => (
            <li key={a.studentId} className={row}>
              <span className="text-muted-foreground w-4 shrink-0 pt-0.5 text-xs tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{a.student}</div>
                <div className="text-muted-foreground truncate text-xs">
                  over {a.quizzes} {a.quizzes === 1 ? "quiz" : "quizzes"}
                </div>
              </div>
              <div className="shrink-0 text-sm font-medium tabular-nums">
                {a.avgPercent}%
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

// ── Recently issued certificates ─────────────────────────────────────────────

/** "Recently issued certificate list." Newest awards, each a learner + course. */
export function RecentCertificatesPanel({
  items,
  total,
  base,
}: {
  items: RecentCertificate[];
  total: number;
  base: string;
}) {
  return (
    <Panel
      title="Recent certificates"
      icon={Award}
      description={total === 0 ? "None issued yet." : "The latest awards issued"}
      href={`${base}/certificates`}
      total={total}
      shown={items.length}
    >
      {items.length === 0 ? (
        <Empty>No certificates have been issued yet.</Empty>
      ) : (
        <ul>
          {items.map((c) => (
            <li key={c.id} className={row}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{c.student}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {c.course ?? "Certificate"} · {c.serialNumber}
                </div>
              </div>
              <div className="text-muted-foreground shrink-0 text-xs">
                {format(c.issuedAt, "d MMM yyyy")}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

// ── Mock-exam pass / fail ────────────────────────────────────────────────────

export function MockExamPanel({
  passed,
  failed,
  base,
}: {
  passed: MockResult[];
  failed: MockResult[];
  base: string;
}) {
  return (
    <Panel
      title="Mock exam results"
      icon={ClipboardCheck}
      description="Passed and failed, by each exam's own pass mark"
      href={`${base}/quizzes`}
      className="lg:col-span-2"
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <MockList
          heading="Passed"
          icon={Trophy}
          items={passed}
          tone="text-emerald-600 dark:text-emerald-400"
          emptyMeans="No one has passed a mock exam yet."
        />
        <MockList
          heading="Failed"
          icon={Flag}
          items={failed}
          tone="text-rose-600 dark:text-rose-400"
          emptyMeans="No failed mock-exam attempts."
        />
      </div>
    </Panel>
  );
}

function MockList({
  heading,
  icon: Icon,
  items,
  tone,
  emptyMeans,
}: {
  heading: string;
  icon: LucideIcon;
  items: MockResult[];
  tone: string;
  emptyMeans: string;
}) {
  return (
    <div>
      <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-medium">
        <Icon className="size-3.5" /> {heading}
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground py-3 text-sm">{emptyMeans}</p>
      ) : (
        <ol>
          {items.map((r, i) => (
            <li key={`${r.studentId}-${r.quiz}-${i}`} className={row}>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{r.student}</div>
                <div className="text-muted-foreground truncate text-xs">
                  {r.quiz} · pass {r.passingScore}%
                </div>
              </div>
              <div
                className={`shrink-0 text-sm font-medium tabular-nums ${tone}`}
              >
                {r.percent}%
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ── Quiz attempts (most / fewest) ────────────────────────────────────────────

export function AttemptsPanel({
  most,
  fewest,
  base,
}: {
  most: AttemptCount[];
  fewest: AttemptCount[];
  base: string;
}) {
  return (
    <Panel
      title="Quiz attempts"
      icon={Repeat}
      description="Who has sat the most quizzes, and the fewest"
      href={`${base}/quizzes`}
      className="lg:col-span-2"
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <AttemptList heading="Most attempts" items={most} emptyMeans="No quiz attempts yet." />
        <AttemptList heading="Fewest attempts" items={fewest} emptyMeans="No quiz attempts yet." />
      </div>
    </Panel>
  );
}

function AttemptList({
  heading,
  items,
  emptyMeans,
}: {
  heading: string;
  items: AttemptCount[];
  emptyMeans: string;
}) {
  return (
    <div>
      <div className="text-muted-foreground mb-2 flex items-center gap-1.5 text-xs font-medium">
        <Hourglass className="size-3.5" /> {heading}
      </div>
      {items.length === 0 ? (
        <p className="text-muted-foreground py-3 text-sm">{emptyMeans}</p>
      ) : (
        <ol>
          {items.map((a, i) => (
            <li key={a.studentId} className={row}>
              <span className="text-muted-foreground w-4 shrink-0 pt-0.5 text-xs tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1 truncate text-sm font-medium">
                {a.student}
              </div>
              <div className="shrink-0 text-right">
                <div className="text-sm font-medium tabular-nums">{a.attempts}</div>
                <div className="text-muted-foreground text-xs tabular-nums">
                  {a.quizzes} {a.quizzes === 1 ? "quiz" : "quizzes"}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ── Time spent ─────────────────────────────────────────────────────────────

/**
 * "Kisne kitna time spend kiya hai."
 *
 * The split between lessons and quizzes is shown as well as the total,
 * because a learner with six hours of video and no quiz time is a different
 * situation from one who spent it all in the question bank.
 */
export function TimeSpentPanel({
  items,
  base,
}: {
  items: TimeSpent[];
  base: string;
}) {
  return (
    <Panel
      title="Time spent"
      icon={Hourglass}
      description="Lessons and quizzes added together"
      href={`${base}/performance`}
    >
      {items.length === 0 ? (
        <Empty>Nobody has recorded any study time yet.</Empty>
      ) : (
        <ol>
          {items.map((t, i) => (
            <li key={t.studentId} className={row}>
              <span className="text-muted-foreground w-4 shrink-0 pt-0.5 text-xs tabular-nums">
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-medium">{t.student}</div>
                <div className="text-muted-foreground flex items-center gap-1.5 text-xs">
                  <span className="inline-flex items-center gap-0.5">
                    <Video className="size-3" /> {duration(t.lessonSeconds)}
                  </span>
                  <span className="inline-flex items-center gap-0.5">
                    <Trophy className="size-3" /> {duration(t.quizSeconds)}
                  </span>
                </div>
              </div>
              <div className="shrink-0 text-sm font-medium tabular-nums">
                {duration(t.totalSeconds)}
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}
