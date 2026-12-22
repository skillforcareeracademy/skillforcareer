"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  HelpCircle,
  Loader2,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * The taster quiz, for somebody who may not have an account.
 *
 * Deliberately not the student runner. That one carries pause and resume,
 * notes, bookmarks, attempt history and question reporting, all of which
 * assume a signed-in learner and a stored attempt. A stranger has none of
 * that, and threading "maybe there is no user" through 1,200 lines to reach
 * a one-off taster would put the real thing at risk for no gain.
 *
 * Nothing is marked in the browser. Answers go to the server, which holds
 * the key and sends back what was right only once the quiz is submitted —
 * so the answers are not sitting in the page source of a public page.
 */

interface Option {
  id: string;
  text: string;
}
interface Question {
  id: string;
  text: string;
  type: string;
  points: number;
  options: Option[];
}
export interface PublicQuizData {
  id: string;
  title: string;
  description: string | null;
  minutes: number | null;
  totalPoints: number;
  questions: Question[];
}

interface MarkedQuestion {
  questionId: string;
  correct: boolean;
  correctOptionIds: string[];
  chosenOptionIds: string[];
  points: number;
  earned: number;
}
interface Result {
  quizId: string;
  title: string;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  passingScore: number;
  questions: MarkedQuestion[];
}
interface SubmitResponse {
  result: Result;
  used: number;
  limit: number;
  next: "MORE" | "REGISTER" | "ENROL";
}

