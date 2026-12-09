// The taster quizzes on the public site.
//
// "And also website pr bahar ek quiz ka page banne ka system hai kya??? Mai
// chahta hu ek quiz free bahar koi bhi attempt kr ske. Bina login ke."
//
// Everything here is reachable by a stranger, so it is deliberately narrow.
// It reads only quizzes that are BOTH published and marked public, it never
// sends an answer key to the browser, and it writes nothing about the person
// taking the quiz — an anonymous attempt leaves no row behind. Scoring
// happens here, on submitted answers, and the correct answers travel back
// only afterwards.

import "server-only";
import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api/errors";

export interface PublicQuizCard {
  id: string;
  title: string;
  description: string | null;
  questions: number;
  minutes: number | null;
  difficulty: string;
  course: string | null;
}

/** The quizzes offered on /quizzes. */
export async function listPublicQuizzes(): Promise<PublicQuizCard[]> {
  const rows = await prisma.quiz.findMany({
    where: { isPublic: true, isPublished: true },
    orderBy: [{ sequence: "asc" }, { createdAt: "desc" }],
    take: 60,
    select: {
      id: true,
      title: true,
      description: true,
      timeLimitMinutes: true,
      difficulty: true,
      course: { select: { title: true } },
      _count: { select: { questions: true } },
    },
  });

  return rows
    // A quiz with no questions would be a dead end for a stranger.
    .filter((q) => q._count.questions > 0)
    .map((q) => ({
      id: q.id,
      title: q.title,
      description: q.description,
      questions: q._count.questions,
      minutes: q.timeLimitMinutes,
      difficulty: q.difficulty,
      course: q.course?.title ?? null,
    }));
}

export interface PublicQuestion {
  id: string;
  text: string;
  type: string;
  points: number;
  /** No `isCorrect` — the key stays on the server until the quiz is marked. */
  options: { id: string; text: string }[];
}

export interface PublicQuiz {
  id: string;
  title: string;
  description: string | null;
  minutes: number | null;
  totalPoints: number;
  questions: PublicQuestion[];
}

/** One taster quiz, as a stranger may see it. */
export async function getPublicQuiz(id: string): Promise<PublicQuiz | null> {
  const quiz = await prisma.quiz.findFirst({
    where: { id, isPublic: true, isPublished: true },
    select: {
      id: true,
      title: true,
      description: true,
      timeLimitMinutes: true,
      questions: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          text: true,
          type: true,
          points: true,
          options: {
            orderBy: { order: "asc" },
            select: { id: true, text: true },
          },
        },
      },
    },
  });
  if (!quiz || quiz.questions.length === 0) return null;

  return {
    id: quiz.id,
    title: quiz.title,
    description: quiz.description,
    minutes: quiz.timeLimitMinutes,
    totalPoints: quiz.questions.reduce((sum, q) => sum + q.points, 0),
    questions: quiz.questions,
  };
}

export interface MarkedQuestion {
  questionId: string;
  correct: boolean;
  /** The option ids that were right, so the result page can show them. */
  correctOptionIds: string[];
  chosenOptionIds: string[];
  points: number;
  earned: number;
}

export interface PublicResult {
  quizId: string;
  title: string;
  score: number;
  maxScore: number;
  percent: number;
  passed: boolean;
  passingScore: number;
  questions: MarkedQuestion[];
}

/**
 * Mark a set of answers.
 *
 * Choice questions only, and all-or-nothing: every correct option chosen and
 * no wrong one. Written answers are not marked here — a taster quiz that
 * cannot tell a stranger their score on the spot is not doing its job, so
 * those questions are skipped rather than guessed at, and they do not count
 * towards the total either.
 */
export async function markPublicAttempt(
  quizId: string,
  answers: Record<string, string[]>,
): Promise<PublicResult> {
  const quiz = await prisma.quiz.findFirst({
    where: { id: quizId, isPublic: true, isPublished: true },
    select: {
      id: true,
      title: true,
      passingScore: true,
      questions: {
        orderBy: { order: "asc" },
        select: {
          id: true,
          type: true,
          points: true,
          options: { select: { id: true, isCorrect: true } },
        },
      },
    },
  });
  if (!quiz) throw AppError.notFound("That quiz isn't available.");

  const marked: MarkedQuestion[] = [];
  let score = 0;
  let maxScore = 0;

  for (const q of quiz.questions) {
    const correctIds = q.options.filter((o) => o.isCorrect).map((o) => o.id);
    // Nothing to mark against: skip it, and leave it out of the total so the
    // percentage is not quietly deflated by a question nobody could win.
    if (correctIds.length === 0) continue;

    const chosen = (answers[q.id] ?? []).filter((id) =>
      q.options.some((o) => o.id === id),
    );
    const correct =
      chosen.length === correctIds.length &&
      correctIds.every((id) => chosen.includes(id));

    maxScore += q.points;
    if (correct) score += q.points;

    marked.push({
      questionId: q.id,
      correct,
      correctOptionIds: correctIds,
      chosenOptionIds: chosen,
      points: q.points,
      earned: correct ? q.points : 0,
    });
  }

  const percent = maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0;

  return {
    quizId: quiz.id,
    title: quiz.title,
    score,
    maxScore,
    percent,
    passed: percent >= quiz.passingScore,
    passingScore: quiz.passingScore,
    questions: marked,
  };
}

/** Something to point at from the end of a taster quiz. */
export async function suggestedCourses(limit = 3) {
  return prisma.course.findMany({
    where: { status: "PUBLISHED" },
    orderBy: [{ enrollmentCount: "desc" }],
    take: limit,
    select: { id: true, slug: true, title: true, thumbnailUrl: true, price: true },
  });
}
