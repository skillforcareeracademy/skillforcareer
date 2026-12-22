import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cookies } from "next/headers";
import { ArrowLeft, ArrowRight, Lock } from "lucide-react";
import { getCurrentSession } from "@/lib/auth/session";
import {
  TASTER_COOKIE,
  allowanceFor,
  decodeTaster,
  FREE_QUIZZES,
  REGISTERED_QUIZZES,
} from "@/lib/public-quiz-gate";
import {
  getPublicQuiz,
  suggestedCourses,
} from "@/server/services/public-quiz-service";
import { PublicQuizRunner } from "@/components/marketing/public-quiz-runner";
import { Button } from "@/components/ui/button";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const quiz = await getPublicQuiz((await params).id);
  if (!quiz) return { title: "Quiz" };
  return {
    title: `${quiz.title} — free practice quiz`,
    description:
      quiz.description ??
      `A free ${quiz.questions.length}-question practice quiz. No account needed.`,
  };
}

/**
 * One taster quiz.
 *
 * The allowance is checked here so a visitor who has run out sees the wall
 * instead of a quiz they cannot submit — but the submit endpoint checks it
 * again, because this page is only a courtesy. Re-opening a quiz they have
 * already finished is always allowed; otherwise their own result page would
 * stop loading the moment they refreshed it.
 */
export default async function PublicQuizPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const [quiz, jar, session] = await Promise.all([
    getPublicQuiz(id),
    cookies(),
    getCurrentSession(),
  ]);
  if (!quiz) notFound();

  const signedIn = Boolean(session);
  const state = decodeTaster(jar.get(TASTER_COOKIE)?.value);
  const allowance = allowanceFor(state, signedIn, id);

  if (!allowance.canTake) {
    const courses = await suggestedCourses(3);
    return (
      <Wall
        wall={allowance.wall === "ENROL" ? "ENROL" : "REGISTER"}
        courses={courses}
      />
    );
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6">
      <Link
        href="/quizzes"
        title="All practice quizzes"
        className="text-muted-foreground hover:text-foreground mb-6 inline-flex items-center gap-1.5 text-sm"
      >
        <ArrowLeft className="size-4" /> All practice quizzes
      </Link>

      <PublicQuizRunner
        quiz={quiz}
        signedIn={signedIn}
        registeredLimit={REGISTERED_QUIZZES}
        freeLimit={FREE_QUIZZES}
      />
    </div>
  );
}

/** What a visitor sees once their goes are spent. */
function Wall({
  wall,
  courses,
}: {
  wall: "REGISTER" | "ENROL";
  courses: { id: string; slug: string; title: string }[];
}) {
  const register = wall === "REGISTER";
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-16 text-center sm:px-6">
      <div className="bg-muted mx-auto mb-5 flex size-14 items-center justify-center rounded-full">
        <Lock className="text-muted-foreground size-6" />
      </div>
      <h1 className="text-2xl font-semibold tracking-tight">
        {register
          ? "That was your free quiz"
          : "You've used your free quizzes"}
      </h1>
      <p className="text-muted-foreground mx-auto mt-3 max-w-md">
        {register
          ? `Create a free account and you can take ${REGISTERED_QUIZZES - FREE_QUIZZES} more — it takes a minute, and your scores are kept.`
          : "Enrol on a course for the full question bank, mock exams and your instructor's feedback."}
      </p>

      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {register ? (
          <>
            <Button nativeButton={false} render={<Link href="/register" title="Create a free account" />}>
              Create a free account <ArrowRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/login" title="Sign in" />}
            >
              I already have one
            </Button>
          </>
        ) : (
          <Button nativeButton={false} render={<Link href="/courses" title="Browse courses" />}>
            Browse courses <ArrowRight className="size-4" />
          </Button>
        )}
      </div>

      {!register && courses.length > 0 && (
        <div className="mt-10 text-left">
          <p className="text-muted-foreground mb-3 text-center text-sm">
            Popular right now
          </p>
          <ul className="space-y-2">
            {courses.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/courses/${c.slug}`}
                  title={c.title}
                  className="bg-card ring-foreground/10 hover:ring-primary/40 flex items-center justify-between gap-3 rounded-xl px-4 py-3 ring-1 transition-all"
                >
                  <span className="truncate text-sm font-medium">{c.title}</span>
                  <ArrowRight className="text-muted-foreground size-4 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
