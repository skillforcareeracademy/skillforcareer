import type { Metadata } from "next";
import { Suspense } from "react";
import {
  Users,
  BookOpen,
  Layers,
  IndianRupee,
  Radio,
  GraduationCap,
  ExternalLink,
} from "lucide-react";
import { requireRole } from "@/lib/auth/require";
import { ROLES, PERMISSIONS } from "@/config/roles";
import { cn } from "@/lib/utils";
import {
  getAdminStats,
  getRevenueSeries,
  getRecentActivity,
} from "@/server/services/admin-service";
import {
  getAttemptLeaders,
  getAverageScorers,
  getDashboardFilterOptions,
  getDefaultedPayments,
  getEfficientScorers,
  getFirstAttemptLeaders,
  getMockExamResults,
  getRecentBatches,
  getRecentCertificates,
  getRecentDiscussions,
  getReportedQuestionsByCourse,
  getTimeSpentLeaders,
  getTodayClasses,
  type DashboardScope,
} from "@/server/services/dashboard-widgets-service";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/dashboard/stat-card";
import { RevenueChart } from "@/components/admin/revenue-chart";
import { RecentActivity } from "@/components/admin/recent-activity";
import { DashboardFilters } from "@/components/dashboard/widgets/dashboard-filters";
import {
  AttemptsPanel,
  AverageScorersPanel,
  DefaultedFeesPanel,
  MockExamPanel,
  NewDiscussionsPanel,
  QuizAchieversPanel,
  RecentBatchesPanel,
  RecentCertificatesPanel,
  ReportedQuestionsPanel,
  TimeSpentPanel,
  TodayClassesPanel,
} from "@/components/dashboard/widgets/panels";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

export const metadata: Metadata = { title: "Admin dashboard" };

function str(v: string | string[] | undefined): string | undefined {
  return typeof v === "string" && v.length ? v : undefined;
}

/**
 * The dashboard paints as soon as it knows who you are. Each panel of numbers
 * is its own query, and each streams in under its own skeleton rather than the
 * whole page waiting behind one spinner for the slowest of them — on a cold
 * start that wait was several seconds of a blank screen, which read as "stuck
 * loading". Now the shell is there at once and the figures arrive into it.
 * With a dozen panels that matters more than it did with three.
 *
 * Today's classes come first because that is what the office opens this page
 * to see. The filter bar sits above them and narrows every panel below it at
 * once: a dashboard whose panels disagree about which course you are looking
 * at would be worse than one with no filter at all.
 */
