import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * How many taster quizzes a visitor gets, and the cookie that remembers.
 *
 * "Ek quiz free bahar koi bhi attempt kr ske. Bina login ke. Phir 2 quiz aur
 * krni hain to phir wo student registration kare. Uske baad use acha lgta hai
 * to course enroll kr skta hai."
 *
 * So the funnel has three steps and two walls:
 *
 *   1 quiz   → anybody, signed out
 *   3 quizzes → once they have registered   (the first one counts)
 *   then      → enrol
 *
 * This is a lead magnet, not a paywall. Somebody who clears their cookies
 * gets another free go, and that is fine — the point is to interest a
 * stranger, not to defend a boundary. The cookie is signed all the same, so
 * the count cannot be edited in devtools to skip the registration wall, which
 * is the one that actually matters to the academy.
 */

export const TASTER_COOKIE = "sfc_taster";

/** Without an account. */
export const FREE_QUIZZES = 1;
/** With one, before enrolling. The free one is included. */
export const REGISTERED_QUIZZES = 3;

export interface TasterState {
  /** Quiz ids already completed, oldest first. */
  done: string[];
}

function secret(): string {
  // Shares the app's signing key; this cookie is not a credential and never
  // identifies anybody, it only counts.
  const value = process.env.JWT_ACCESS_SECRET;
  if (!value) throw new Error("Missing JWT_ACCESS_SECRET");
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

/** `<base64url payload>.<signature>` */
export function encodeTaster(state: TasterState): string {
  // Only the ids, capped — a cookie is not a history, and an unbounded list
  // would grow until the browser refused to send it.
  const payload = Buffer.from(
    JSON.stringify({ d: state.done.slice(-20) }),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function decodeTaster(raw: string | undefined): TasterState {
  const empty: TasterState = { done: [] };
  if (!raw) return empty;

  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return empty;
  const payload = raw.slice(0, dot);
  const given = raw.slice(dot + 1);

  // Constant-time, and length-checked first because timingSafeEqual throws on
  // a length mismatch rather than returning false.
  const expected = sign(payload);
  if (given.length !== expected.length) return empty;
  if (!timingSafeEqual(Buffer.from(given), Buffer.from(expected))) return empty;

  try {
    const parsed = JSON.parse(Buffer.from(payload, "base64url").toString());
    const done = Array.isArray(parsed?.d)
      ? parsed.d.filter((x: unknown): x is string => typeof x === "string")
      : [];
    return { done };
  } catch {
    return empty;
  }
}

export interface Allowance {
  /** Taster quizzes finished so far. */
  used: number;
  /** How many this visitor may finish in total, as things stand. */
  limit: number;
  /** False once they have used them all. */
  canTake: boolean;
  /** What to do about it when they cannot. */
  wall: "REGISTER" | "ENROL" | null;
}

/**
 * What this visitor is allowed to do next.
 *
 * `alreadyDone` matters: re-opening a quiz they have already finished is not
 * a new attempt and must not be refused, or the result page becomes
 * unreachable the moment they refresh it.
 */
export function allowanceFor(
  state: TasterState,
  signedIn: boolean,
  quizId?: string,
): Allowance {
  const used = state.done.length;
  const limit = signedIn ? REGISTERED_QUIZZES : FREE_QUIZZES;
  const repeat = quizId ? state.done.includes(quizId) : false;
  const canTake = repeat || used < limit;

  return {
    used,
    limit,
    canTake,
    wall: canTake ? null : signedIn ? "ENROL" : "REGISTER",
  };
}
