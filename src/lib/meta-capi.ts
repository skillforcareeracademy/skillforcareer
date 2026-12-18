import { createHash } from "node:crypto";

/**
 * Meta Conversions API — the outbound half of the ad integration: the academy's
 * own server telling Meta when a conversion happened (a lead, a sign-up, a
 * payment), so Meta can optimise ad delivery and measure return without relying
 * on the browser Pixel alone.
 *
 * These are the pure helpers — hashing and the one `fetch` to the Graph API. The
 * credentials (Pixel id, CAPI token, graph version) are resolved by
 * {@link import("@/server/services/ad-config-service")} and passed in, exactly
 * as the inbound lead helpers in {@link import("./ad-leads")} take them.
 *
 * Meta requires every piece of personal data (email, phone, name) to arrive
 * SHA-256 hashed and normalised; the non-personal match keys (the `_fbp` / `_fbc`
 * cookies, IP, user agent) travel in the clear. Match quality rises with each
 * key present, so we send whatever we have and omit the rest.
 */

const sha256 = (value: string): string =>
  createHash("sha256").update(value).digest("hex");

/** Lower-case and trim, then hash. Empty in, empty out (so the key is dropped). */
export function hashEmail(email: string | null | undefined): string | undefined {
  const v = (email ?? "").trim().toLowerCase();
  return v ? sha256(v) : undefined;
}

/**
 * Digits only, with a country code. A bare ten-digit Indian number is given its
 * 91 so the hash matches the one Meta computes from the same number entered on
 * the ad platform; anything already carrying a country code is left as it is.
 */
export function hashPhone(phone: string | null | undefined): string | undefined {
  let digits = (phone ?? "").replace(/\D/g, "");
  if (!digits) return undefined;
  if (digits.length === 10) digits = `91${digits}`;
  // A leading 0 before a 10-digit number is the domestic trunk prefix, not a
  // country code — drop it and add 91.
  else if (digits.length === 11 && digits.startsWith("0")) digits = `91${digits.slice(1)}`;
  return sha256(digits);
}

/** First/last name: lower-case, trimmed, hashed. */
export function hashName(name: string | null | undefined): string | undefined {
  const v = (name ?? "").trim().toLowerCase();
  return v ? sha256(v) : undefined;
}

/** The raw, un-hashed identifiers a conversion can carry. */
export interface MetaUserFields {
  email?: string | null;
  phone?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  /** The academy's own user id — a stable, non-PII match key (hashed). */
  externalId?: string | null;
  /** From the browser Pixel's cookies, passed through un-hashed. */
  fbp?: string | null;
  fbc?: string | null;
  clientIp?: string | null;
  userAgent?: string | null;
}

/** Meta's `user_data` shape: hashed PII plus the clear-text match keys. */
export interface MetaUserData {
  em?: string;
  ph?: string;
  fn?: string;
  ln?: string;
  external_id?: string;
  fbp?: string;
  fbc?: string;
  client_ip_address?: string;
  client_user_agent?: string;
}

/** Hash the personal fields, keep the match keys, and drop whatever is empty. */
export function buildUserData(f: MetaUserFields): MetaUserData {
  const data: MetaUserData = {};
  const em = hashEmail(f.email);
  if (em) data.em = em;
  const ph = hashPhone(f.phone);
  if (ph) data.ph = ph;
  const fn = hashName(f.firstName);
  if (fn) data.fn = fn;
  const ln = hashName(f.lastName);
  if (ln) data.ln = ln;
  if (f.externalId) data.external_id = sha256(String(f.externalId).trim().toLowerCase());
  if (f.fbp) data.fbp = f.fbp;
  if (f.fbc) data.fbc = f.fbc;
  if (f.clientIp) data.client_ip_address = f.clientIp;
  if (f.userAgent) data.client_user_agent = f.userAgent;
  return data;
}

export interface CapiCustomData {
  value?: number;
  currency?: string;
  content_name?: string;
  content_category?: string;
  content_ids?: string[];
  [key: string]: unknown;
}

export interface CapiEvent {
  /** "Lead", "CompleteRegistration", "Purchase", "ViewContent", … */
  eventName: string;
  /** Shared with the browser Pixel so Meta dedups the two reports as one. */
  eventId: string;
  /** Seconds since the epoch. Defaults to now. */
  eventTime?: number;
  /** "website" for a browser-driven event, "system_generated" for a backend one. */
  actionSource?: "website" | "system_generated" | "app" | "phone_call" | "chat";
  eventSourceUrl?: string;
  userData: MetaUserData;
  customData?: CapiCustomData;
}

export interface CapiResult {
  ok: boolean;
  status: number;
  /** Meta's count of events received, when it answers. */
  received?: number;
  error?: string;
}

/**
 * POST a batch of events to the Pixel's Conversions API. Returns a result rather
 * than throwing, because a conversion is a side effect of something that already
 * succeeded (the lead is saved, the payment is taken) — a Meta outage must never
 * turn into a failed checkout. The caller logs and moves on.
 */
export async function sendCapiEvents(
  pixelId: string,
  token: string,
  graphVersion: string,
  events: CapiEvent[],
  testEventCode?: string,
): Promise<CapiResult> {
  if (!pixelId || !token) return { ok: false, status: 0, error: "not configured" };
  if (events.length === 0) return { ok: true, status: 0, received: 0 };

  const url = `https://graph.facebook.com/${graphVersion}/${encodeURIComponent(pixelId)}/events`;
  const body: Record<string, unknown> = {
    data: events.map((e) => ({
      event_name: e.eventName,
      event_time: e.eventTime ?? Math.floor(Date.now() / 1000),
      event_id: e.eventId,
      action_source: e.actionSource ?? "website",
      ...(e.eventSourceUrl ? { event_source_url: e.eventSourceUrl } : {}),
      user_data: e.userData,
      ...(e.customData ? { custom_data: e.customData } : {}),
    })),
    access_token: token,
  };
  if (testEventCode) body.test_event_code = testEventCode;

  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
    const json = (await res.json().catch(() => ({}))) as {
      events_received?: number;
      error?: { message?: string };
    };
    if (!res.ok) {
      return { ok: false, status: res.status, error: json.error?.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status, received: json.events_received };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.message : "network error" };
  }
}