export function PublicQuizRunner({
  quiz,
  signedIn,
  registeredLimit,
  freeLimit,
}: {
  quiz: PublicQuizData;
  signedIn: boolean;
  registeredLimit: number;
  freeLimit: number;
}) {
  const [answers, setAnswers] = useState<Record<string, string[]>>({});
  const [submitting, setSubmitting] = useState(false);
  const [response, setResponse] = useState<SubmitResponse | null>(null);

  const multi = (q: Question) => q.type === "MULTIPLE_CHOICE";
  const answered = quiz.questions.filter((q) => (answers[q.id] ?? []).length > 0)
    .length;

  function choose(q: Question, optionId: string) {
    if (response) return; // marked — the paper is closed
    setAnswers((prev) => {
      const held = prev[q.id] ?? [];
      if (!multi(q)) return { ...prev, [q.id]: [optionId] };
      return {
        ...prev,
        [q.id]: held.includes(optionId)
          ? held.filter((id) => id !== optionId)
          : [...held, optionId],
      };
    });
  }

  async function submit() {
    setSubmitting(true);
    try {
      const res = await api.post<SubmitResponse>(
        `/api/public/quizzes/${quiz.id}/submit`,
        { answers },
      );
      setResponse(res);
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't submit that.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  const marks = new Map(
    (response?.result.questions ?? []).map((m) => [m.questionId, m]),
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
          {quiz.title}
        </h1>
        {quiz.description && (
          <p className="text-muted-foreground mt-2">{quiz.description}</p>
        )}
        <div className="text-muted-foreground mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span className="inline-flex items-center gap-1">
            <HelpCircle className="size-4" /> {quiz.questions.length} question
            {quiz.questions.length === 1 ? "" : "s"}
          </span>
          {quiz.minutes && (
            <span className="inline-flex items-center gap-1">
              <Clock className="size-4" /> about {quiz.minutes} min
            </span>
          )}
          {!signedIn && !response && <Badge variant="secondary">No account needed</Badge>}
        </div>
      </div>

      {response && <Scorecard response={response} signedIn={signedIn} registeredLimit={registeredLimit} freeLimit={freeLimit} />}

      <ol className="space-y-4">
        {quiz.questions.map((q, i) => {
          const mark = marks.get(q.id);
          const chosen = answers[q.id] ?? [];
          return (
            <li
              key={q.id}
              className={cn(
                "bg-card rounded-xl p-5 ring-1",
                mark
                  ? mark.correct
                    ? "ring-emerald-500/40"
                    : "ring-destructive/40"
                  : "ring-foreground/10",
              )}
            >
              <div className="flex items-start gap-3">
                <span className="text-muted-foreground mt-0.5 text-sm tabular-nums">
                  {i + 1}.
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{q.text}</p>
                  {multi(q) && !response && (
                    <p className="text-muted-foreground mt-1 text-xs">
                      Choose every answer that applies.
                    </p>
                  )}

                  <div className="mt-3 space-y-2">
                    {q.options.map((o) => {
                      const picked = chosen.includes(o.id);
                      const isRight = mark?.correctOptionIds.includes(o.id);
                      const wrongPick = Boolean(mark) && picked && !isRight;
                      return (
                        <button
                          key={o.id}
                          type="button"
                          onClick={() => choose(q, o.id)}
                          disabled={Boolean(response)}
                          className={cn(
                            "flex w-full items-start gap-2.5 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                            !response && "hover:border-primary/50",
                            !response && picked && "border-primary bg-primary/5",
                            !response && !picked && "border-border",
                            // After marking, the key is shown: the right
                            // answer always, and their own wrong pick called
                            // out — a result page that only says "6/10" does
                            // not teach anybody anything.
                            response && isRight && "border-emerald-500/50 bg-emerald-500/5",
                            response && wrongPick && "border-destructive/50 bg-destructive/5",
                            response && !isRight && !wrongPick && "border-border opacity-70",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 grid size-4 shrink-0 place-items-center rounded-full border",
                              picked && !response && "border-primary bg-primary text-primary-foreground",
                              response && isRight && "border-emerald-600 bg-emerald-600 text-white",
                              response && wrongPick && "border-destructive bg-destructive text-white",
                            )}
                          >
                            {response && isRight && <Check className="size-2.5" />}
                            {response && wrongPick && <X className="size-2.5" />}
                            {!response && picked && <Check className="size-2.5" />}
                          </span>
                          <span className="min-w-0 flex-1">{o.text}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                {mark && (
                  <span className="shrink-0">
                    {mark.correct ? (
                      <CheckCircle2 className="size-5 text-emerald-600" />
                    ) : (
                      <XCircle className="text-destructive size-5" />
                    )}
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ol>

      {!response && (
        <div className="bg-card ring-foreground/10 sticky bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-xl p-4 shadow-lg ring-1">
          <span className="text-muted-foreground text-sm">
            {answered} of {quiz.questions.length} answered
          </span>
          <Button onClick={() => void submit()} disabled={submitting || answered === 0}>
            {submitting && <Loader2 className="size-4 animate-spin" />}
            Submit and see my score
          </Button>
        </div>
      )}
    </div>
  );
}

/** The score, and the one thing to do next. */
function Scorecard({
  response,
  signedIn,
  registeredLimit,
  freeLimit,
}: {
  response: SubmitResponse;
  signedIn: boolean;
  registeredLimit: number;
  freeLimit: number;
}) {
  const { result, next, used, limit } = response;
  const left = Math.max(0, limit - used);

  return (
    <div
      className={cn(
        "rounded-xl border p-6",
        result.passed
          ? "border-emerald-500/30 bg-emerald-500/5"
          : "border-amber-500/30 bg-amber-500/5",
      )}
    >
      <div className="flex flex-wrap items-center gap-4">
        <Trophy
          className={cn(
            "size-8",
            result.passed ? "text-emerald-600" : "text-amber-600",
          )}
        />
        <div>
          <p className="text-2xl font-semibold tabular-nums">
            {result.percent}%
          </p>
          <p className="text-muted-foreground text-sm tabular-nums">
            {result.score} of {result.maxScore} marks ·{" "}
            {result.passed
              ? "passed"
              : `${result.passingScore}% needed to pass`}
          </p>
        </div>
      </div>

      <div className="mt-5 border-t pt-4">
        {next === "MORE" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">
              {left} more free quiz{left === 1 ? "" : "zes"} to go.
            </p>
            <Button
              variant="outline"
              nativeButton={false}
              render={<Link href="/quizzes" title="Take another free quiz" />}
            >
              Take another <ArrowRight className="size-4" />
            </Button>
          </div>
        ) : next === "REGISTER" ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">That was your free quiz.</p>
              <p className="text-muted-foreground text-sm">
                A free account opens {registeredLimit - freeLimit} more and
                keeps your scores.
              </p>
            </div>
            <Button nativeButton={false} render={<Link href="/register" title="Create a free account" />}>
              Create a free account <ArrowRight className="size-4" />
            </Button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-medium">
                {signedIn ? "You've used all your free quizzes." : "No quizzes left."}
              </p>
              <p className="text-muted-foreground text-sm">
                The full question bank and mock exams come with the course.
              </p>
            </div>
            <Button nativeButton={false} render={<Link href="/courses" title="Browse courses" />}>
              Browse courses <ArrowRight className="size-4" />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

