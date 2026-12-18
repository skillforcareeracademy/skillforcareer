import "server-only";
import { randomUUID } from "node:crypto";
import { getMetaConfig, capiReady } from "./ad-config-service";
import {
  sendCapiEvents,
  buildUserData,
  type MetaUserFields,
  type CapiCustomData,
  type CapiEvent,
} from "@/lib/meta-capi";
import { logger } from "@/lib/logger";

/**
 * Sending conversions to Meta — the one place the rest of the app calls when a
 * lead, a registration or a payment happens. Everything here is best-effort and
 * never throws into the caller: a conversion is reported *after* the real thing
 * already succeeded, so a Meta outage must not fail a sign-up or a checkout.
 *
 * The call sites fire these without awaiting (`void trackLead(...)`); the VPS
 * runs a long-lived Node process, so the request finishes while the event is
 * still in flight. Each event carries an `eventId` the browser Pixel reuses, so
 * Meta folds the server report and the browser report into one (deduplication).
 */

/** A fresh id to tie one server event to its browser-Pixel twin. */
export function newEventId(): string {
  return randomUUID();
}

/**
 * The browser-side match keys and page, pulled from the incoming request. Safe
 * to call at any route or server action that has the `Request`; deeper services
 * without one simply pass `undefined` and we send the hashed PII alone.
 */
export interface EventContext {
  fbp?: string;
  fbc?: string;
  clientIp?: string;
  userAgent?: string;
  sourceUrl?: string;
}

export function eventContextFromRequest(req: Request): EventContext {
  const h = req.headers;
  const cookies = parseCookies(h.get("cookie"));
  // Behind Cloudflare/nginx the real client IP is the first X-Forwarded-For hop
  // (the app is handed it as X-Real-IP too); fall back through the usual names.
  const fwd = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip =
    h.get("cf-connecting-ip") || fwd || h.get("x-real-ip") || undefined;
  // _fbc may not be a cookie yet on the first hit from an ad — rebuild it from
  // the fbclid in the URL, which is exactly what the Pixel would have stored.
  let fbc = cookies._fbc;
  const url = safeUrl(h.get("referer") || undefined);
  const fbclid = url?.searchParams.get("fbclid");
  if (!fbc && fbclid) fbc = `fb.1.${Date.now()}.${fbclid}`;
  return {
    fbp: cookies._fbp,
    fbc,
    clientIp: ip || undefined,
    userAgent: h.get("user-agent") || undefined,
    sourceUrl: url ? `${url.origin}${url.pathname}` : undefined,
  };
}

function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function safeUrl(value: string | undefined): URL | null {
  if (!value) return null;
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

interface TrackInput {
  /** Pass the id you also hand the browser Pixel; omit to mint a fresh one. */
  eventId?: string;
  user: MetaUserFields;
  context?: EventContext;
  customData?: CapiCustomData;
  /** A backend-confirmed event (payment captured, webhook lead) isn't "website". */
  actionSource?: CapiEvent["actionSource"];
}

/**
 * The single engine. Resolves config once, and if the Conversions API isn't
 * wired yet (no Pixel id or token) returns quietly — the whole integration is
 * inert until the client connects it, exactly like the lead webhooks.
 */
async function track(eventName: string, input: TrackInput): Promise<void> {
  try {
    const cfg = await getMetaConfig();
    if (!capiReady(cfg)) return;

    const ctx = input.context;
    const event: CapiEvent = {
      eventName,
      eventId: input.eventId ?? newEventId(),
      actionSource: input.actionSource ?? "website",
      eventSourceUrl: ctx?.sourceUrl,
      userData: buildUserData({
        ...input.user,
        fbp: input.user.fbp ?? ctx?.fbp,
        fbc: input.user.fbc ?? ctx?.fbc,
        clientIp: input.user.clientIp ?? ctx?.clientIp,
        userAgent: input.user.userAgent ?? ctx?.userAgent,
      }),
      customData: input.customData,
    };

    const res = await sendCapiEvents(
      cfg.pixelId,
      cfg.capiToken,
      cfg.graphVersion,
      [event],
      cfg.testEventCode || undefined,
    );
    if (res.ok) {
      logger.info("meta.capi.sent", { event: eventName, received: res.received });
    } else {
      logger.warn("meta.capi.failed", { event: eventName, status: res.status, error: res.error });
    }
  } catch (err) {
    logger.warn("meta.capi.error", {
      event: eventName,
      error: err instanceof Error ? err.message : String(err),
    });
  }
}

/** Someone became a lead — a website enquiry or an ad lead landing in the CRM. */
export function trackLead(input: TrackInput): void {
  void track("Lead", input);
}

/** Someone completed sign-up. */
export function trackCompleteRegistration(input: TrackInput): void {
  void track("CompleteRegistration", input);
}

/** A payment was captured. `value`/`currency` belong in `customData`. */
export function trackPurchase(
  input: TrackInput & { customData: CapiCustomData & { value: number } },
): void {
  void track("Purchase", input);
}

/** Someone viewed a course or similar piece of content. */
export function trackViewContent(input: TrackInput): void {
  void track("ViewContent", input);
}
