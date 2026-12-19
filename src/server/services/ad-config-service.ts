import { prisma } from "@/lib/prisma";
import { env } from "@/lib/env";
import { cached, clearMemo } from "./memo";
import { checkMetaToken, subscribePageToLeadgen } from "@/lib/ad-leads";

/**
 * The academy's ad-platform connection settings.
 *
 * The client wanted to connect Facebook/Google from inside the panel ("ad me
 * kaise connect krein, edit ka option nhi aa rha") instead of sending us the
 * keys. Those keys live in a single `AdConfig` row; anything set there overrides
 * the matching env var, and a blank field falls back to env, so a deployment
 * already wired through the server config keeps working untouched.
 *
 * The secrets never leave the server: the admin screen is fed {@link adConfigStatus},
 * which says only whether each one is set — never the value itself.
 */

const SINGLETON = "default";

export interface MetaConfig {
  appId: string;
  appSecret: string;
  pageId: string;
  pageToken: string;
  verifyToken: string;
  graphVersion: string;
  /** Conversions API + browser Pixel. */
  pixelId: string;
  capiToken: string;
  testEventCode: string;
}

export interface GoogleConfig {
  leadsKey: string;
}

async function readRow() {
  try {
    return await prisma.adConfig.findUnique({ where: { id: SINGLETON } });
  } catch {
    // The table may not exist yet on a database migrated a step behind the
    // code; fall back to env rather than crash the webhooks or the Ads page.
    return null;
  }
}

/** The effective Meta config — DB first, env as fallback. */
export async function getMetaConfig(): Promise<MetaConfig> {
  const r = await readRow();
  return {
    appId: r?.metaAppId || "",
    appSecret: r?.metaAppSecret || env.META_APP_SECRET || "",
    pageId: r?.metaPageId || "",
    pageToken: r?.metaPageToken || env.META_PAGE_ACCESS_TOKEN || "",
    verifyToken: r?.metaVerifyToken || env.META_VERIFY_TOKEN || "",
    graphVersion: env.META_GRAPH_VERSION || "v21.0",
    pixelId: r?.metaPixelId || env.META_PIXEL_ID || "",
    capiToken: r?.metaCapiToken || env.META_CAPI_TOKEN || "",
    testEventCode: r?.metaTestEventCode || env.META_TEST_EVENT_CODE || "",
  };
}

const PIXEL_MEMO = "meta-pixel-id";

/**
 * Just the browser Pixel id, for the public root layout — which runs on every
 * page. Memoised for five minutes so the far-off AdConfig row is not read on
 * every visit (the same reasoning as the tracking IDs), and dropped on save.
 * Validated to a plain numeric id because it is interpolated into a script tag.
 */
export const getPublicMetaPixelId = (): Promise<string> =>
  cached(PIXEL_MEMO, 300_000, async () => {
    try {
      const cfg = await getMetaConfig();
      return /^\d{5,}$/.test(cfg.pixelId) ? cfg.pixelId : "";
    } catch {
      return "";
    }
  });

/** The effective Google config — DB first, env as fallback. */
export async function getGoogleConfig(): Promise<GoogleConfig> {
  const r = await readRow();
  return { leadsKey: r?.googleLeadsKey || env.GOOGLE_LEADS_KEY || "" };
}

/** Meta capture is live once we can both verify the signature and read a lead. */
export function metaReady(c: MetaConfig): boolean {
  return Boolean(c.appSecret && c.pageToken);
}

/**
 * The Conversions API is live once we have a Pixel to attribute events to and a
 * token to send them with. Independent of lead capture — a client can run
 * conversions without ever wiring the lead webhook, and vice versa.
 */
export function capiReady(c: MetaConfig): boolean {
  return Boolean(c.pixelId && c.capiToken);
}

/** Google capture is live once the shared key is set. */
export function googleReady(c: GoogleConfig): boolean {
  return Boolean(c.leadsKey);
}

/**
 * What the admin screen is allowed to see: the non-secret fields in full, and
 * for each secret only whether it is set and whether it is coming from env (so
 * the UI can say "set on the server" rather than offer to overwrite it blindly).
 */
export interface AdConfigStatus {
  meta: {
    appId: string;
    pageId: string;
    verifyToken: string;
    hasAppSecret: boolean;
    hasPageToken: boolean;
    connected: boolean;
    /** A field is still coming from env — there is no DB row, or it is blank. */
    fromEnv: boolean;
    /** Conversions API + Pixel. */
    pixelId: string;
    testEventCode: string;
    hasCapiToken: boolean;
    capiConnected: boolean;
  };
  google: {
    hasKey: boolean;
    connected: boolean;
    fromEnv: boolean;
  };
}

