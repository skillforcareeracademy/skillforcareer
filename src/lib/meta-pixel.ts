/**
 * Browser-side helper for the Meta Pixel. The base code is injected once by
 * {@link import("@/components/shared/site-meta-pixel").SiteMetaPixel}; this fires
 * the individual conversion events from the forms that already know they
 * succeeded.
 *
 * Every conversion passes the `eventId` the server used for the same action, so
 * Meta folds the Pixel report and the Conversions-API report into one event
 * (deduplication) rather than counting the conversion twice.
 */

type Fbq = (...args: unknown[]) => void;

function fbq(): Fbq | null {
  if (typeof window === "undefined") return null;
  const fn = (window as unknown as { fbq?: Fbq }).fbq;
  return typeof fn === "function" ? fn : null;
}

/** Fire a standard Pixel event, deduped against the server by `eventId`. */
export function metaPixelTrack(
  event: string,
  data?: Record<string, unknown>,
  eventId?: string,
): void {
  const f = fbq();
  if (!f) return;
  f("track", event, data ?? {}, eventId ? { eventID: eventId } : undefined);
}
