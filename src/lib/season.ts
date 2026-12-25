/**
 * Festive season by today's date in India: Christmas until 26 Dec, New Year from
 * 27 Dec to 4 Jan, nothing otherwise — so the site switches over and switches off
 * by itself. SEASON_OVERRIDE=christmas|newyear|off forces one (for previews).
 */
export type Season = "christmas" | "newyear" | null;

export function currentSeason(now = new Date()): Season {
  const o = process.env.SEASON_OVERRIDE;
  if (o === "christmas" || o === "newyear") return o;
  if (o === "off") return null;
  const ist = new Date(now.getTime() + 330 * 60_000); // UTC → IST
  const m = ist.getUTCMonth() + 1;
  const d = ist.getUTCDate();
  if (m === 12 && d <= 26) return "christmas";
  if ((m === 12 && d >= 27) || (m === 1 && d <= 4)) return "newyear";
  return null;
}

/** The year being welcomed: next year while still in December. */
export function newYearNumber(now = new Date()): number {
  const ist = new Date(now.getTime() + 330 * 60_000);
  return ist.getUTCMonth() === 11 ? ist.getUTCFullYear() + 1 : ist.getUTCFullYear();
}
