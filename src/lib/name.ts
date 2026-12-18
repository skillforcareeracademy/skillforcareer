/**
 * Split a single "full name" field into a first and last name.
 *
 * The academy collects one name box, but Meta's match quality improves when the
 * first and last names arrive separately. The first word is the first name; the
 * rest, if any, is the last name. A one-word name has no last name.
 */
export function splitName(full: string | null | undefined): {
  first: string;
  last: string;
} {
  const parts = (full ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { first: "", last: "" };
  const [first, ...rest] = parts;
  return { first, last: rest.join(" ") };
}
