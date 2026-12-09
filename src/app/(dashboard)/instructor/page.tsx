import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { format, formatDistanceToNow } from "date-fns";
import {
  BookOpen,
  Users,
  ClipboardCheck,
  Video,
  CalendarClock,
  Radio,
  ArrowRight,
  PencilRuler,
} from "lucide-react";
import { requireRole } from "@/lib/auth/require";
import { ROLES } from "@/config/roles";
import {
  getInstructorStats,
  getInstructorUpcomingClasses,
  getInstructorTodayClasses,
  getSubmissionsToGrade,
  getInstructorTopCourses,
} from "@/server/services/instructor-service";
import {
  getDashboardFilterOptions,
  getEfficientScorers,
  getFirstAttemptLeaders,
  getRecentBatches,
  getRecentDiscussions,
  getReportedQuestionsByCourse,
  getTimeSpentLeaders,
  type DashboardScope,
} from "@/server/services/dashboard-widgets-service";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/dashboard/stat-card";
import { ButtonLink } from "@/components/shared/button-link";
import { DashboardFilters } from "@/components/dashboard/widgets/dashboard-filters";
import {
  NewDiscussionsPanel,
  QuizAchieversPanel,
  RecentBatchesPanel,
  ReportedQuestionsPanel,
  TimeSpentPanel,
} from "@/components/dashboard/widgets/panels";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Instructor dashboard" };
export const dynamic = "force-dynamic";

function initials(name: string): string {
  return name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
}

function str(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" && v.length ? v : undefined;
}

