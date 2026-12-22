/**
 * Fills in the SEO attributes on admin-written HTML (blog bodies, course
 * descriptions, legal pages) before it is rendered.
 *
 * The rich-text editor doesn't ask for a title on links or pictures, and SEO
 * audits flag every `<a>` without a `title` and every `<img>` without `alt` /
 * `title`. Rather than make the academy fill those in by hand, each one gets a
 * sensible value from what's already there: a link's own text, an image's alt,
 * or — failing that — the page it sits on (`fallback`). Attributes an admin did
 * write are left exactly as they are. Runs on the server, so the HTML a crawler
 * receives already carries them.
 */
export function withSeoAttributes(html: string, fallback: string): string {
  if (!html) return html;

  const withImages = html.replace(/<img\b([^>]*?)(\/?)>/gi, (_tag, attrs: string, slash: string) => {
    const alt = attr(attrs, "alt") || fallback;
    const title = attr(attrs, "title") || alt;
    let next = setAttr(attrs, "alt", alt);
    next = setAttr(next, "title", title);
    return `<img${next}${slash}>`;
  });

  return withImages.replace(
    /<a\b([^>]*)>([\s\S]*?)<\/a>/gi,
    (tag, attrs: string, inner: string) => {
      if (attr(attrs, "title")) return tag;
      const label =
        textOf(inner) || attr(inner, "alt") || attr(attrs, "href") || fallback;
      return `<a${setAttr(attrs, "title", label)}>${inner}</a>`;
    },
  );
}

/** The (trimmed) value of `name` in an attribute string, or "" if absent/empty. */
function attr(attrs: string, name: string): string {
  const m = attrs.match(new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, "i"));
  return (m?.[1] ?? m?.[2] ?? m?.[3] ?? "").trim();
}

/** Sets `name` on an attribute string, replacing an existing (empty) value. */
function setAttr(attrs: string, name: string, value: string): string {
  const escaped = escapeAttr(value);
  const re = new RegExp(`\\s${name}\\s*=\\s*(?:"[^"]*"|'[^']*'|[^\\s>]+)`, "i");
  if (re.test(attrs)) return attrs.replace(re, ` ${name}="${escaped}"`);
  // A bare `alt` with no value counts as empty too.
  const bare = new RegExp(`\\s${name}(?=[\\s/]|$)`, "i");
  if (bare.test(attrs)) return attrs.replace(bare, ` ${name}="${escaped}"`);
  return `${attrs.replace(/\s+$/, "")} ${name}="${escaped}"`;
}

/** Visible text of an HTML fragment, entities left as written. */
function textOf(fragment: string): string {
  return fragment
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeAttr(value: string): string {
  // `&` already in the value is an entity copied from the HTML — keep it.
  return value.replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
