import { z } from "zod";

/**
 * Type-safe, validated access to environment variables.
 *
 * Server code should import `env` from here rather than reading
 * `process.env.*` directly, so a missing/invalid variable fails fast at
 * startup with a clear message instead of surfacing as an obscure runtime bug.
 *
 * Only `NEXT_PUBLIC_*` values are safe to read on the client.
 */

const serverSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  BOOTSTRAP_DATABASE_URL: z.string().optional(),

  JWT_ACCESS_SECRET: z.string().min(16, "JWT_ACCESS_SECRET is too short"),
  JWT_REFRESH_SECRET: z.string().min(16, "JWT_REFRESH_SECRET is too short"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),

  OTP_LENGTH: z.coerce.number().int().min(4).max(8).default(6),
  OTP_EXPIRY_MINUTES: z.coerce.number().int().positive().default(10),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),

  SMTP_HOST: z.string().default("smtp.gmail.com"),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_SECURE: z
    .string()
    .transform((v) => v === "true")
    .default(false),
  SMTP_USER: z.string().default(""),
  SMTP_PASSWORD: z.string().default(""),
  SMTP_FROM_NAME: z.string().default("SkillForCareer"),
  SMTP_FROM_EMAIL: z.string().default(""),

  // SMS goes out through any HTTP gateway (MSG91, Fast2SMS, Gupshup, a telco…)
  // configured entirely from env, so the provider stays swappable. SMS_API_URL
  // unset = SMS disabled; reminders then go by email only. See src/lib/sms.ts.
  SMS_API_URL: z.string().optional(),
  SMS_API_METHOD: z.enum(["GET", "POST"]).default("POST"),
  SMS_API_KEY: z.string().optional(),
  SMS_API_BODY: z.string().optional(),
  SMS_SENDER_ID: z.string().optional(),
  SMS_TEMPLATE_ID: z.string().optional(),

  EVENT_SIGNING_SECRET: z.string().min(16).optional(),

  // Where uploaded bytes live. `local` writes to STORAGE_LOCAL_DIR, which only
  // works on a host with a writable, persistent disk — NOT on Vercel, whose
  // filesystem is read-only apart from /tmp and is discarded between requests.
  // Serverless therefore defaults to `db`; set STORAGE_DRIVER explicitly to
  // override. See src/lib/storage.ts.
  STORAGE_DRIVER: z
    .enum(["local", "db", "s3"])
    .default(process.env.VERCEL ? "db" : "local"),
  STORAGE_LOCAL_DIR: z.string().default("./storage/uploads"),

  // S3-compatible object storage (AWS S3, Cloudflare R2, Backblaze B2, MinIO…).
  // Only read when STORAGE_DRIVER=s3. Any S3-compatible endpoint works, so the
  // bucket stays portable — no vendor lock-in.
  S3_BUCKET: z.string().optional(),
  S3_REGION: z.string().default("ap-south-1"),
  S3_ENDPOINT: z.string().url().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  // Public CDN/base URL for the bucket. When unset, files are streamed back
  // through /api/files/<key> instead of being linked directly.
  S3_PUBLIC_BASE_URL: z.string().url().optional(),

  // Live signaling runs as its own process — SIGNAL_URL is where the browser
  // connects, SIGNAL_PORT/ALLOWED_ORIGINS configure that process itself.
  SIGNAL_URL: z.string().url().default("http://localhost:4001"),
  SIGNAL_PORT: z.coerce.number().int().positive().default(4001),
  ALLOWED_ORIGINS: z.string().default(""),

  // ICE for the live rooms. Media is peer-to-peer, so the two browsers have to
  // find a route to each other; on mobile data and behind most office/campus
  // firewalls there isn't one, and only a TURN relay gets the class connected.
  // All optional — unset means public STUN, which works on friendly networks.
  // See src/lib/live/ice.ts for how these combine.
  TURN_URLS: z.string().optional(),
  TURN_USERNAME: z.string().optional(),
  TURN_PASSWORD: z.string().optional(),
  TURN_SHARED_SECRET: z.string().optional(),
  STUN_URLS: z.string().optional(),

  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  // Shared secret for the scheduled-reminder cron endpoint (Bearer token).
  CRON_SECRET: z.string().optional(),

  // Single sign-on into the separate Coding Practice product. The "Coding
  // Practice" link signs a one-minute token with this secret, and the product
  // holds the same value (its LMS_SSO_SECRET). Both unset = the link shows a
  // "not connected yet" page instead of failing. The address can also be set
  // under Admin → Settings → Coding Practice, which wins over the env value.
  // Empty strings are accepted so a copied .env.example still boots.
  CODING_PRACTICE_SSO_SECRET: z.string().min(16).optional().or(z.literal("")),
  CODING_PRACTICE_URL: z.string().url().optional().or(z.literal("")),

  // ── Ads: lead capture into the CRM ─────────────────────────────────────────
  // Facebook/Instagram (Meta) Lead Ads. All optional — unset means the webhook
  // rejects everything and the integration is simply off. See
  // src/app/api/webhooks/meta/leads/route.ts.
  META_APP_SECRET: z.string().optional(), // verifies the webhook's signature
  META_VERIFY_TOKEN: z.string().optional(), // the string Meta echoes back on setup
  META_PAGE_ACCESS_TOKEN: z.string().optional(), // fetches a lead's field answers
  META_GRAPH_VERSION: z.string().default("v21.0"),
  // Conversions API (server → Meta) + its browser Pixel. All optional: with the
  // pixel id and token unset the server sends nothing and the Pixel never loads.
  META_PIXEL_ID: z.string().optional(), // the Pixel / Dataset id, also used by the browser Pixel
  META_CAPI_TOKEN: z.string().optional(), // the Conversions API access token
  META_TEST_EVENT_CODE: z.string().optional(), // optional, for Events Manager's test view
  // Google Ads Lead Forms. The form's webhook posts a `google_key` that must
  // equal this; unset = the webhook is off.
  GOOGLE_LEADS_KEY: z.string().optional(),
});

