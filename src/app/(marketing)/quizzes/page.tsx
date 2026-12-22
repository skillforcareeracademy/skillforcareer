import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { ArrowRight, Clock, HelpCircle, Lock, Sparkles } from "lucide-react";
import { getCurrentSession } from "@/lib/auth/session";
import {
  TASTER_COOKIE,
  allowanceFor,
  decodeTaster,
  FREE_QUIZZES,
  REGISTERED_QUIZZES,
} from "@/lib/public-quiz-gate";
import { listPublicQuizzes } from "@/server/services/public-quiz-service";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Free practice quizzes",
  description:
    "Try a practice quiz free — no account needed. Register for two more, then enrol when you are ready.",
};

export const dynamic = "force-dynamic";

/**
 * The front door of the taster funnel.
 *
 * A stranger gets one quiz with no account at all, so this page leads with
 * the quizzes rather than with a sign-up form — the offer has to be visible
 * before the ask. What they have left is stated plainly at the top, and the
 * wall only appears once they have actually used something.
 */
export default async function PublicQuizzesPage() {
  const [quizzes, jar, session] = await Promise.all([
    listPublicQuizzes(),
    cookies(),
    getCurrentSession(),
  ]);

  const signedIn = Boolean(session);
  const state = decodeTaster(jar.get(TASTER_COOKIE)?.value);
  const allowance = allowanceFor(state, signedIn);
  const left = Math.max(0, allowance.limit - allowance.used);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-12 sm:px-6 lg:py-16">
      <div className="max-w-2xl">
        <Badge variant="secondary" className="mb-3">
          <Sparkles className="size-3" /> Free to try
        </Badge>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Practice quizzes
        </h1>
        <p className="text-muted-foreground mt-3 text-base">
          Take one free, with no account. Register and you get{" "}
          {REGISTERED_QUIZZES - FREE_QUIZZES} more. Like what you find, and the
          full question bank comes with the course.
        </p>
      </div>

      {/* Where they stand, in a sentence. */}
      <div className="bg-muted/50 mt-6 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl px-4 py-3 text-sm">
        {left > 0 ? (
          <>
            <span className="font-medium">
              {left} quiz{left === 1 ? "" : "zes"} left
            </span>
            <span className="text-muted-foreground">
              {signedIn
                ? "on your free trial."
                : left === FREE_QUIZZES
                  ? "— no sign-up needed for the first one."
                  : "before you need an account."}
            </span>
          </>
        ) : signedIn ? (
          <>
            <Lock className="text-muted-foreground size-4" />
            <span className="font-medium">You&rsquo;ve used all three.</span>
            <Link href="/courses" title="Browse courses" className="text-primary underline underline-offset-2">
              Browse courses
            </Link>
          </>
        ) : (
          <>
            <Lock className="text-muted-foreground size-4" />
            <span className="font-medium">That was your free one.</span>
            <Link href="/register" title="Create a free account" className="text-primary underline underline-offset-2">
              Create a free account
            </Link>
            <span className="text-muted-foreground">
              for {REGISTERED_QUIZZES - FREE_QUIZZES} more.
            </span>
          </>
        )}
      </div>

      {quizzes.length === 0 ? (
        <EmptyState
          className="mt-10"
          icon={HelpCircle}
          title="No practice quizzes yet"
          description="There are no public quizzes at the moment. Have a look at the courses instead."
        />
      ) : (
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((q) => {
            const done = state.done.includes(q.id);
            return (
              <Link
                key={q.id}
                href={`/quizzes/${q.id}`}
                title={q.title}
                className="group bg-card ring-foreground/10 hover:ring-primary/40 flex flex-col rounded-xl p-5 ring-1 transition-all hover:shadow-md"
              >
                <div className="flex items-start justify-between gap-2">
                  <h2 className="font-medium group-hover:text-primary">
                    {q.title}
                  </h2>
                  {done && <Badge variant="secondary">Done</Badge>}
                </div>
                {q.course && (
                  <p className="text-muted-foreground mt-1 text-xs">{q.course}</p>
                )}
                {q.description && (
                  <p className="text-muted-foreground mt-2 line-clamp-2 text-sm">
                    {q.description}
                  </p>
                )}
                <div className="text-muted-foreground mt-4 flex flex-wrap items-center gap-3 text-xs">
                  <span className="inline-flex items-center gap-1">
                    <HelpCircle className="size-3.5" /> {q.questions} question
                    {q.questions === 1 ? "" : "s"}
                  </span>
                  {q.minutes && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="size-3.5" /> {q.minutes} min
                    </span>
                  )}
                  <Badge variant="outline">
                    {q.difficulty.charAt(0) + q.difficulty.slice(1).toLowerCase()}
                  </Badge>
                </div>
                <span className="text-primary mt-4 inline-flex items-center gap-1 text-sm font-medium">
                  {done ? "See it again" : "Start"}{" "}
                  <ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </div>
      )}

      {!signedIn && quizzes.length > 0 && (
        <div className="border-primary/20 bg-primary/5 mt-10 flex flex-col items-start gap-3 rounded-xl border p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">Want more than one?</p>
            <p className="text-muted-foreground text-sm">
              A free account opens {REGISTERED_QUIZZES - FREE_QUIZZES} more
              quizzes and keeps your scores.
            </p>
          </div>
          <Button nativeButton={false} render={<Link href="/register" title="Create a free account" />}>
            Create a free account <ArrowRight className="size-4" />
          </Button>
        </div>
      )}
    </div>
  );
}