export default async function InstructorHome({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole([ROLES.SUPER_ADMIN, ROLES.ADMIN, ROLES.INSTRUCTOR]);
  const sp = await searchParams;

  /**
   * "Instructor ko ye sab sirf dashboard pr uski cheezen dikhe."
   *
   * `instructorId` is taken from the session, never from the URL — the course
   * and batch filters below may narrow this further, but nothing a visitor
   * types can widen it to somebody else's work.
   */
  const scope: DashboardScope = {
    instructorId: user.id,
    courseId: str(sp.course),
    batchId: str(sp.batch),
  };

  const [stats, today, classes, grading, courses] = await Promise.all([
    getInstructorStats(user.id),
    getInstructorTodayClasses(user.id),
    getInstructorUpcomingClasses(user.id, 5),
    getSubmissionsToGrade(user.id, 6),
    getInstructorTopCourses(user.id, 5),
  ]);

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Welcome, ${user.name.split(" ")[0]}`}
        description="Your courses, students and upcoming classes."
        actions={<ButtonLink href="/instructor/courses">Manage courses</ButtonLink>}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="My courses" value={stats.courses} icon={BookOpen} tint="from-rose-500 to-pink-600" href="/instructor/courses" />
        <StatCard label="Students" value={stats.students} icon={Users} tint="from-violet-500 to-purple-600" href="/instructor/batches" />
        <StatCard label="To grade" value={stats.pendingGrading} icon={ClipboardCheck} tint="from-amber-500 to-orange-600" href="/instructor/assignments?grading=pending" />
        <StatCard label="Live classes" value={stats.liveClasses} icon={Video} tint="from-sky-500 to-blue-600" href="/instructor/live" />
      </div>

      {/* What they are teaching today — the first thing an instructor opens
          this panel to find. */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Radio className="text-muted-foreground size-4" /> Today&apos;s live classes
          </CardTitle>
          <CardDescription>
            {today.length === 0
              ? "Nothing on the timetable for today."
              : `${today.length} class${today.length === 1 ? "" : "es"} today`}
          </CardDescription>
        </CardHeader>
        {today.length > 0 && (
          <CardContent>
            <ul className="space-y-3">
              {today.map((c) => {
                const isLive = c.status === "LIVE";
                const ended = c.status === "ENDED";
                return (
                  <li key={c.id} className="flex items-center gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-sm font-medium">{c.title}</p>
                        {isLive && (
                          <Badge className="gap-1 bg-rose-600 text-[10px] text-white">
                            <Radio className="size-2.5" /> LIVE
                          </Badge>
                        )}
                        {ended && (
                          <Badge variant="secondary" className="bg-muted text-muted-foreground text-[10px]">
                            Ended
                          </Badge>
                        )}
                      </div>
                      <p className="text-muted-foreground truncate text-xs">
                        {c.courseTitle ? `${c.courseTitle} · ` : ""}
                        {format(new Date(c.scheduledStart), "h:mm a")}
                      </p>
                    </div>
                    <ButtonLink
                      href={`/live/room/${c.roomCode}`}
                      size="sm"
                      variant={isLive ? "default" : "outline"}
                    >
                      {isLive ? "Join" : ended ? "Open" : "Start"}
                    </ButtonLink>
                  </li>
                );
              })}
            </ul>
          </CardContent>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Upcoming classes */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="text-muted-foreground size-4" /> Upcoming classes
            </CardTitle>
            <CardDescription>Live sessions you&apos;re hosting</CardDescription>
          </CardHeader>
          <CardContent>
            {classes.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">No classes scheduled.</p>
            ) : (
              <ul className="space-y-3">
                {classes.map((c) => {
                  const isLive = c.status === "LIVE";
                  return (
                    <li key={c.id} className="flex items-center gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <p className="truncate text-sm font-medium">{c.title}</p>
                          {isLive && (
                            <Badge className="gap-1 bg-rose-600 text-[10px] text-white">
                              <Radio className="size-2.5" /> LIVE
                            </Badge>
                          )}
                        </div>
                        <p className="text-muted-foreground truncate text-xs">
                          {c.courseTitle ? `${c.courseTitle} · ` : ""}
                          {format(new Date(c.scheduledStart), "EEE, d MMM · h:mm a")}
                        </p>
                      </div>
                      <ButtonLink href={`/live/room/${c.roomCode}`} size="sm" variant={isLive ? "default" : "outline"}>
                        {isLive ? "Join" : "Start"}
                      </ButtonLink>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Awaiting grading */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <ClipboardCheck className="text-muted-foreground size-4" /> Awaiting grading
            </CardTitle>
            <CardDescription>Submissions in your courses</CardDescription>
          </CardHeader>
          <CardContent>
            {grading.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">Nothing to grade — you&apos;re all caught up.</p>
            ) : (
              <ul className="space-y-3">
                {grading.map((g) => (
                  <li key={g.id} className="flex items-center gap-3">
                    <Avatar className="size-8 shrink-0">
                      {g.studentAvatar && <AvatarImage src={g.studentAvatar} alt={g.studentName} />}
                      <AvatarFallback className="text-[10px]">{initials(g.studentName)}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{g.studentName}</p>
                      <p className="text-muted-foreground truncate text-xs">
                        {g.assignmentTitle}
                        {g.courseTitle ? ` · ${g.courseTitle}` : ""}
                      </p>
                    </div>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      {g.status === "LATE" ? (
                        <Badge variant="secondary" className="bg-amber-100 text-[10px] text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                          Late
                        </Badge>
                      ) : g.submittedAt ? (
                        formatDistanceToNow(new Date(g.submittedAt), { addSuffix: true })
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {/*
        The office's dashboard panels, narrowed to this instructor. The filter
        bar sits inside this section rather than at the top of the page,
        because it narrows these panels and not the figures above — a control
        that appears to filter the whole page while only filtering part of it
        is the kind of thing that gets a number trusted when it shouldn't be.
      */}
      <div className="space-y-6">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold tracking-tight">Across your courses</h2>
          <p className="text-muted-foreground text-sm">
            Batches, questions and learner performance in the courses you teach.
          </p>
        </div>

        <Suspense fallback={<Skeleton className="h-14 w-full rounded-xl" />}>
          <InstructorFilterBar scope={scope} />
        </Suspense>

        <div className="grid gap-6 lg:grid-cols-3">
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
            <InstructorBatches scope={scope} />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
            <InstructorDiscussions scope={scope} />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
            <InstructorReported scope={scope} />
          </Suspense>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          <Suspense
            fallback={
              <Skeleton className="h-64 w-full rounded-xl lg:col-span-2" />
            }
          >
            <InstructorAchievers scope={scope} />
          </Suspense>
          <Suspense fallback={<Skeleton className="h-64 w-full rounded-xl" />}>
            <InstructorTimeSpent scope={scope} />
          </Suspense>
        </div>
      </div>

      {/* Your courses */}
      <Card>
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <div className="space-y-1">
            <CardTitle>Your courses</CardTitle>
            <CardDescription>Author content and manage curriculum</CardDescription>
          </div>
          <ButtonLink href="/instructor/courses" variant="outline" size="sm">
            View all <ArrowRight className="size-4" />
          </ButtonLink>
        </CardHeader>
        <CardContent>
          {courses.length === 0 ? (
            <div className="py-6 text-center">
              <p className="text-muted-foreground text-sm">You haven&apos;t created any courses yet.</p>
              <ButtonLink href="/instructor/courses" size="sm" className="mt-3">
                <PencilRuler className="size-4" /> Create your first course
              </ButtonLink>
            </div>
          ) : (
            <ul className="divide-y">
              {courses.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/instructor/courses/${c.id}`}
                    className="hover:bg-accent/50 -mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 transition-colors"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="bg-muted grid size-9 shrink-0 place-items-center rounded-lg">
                        <BookOpen className="text-muted-foreground size-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{c.title}</p>
                        <p className="text-muted-foreground text-xs">{c.enrollments} enrolled</p>
                      </div>
                    </div>
                    <Badge
                      variant="secondary"
                      className={
                        c.status === "PUBLISHED"
                          ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                          : ""
                      }
                    >
                      {c.status.charAt(0) + c.status.slice(1).toLowerCase().replace(/_/g, " ")}
                    </Badge>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/**
 * The instructor's filter bar: courses and batches, no instructor picker —
 * the answer to "which instructor" is always themselves, and offering the
 * list would both be pointless and let them enumerate their colleagues.
 */
async function InstructorFilterBar({ scope }: { scope: DashboardScope }) {
  const { courses, batches } = await getDashboardFilterOptions(scope, false);
  return (
    <DashboardFilters
      showInstructor={false}
      instructors={[]}
      courses={courses.map((c) => ({ id: c.id, label: c.title }))}
      batches={batches.map((b) => ({ id: b.id, label: b.name }))}
    />
  );
}

async function InstructorBatches({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getRecentBatches(scope, 5);
  return <RecentBatchesPanel items={items} total={total} base="/instructor" />;
}

async function InstructorDiscussions({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getRecentDiscussions(scope, 5, 7);
  return <NewDiscussionsPanel items={items} total={total} base="/instructor" />;
}

async function InstructorReported({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getReportedQuestionsByCourse(scope, 5);
  return (
    <ReportedQuestionsPanel items={items} total={total} base="/instructor" />
  );
}

async function InstructorAchievers({ scope }: { scope: DashboardScope }) {
  const [firstAttempt, efficient] = await Promise.all([
    getFirstAttemptLeaders(scope, 5),
    getEfficientScorers(scope, 5),
  ]);
  return (
    <QuizAchieversPanel
      firstAttempt={firstAttempt}
      efficient={efficient}
      base="/instructor"
    />
  );
}

async function InstructorTimeSpent({ scope }: { scope: DashboardScope }) {
  const items = await getTimeSpentLeaders(scope, 5);
  return <TimeSpentPanel items={items} base="/instructor" />;
}

// Deliberately absent: defaulted fees. What a learner owes is the office's
// business, not their teacher's, so `getDefaultedPayments` is never called
// from this page.