export default async function AdminHome({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole([ROLES.SUPER_ADMIN, ROLES.ADMIN]);
  // Money figures are gated on their own permission, so a super admin can hide
  // revenue from an admin while leaving the rest of the dashboard intact.
  const canSeeRevenue = user.permissions.includes(PERMISSIONS.VIEW_REVENUE);
  const sp = await searchParams;

  const scope: DashboardScope = {
    instructorId: str(sp.instructor),
    courseId: str(sp.course),
    batchId: str(sp.batch),
  };
  const filtered = Boolean(scope.instructorId || scope.courseId || scope.batchId);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Welcome back, ${user.name.split(" ")[0]}`}
        description={
          filtered
            ? "A filtered slice of the platform — clear the filter to see everything."
            : "Platform overview across users, courses and revenue."
        }
        actions={
          <a
            href="/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-foreground/10 bg-card px-3 py-1.5 text-sm font-medium transition-colors hover:bg-foreground/5"
          >
            <ExternalLink className="size-4" /> View website
          </a>
        }
      />

      <Suspense fallback={<Skeleton className="h-14 w-full rounded-xl" />}>
        <FilterBar scope={scope} />
      </Suspense>

      {/* "Dashboard pr sabse upar today's classes dikhao sabhi instructors ki." */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Suspense fallback={<PanelSkeleton rows={5} className="lg:col-span-2" />}>
          <TodayClasses scope={scope} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton rows={5} />}>
          <RecentBatches scope={scope} />
        </Suspense>
      </div>

      <Suspense fallback={<StatsSkeleton />}>
        <StatsCards canSeeRevenue={canSeeRevenue} />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-3">
        <Suspense fallback={<PanelSkeleton rows={5} />}>
          <DefaultedFees scope={scope} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton rows={5} />}>
          <NewDiscussions scope={scope} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton rows={4} />}>
          <ReportedQuestions scope={scope} />
        </Suspense>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Suspense fallback={<PanelSkeleton rows={5} className="lg:col-span-2" />}>
          <QuizAchievers scope={scope} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton rows={5} />}>
          <TimeSpent scope={scope} />
        </Suspense>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Suspense fallback={<PanelSkeleton rows={5} />}>
          <AverageScorers scope={scope} />
        </Suspense>
        <Suspense fallback={<PanelSkeleton rows={5} className="lg:col-span-2" />}>
          <RecentCertificates scope={scope} />
        </Suspense>
      </div>

      <Suspense fallback={<PanelSkeleton rows={5} />}>
        <MockExam scope={scope} />
      </Suspense>

      <Suspense fallback={<PanelSkeleton rows={5} />}>
        <Attempts scope={scope} />
      </Suspense>

      <div className="grid gap-6 lg:grid-cols-3">
        {canSeeRevenue && (
          <Card className="lg:col-span-2">
            <CardHeader>
              <CardTitle>Revenue</CardTitle>
              <CardDescription>Last 14 days</CardDescription>
            </CardHeader>
            <CardContent className="pr-4 pl-0">
              <Suspense fallback={<Skeleton className="h-64 w-full" />}>
                <RevenueSection />
              </Suspense>
            </CardContent>
          </Card>
        )}

        <Card className={canSeeRevenue ? "" : "lg:col-span-3"}>
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Latest across the platform</CardDescription>
          </CardHeader>
          <CardContent>
            <Suspense fallback={<ActivitySkeleton />}>
              <ActivitySection />
            </Suspense>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/**
 * The filter bar's own options are a scoped query too — narrowing to a course
 * narrows the batches on offer.
 */
async function FilterBar({ scope }: { scope: DashboardScope }) {
  // `true`: an admin keeps the whole instructor list even while filtered to
  // one of them, so they can switch or clear.
  const { instructors, courses, batches } = await getDashboardFilterOptions(
    scope,
    true,
  );
  return (
    <DashboardFilters
      showInstructor
      instructors={instructors.map((i) => ({ id: i.id, label: i.name }))}
      courses={courses.map((c) => ({ id: c.id, label: c.title }))}
      batches={batches.map((b) => ({ id: b.id, label: b.name }))}
    />
  );
}

async function TodayClasses({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getTodayClasses(scope, 6);
  return (
    <TodayClassesPanel items={items} total={total} base="/admin" showInstructor />
  );
}

async function RecentBatches({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getRecentBatches(scope, 5);
  return <RecentBatchesPanel items={items} total={total} base="/admin" />;
}

async function DefaultedFees({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getDefaultedPayments(scope, 5);
  return <DefaultedFeesPanel items={items} total={total} />;
}

async function NewDiscussions({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getRecentDiscussions(scope, 5, 7);
  return <NewDiscussionsPanel items={items} total={total} base="/admin" />;
}

async function ReportedQuestions({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getReportedQuestionsByCourse(scope, 5);
  return <ReportedQuestionsPanel items={items} total={total} base="/admin" />;
}

async function QuizAchievers({ scope }: { scope: DashboardScope }) {
  const [firstAttempt, efficient] = await Promise.all([
    getFirstAttemptLeaders(scope, 5),
    getEfficientScorers(scope, 5),
  ]);
  return (
    <QuizAchieversPanel
      firstAttempt={firstAttempt}
      efficient={efficient}
      base="/admin"
    />
  );
}

async function TimeSpent({ scope }: { scope: DashboardScope }) {
  const items = await getTimeSpentLeaders(scope, 5);
  return <TimeSpentPanel items={items} base="/admin" />;
}

async function AverageScorers({ scope }: { scope: DashboardScope }) {
  const items = await getAverageScorers(scope, 5);
  return <AverageScorersPanel items={items} base="/admin" />;
}

async function RecentCertificates({ scope }: { scope: DashboardScope }) {
  const { items, total } = await getRecentCertificates(scope, 6);
  return <RecentCertificatesPanel items={items} total={total} base="/admin" />;
}

async function MockExam({ scope }: { scope: DashboardScope }) {
  const { passed, failed } = await getMockExamResults(scope, 5);
  return <MockExamPanel passed={passed} failed={failed} base="/admin" />;
}

async function Attempts({ scope }: { scope: DashboardScope }) {
  const { most, fewest } = await getAttemptLeaders(scope, 5);
  return <AttemptsPanel most={most} fewest={fewest} base="/admin" />;
}

/** The six headline figures, each a link to the list it counts. */
async function StatsCards({ canSeeRevenue }: { canSeeRevenue: boolean }) {
  const stats = await getAdminStats();
  const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <StatCard label="Total users" value={stats.users} icon={Users} tint="from-rose-500 to-pink-600" href="/admin/users" />
      <StatCard label="Courses" value={stats.courses} icon={BookOpen} tint="from-violet-500 to-purple-600" href="/admin/courses" />
      <StatCard label="Batches" value={stats.batches} icon={Layers} tint="from-sky-500 to-blue-600" href="/admin/batches" />
      <StatCard label="Enrollments" value={stats.enrollments} icon={GraduationCap} tint="from-fuchsia-500 to-pink-600" href="/admin/users?role=STUDENT" />
      {canSeeRevenue && (
        <StatCard label="Revenue" value={inr(stats.revenue)} icon={IndianRupee} tint="from-emerald-500 to-teal-600" href="/admin/payments?status=PAID" />
      )}
      <StatCard label="Live classes" value={stats.liveClasses} icon={Radio} tint="from-amber-500 to-orange-600" href="/admin/live" />
    </div>
  );
}

async function RevenueSection() {
  const series = await getRevenueSeries(14);
  return <RevenueChart data={series} />;
}

async function ActivitySection() {
  const activity = await getRecentActivity(8);
  return <RecentActivity items={activity} />;
}

/** Six card-shaped placeholders, matching the real grid so nothing jumps. */
function StatsSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 6 }, (_, i) => (
        <div
          key={i}
          className="bg-card ring-foreground/10 flex flex-row items-center gap-4 rounded-xl p-5 ring-1"
        >
          <Skeleton className="size-11 shrink-0 rounded-xl" />
          <div className="min-w-0 space-y-2">
            <Skeleton className="h-6 w-16" />
            <Skeleton className="h-4 w-24" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * A panel-shaped placeholder. Takes a row count so each one reserves roughly
 * the height its real panel needs, and the page below does not jump as the
 * panels land one by one.
 */
function PanelSkeleton({ rows, className }: { rows: number; className?: string }) {
  return (
    <div
      className={cn(
        "bg-card ring-foreground/10 space-y-4 rounded-xl p-6 ring-1",
        className,
      )}
    >
      <div className="space-y-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-28" />
      </div>
      <div className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-5 w-12 shrink-0" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ActivitySkeleton() {
  return (
    <div className="space-y-4">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="size-9 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </div>
        </div>
      ))}
    </div>
  );
}