export async function adConfigStatus(): Promise<AdConfigStatus> {
  const r = await readRow();
  const meta = await getMetaConfig();
  const google = await getGoogleConfig();
  return {
    meta: {
      appId: r?.metaAppId || "",
      pageId: r?.metaPageId || "",
      verifyToken: meta.verifyToken,
      hasAppSecret: Boolean(meta.appSecret),
      hasPageToken: Boolean(meta.pageToken),
      connected: metaReady(meta),
      fromEnv: Boolean(!r?.metaAppSecret && env.META_APP_SECRET),
      pixelId: meta.pixelId,
      testEventCode: meta.testEventCode,
      hasCapiToken: Boolean(meta.capiToken),
      capiConnected: capiReady(meta),
    },
    google: {
      hasKey: Boolean(google.leadsKey),
      connected: googleReady(google),
      fromEnv: Boolean(!r?.googleLeadsKey && env.GOOGLE_LEADS_KEY),
    },
  };
}

/**
 * The fields the Ads form can save. A field left `undefined` is kept as-is; an
 * empty string clears it (so an admin can disconnect). The form sends a secret
 * only when the admin actually types a new one, so a blank secret never wipes a
 * working connection by accident.
 */
export interface AdConfigInput {
  metaAppId?: string;
  metaAppSecret?: string;
  metaPageId?: string;
  metaPageToken?: string;
  metaVerifyToken?: string;
  metaPixelId?: string;
  metaCapiToken?: string;
  metaTestEventCode?: string;
  googleLeadsKey?: string;
}

export interface MetaLeadSetup {
  tokenOk: boolean;
  pageName?: string;
  subscribed: boolean;
  message: string;
}

/**
 * After the Meta keys are saved, prove the lead pipe actually works end to end:
 * the Page Access Token is alive (the usual culprit is one that silently
 * expired), and the Page is subscribed to this app's `leadgen` webhook (the step
 * that saving keys here does NOT do, and that Meta needs before it will ever call
 * the webhook). Returns a message the Ads screen shows the admin.
 */
export async function verifyMetaLeadSetup(): Promise<MetaLeadSetup> {
  const cfg = await getMetaConfig();
  if (!cfg.pageToken || !cfg.pageId) {
    return {
      tokenOk: false,
      subscribed: false,
      message: "Add the Page ID and a Page Access Token to start receiving leads.",
    };
  }
  const token = await checkMetaToken(cfg);
  if (!token.ok) {
    return {
      tokenOk: false,
      subscribed: false,
      message: `Page token not working: ${token.error} — generate a long-lived Page token (Meta's default ones expire in about an hour) and paste it again.`,
    };
  }
  const sub = await subscribePageToLeadgen(cfg);
  // The commonest subscribe failure (#200 "insufficient administrative
  // permission") is a token that is missing the pages_manage_metadata scope, or a
  // user who isn't a full admin on the Page — so say exactly that.
  const permissionProblem =
    !sub.ok &&
    /#?200|administrative permission|manage_metadata/i.test(sub.error ?? "");
  return {
    tokenOk: true,
    pageName: token.pageName,
    subscribed: sub.ok,
    message: sub.ok
      ? `Connected to “${token.pageName}” and subscribed to the lead webhook — new ad leads now arrive on their own.`
      : permissionProblem
        ? `Token is valid (“${token.pageName}”), but it can't subscribe the Page to leads: ${sub.error} Fix: regenerate the token with the pages_manage_metadata permission added, and make sure the user/system-user is an Admin on the Page. (Or subscribe the Page to “leadgen” once in your Meta app's Webhooks settings.)`
        : `Token is valid (“${token.pageName}”), but subscribing the Page to leads failed: ${sub.error}`,
  };
}

export async function setAdConfig(
  input: AdConfigInput,
  updatedBy?: string,
): Promise<void> {
  const data: Record<string, string | null> = {};
  const assign = (key: keyof AdConfigInput) => {
    const v = input[key];
    if (v !== undefined) data[key] = v.trim() === "" ? null : v.trim();
  };
  assign("metaAppId");
  assign("metaAppSecret");
  assign("metaPageId");
  assign("metaPageToken");
  assign("metaVerifyToken");
  assign("metaPixelId");
  assign("metaCapiToken");
  assign("metaTestEventCode");
  assign("googleLeadsKey");

  await prisma.adConfig.upsert({
    where: { id: SINGLETON },
    create: { id: SINGLETON, ...data, updatedBy: updatedBy ?? null },
    update: { ...data, updatedBy: updatedBy ?? null },
  });
  // A new Pixel id must be live on the next page view, not a memo-TTL later.
  clearMemo(PIXEL_MEMO);
}