const clientSchema = z.object({
  NEXT_PUBLIC_APP_NAME: z.string().default("SkillForCareer"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),

  // How many people a live room carries at full video before it starts holding
  // video back. Every extra participant in a mesh costs every other participant
  // another upload, so past this many the room keeps audio for everyone and
  // shows video for the host and whoever is speaking. See src/lib/live/ice.ts.
  NEXT_PUBLIC_LIVE_MESH_LIMIT: z.coerce.number().int().min(2).max(50).default(6),
});

function formatIssues(issues: z.ZodIssue[]): string {
  return issues.map((i) => `  • ${i.path.join(".")}: ${i.message}`).join("\n");
}

function parseServerEnv() {
  const parsed = serverSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(
      `❌ Invalid server environment variables:\n${formatIssues(
        parsed.error.issues,
      )}`,
    );
  }
  return parsed.data;
}

function parseClientEnv() {
  // NEXT_PUBLIC_* are inlined at build time; read them by name explicitly.
  const parsed = clientSchema.safeParse({
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_LIVE_MESH_LIMIT: process.env.NEXT_PUBLIC_LIVE_MESH_LIMIT,
  });
  if (!parsed.success) {
    throw new Error(
      `❌ Invalid client environment variables:\n${formatIssues(
        parsed.error.issues,
      )}`,
    );
  }
  return parsed.data;
}

const isServer = typeof window === "undefined";

/** Validated server environment. Do NOT import from client components. */
export const env = isServer
  ? { ...parseServerEnv(), ...parseClientEnv() }
  : (parseClientEnv() as ReturnType<typeof parseServerEnv> &
      ReturnType<typeof parseClientEnv>);

export type Env = typeof env;
