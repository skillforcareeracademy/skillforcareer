import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/api/errors";
import { askAi, parseAiJson, aiConfigured, aiModelName } from "@/lib/ai";
import { logger } from "@/lib/logger";
import { createBlogPost } from "./blog-service";
import { blogPostSchema } from "@/lib/validations/blog";
import type { AiBlogConfigInput } from "@/lib/validations/ai-blog";

/**
 * The AI blog writer.
 *
 * One standing brief (`AiBlogConfig`, a single row) — the business, the topics,
 * the keywords, the places to target, how long and how many a day. A daily sweep
 * turns the brief into posts with no one at the keyboard, which is the whole ask:
 * "no manual intervention". The model is whatever `src/lib/ai.ts` points at, so
 * nothing here is tied to one AI vendor; with none configured the feature simply
 * says so and writes nothing.
 */

function toStrArray(v: Prisma.JsonValue | null | undefined): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
}

export interface AiBlogConfigView {
  id: string | null;
  active: boolean;
  businessType: string;
  topics: string[];
  keywords: string[];
  locations: string[];
  wordLimit: number;
  postsPerDay: number;
  autoPublish: boolean;
  language: string;
  categoryId: string;
  lastRunAt: string | null;
  lastRunCount: number;
}

const DEFAULTS: AiBlogConfigView = {
  id: null,
  active: false,
  businessType: "",
  topics: [],
  keywords: [],
  locations: [],
  wordLimit: 800,
  postsPerDay: 1,
  autoPublish: true,
  language: "English",
  categoryId: "",
  lastRunAt: null,
  lastRunCount: 0,
};

/** The single brief, with its JSON arrays unpacked — defaults if none saved yet. */
export async function getAiBlogConfig(): Promise<AiBlogConfigView> {
  const row = await prisma.aiBlogConfig.findFirst({ orderBy: { createdAt: "asc" } });
  if (!row) return DEFAULTS;
  return {
    id: row.id,
    active: row.active,
    businessType: row.businessType,
    topics: toStrArray(row.topics),
    keywords: toStrArray(row.keywords),
    locations: toStrArray(row.locations),
    wordLimit: row.wordLimit,
    postsPerDay: row.postsPerDay,
    autoPublish: row.autoPublish,
    language: row.language,
    categoryId: row.categoryId ?? "",
    lastRunAt: row.lastRunAt?.toISOString() ?? null,
    lastRunCount: row.lastRunCount,
  };
}

/** What the admin screen needs: the brief, the categories to file under, and
 *  whether a model is wired up at all. */
export async function getAiBlogAdminData() {
  const [config, categories] = await Promise.all([
    getAiBlogConfig(),
    prisma.category.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  return { config, categories, aiReady: aiConfigured(), modelName: aiModelName() };
}

/** Save the brief. One row only — create it the first time, update it after. */
export async function saveAiBlogConfig(input: AiBlogConfigInput, userId: string): Promise<void> {
  const existing = await prisma.aiBlogConfig.findFirst({ select: { id: true } });
  const data = {
    active: input.active,
    businessType: input.businessType,
    topics: input.topics as Prisma.InputJsonValue,
    keywords: input.keywords as Prisma.InputJsonValue,
    locations: input.locations as Prisma.InputJsonValue,
    wordLimit: input.wordLimit,
    postsPerDay: input.postsPerDay,
    autoPublish: input.autoPublish,
    language: input.language || "English",
    categoryId: input.categoryId || null,
  };
  if (existing) {
    await prisma.aiBlogConfig.update({ where: { id: existing.id }, data });
  } else {
    await prisma.aiBlogConfig.create({ data: { ...data, createdById: userId, authorId: userId } });
  }
}

// ── Generation ───────────────────────────────────────────────────────────────

/** Rotate through a list so each run starts where the last one stopped. */
function at<T>(list: T[], i: number): T | null {
  if (list.length === 0) return null;
  return list[((i % list.length) + list.length) % list.length];
}

interface Brief {
  businessType: string;
  topics: string[];
  keywords: string[];
  locations: string[];
  wordLimit: number;
  language: string;
  autoPublish: boolean;
  categoryId: string;
}

/** Credit the posts to the chosen author, else any admin, else anyone. */
async function resolveAuthor(preferredId: string | null): Promise<string> {
  if (preferredId) {
    const u = await prisma.user.findUnique({ where: { id: preferredId }, select: { id: true } });
    if (u) return u.id;
  }
  const admin = await prisma.user.findFirst({
    where: { role: { name: { in: ["SUPER_ADMIN", "ADMIN"] } } },
    select: { id: true },
  });
  if (admin) return admin.id;
  const any = await prisma.user.findFirst({ select: { id: true } });
  if (!any) throw AppError.internal("No account to credit the post to.");
  return any.id;
}

/** Write and store one post from the brief at a given rotation offset. */
async function writeOnePost(brief: Brief, index: number, authorId: string): Promise<{ id: string; title: string } | null> {
  const topic = at(brief.topics, index);
  if (!topic) return null;
  const location = at(brief.locations, index);
  const keywords = brief.keywords.join(", ");

  const system =
    "You are an expert SEO content writer for an education company. You write accurate, original, genuinely useful articles for prospective students. Reply with ONLY a JSON object, no prose, no code fences.";
  const prompt = [
    `Write a blog post in ${brief.language || "English"}.`,
    brief.businessType ? `The business is: ${brief.businessType}.` : "",
    `Topic: ${topic}.`,
    location ? `Write it for readers in ${location}; mention the place naturally where it fits.` : "",
    keywords ? `Weave in these keywords naturally without stuffing: ${keywords}.` : "",
    `Aim for about ${brief.wordLimit} words.`,
    `Return a JSON object with exactly these fields:`,
    `{"title": string (<=160 chars), "excerpt": string (<=280 chars, a plain-text summary), "content": string (the article as simple HTML using only <h2>, <h3>, <p>, <ul>, <li>, <strong>, <em> — no <html>, <head> or <body>), "tags": array of 3-6 short string tags}.`,
  ]
    .filter(Boolean)
    .join("\n");

  const reply = await askAi({
    system,
    prompt,
    temperature: 0.7,
    maxTokens: Math.min(4000, Math.round(brief.wordLimit * 2) + 600),
  });
  if (!reply) return null;

  const parsed = parseAiJson(reply) as {
    title?: unknown;
    excerpt?: unknown;
    content?: unknown;
    tags?: unknown;
  } | null;
  if (!parsed || typeof parsed.title !== "string" || typeof parsed.content !== "string") {
    logger.warn("ai_blog.unparsable_reply", { topic });
    return null;
  }

  const tags = Array.isArray(parsed.tags)
    ? parsed.tags.filter((t): t is string => typeof t === "string").slice(0, 8)
    : [];
  const excerpt = typeof parsed.excerpt === "string" ? parsed.excerpt.trim().slice(0, 390) : "";

  // Run it through the same schema the editor saves with, so an AI post is
  // exactly a normal post — nothing downstream can tell the difference.
  const input = blogPostSchema.parse({
    title: parsed.title.trim().slice(0, 180),
    content: parsed.content.slice(0, 120_000),
    excerpt,
    status: brief.autoPublish ? "PUBLISHED" : "DRAFT",
    tags,
    categoryId: brief.categoryId || "",
    metaDescription: excerpt,
  });
  const id = await createBlogPost(input, authorId);
  return { id, title: input.title };
}

export interface SweepResult {
  ran: boolean;
  created: number;
  reason?: string;
  posts?: { id: string; title: string }[];
}

/** The daily job: turn the brief into the day's posts, unattended. */
export async function runAiBlogSweep(): Promise<SweepResult> {
  const row = await prisma.aiBlogConfig.findFirst({ orderBy: { createdAt: "asc" } });
  if (!row) return { ran: false, created: 0, reason: "no brief saved" };
  if (!row.active) return { ran: false, created: 0, reason: "inactive" };
  if (!aiConfigured()) return { ran: false, created: 0, reason: "no AI model configured" };

  const brief: Brief = {
    businessType: row.businessType,
    topics: toStrArray(row.topics),
    keywords: toStrArray(row.keywords),
    locations: toStrArray(row.locations),
    wordLimit: row.wordLimit,
    language: row.language,
    autoPublish: row.autoPublish,
    categoryId: row.categoryId ?? "",
  };
  if (brief.topics.length === 0) return { ran: false, created: 0, reason: "no topics to write about" };

  const authorId = await resolveAuthor(row.authorId);
  const want = Math.min(Math.max(1, row.postsPerDay), 10);
  const posts: { id: string; title: string }[] = [];
  for (let i = 0; i < want; i += 1) {
    try {
      const post = await writeOnePost(brief, row.nextIndex + i, authorId);
      if (post) posts.push(post);
    } catch (err) {
      logger.warn("ai_blog.write_failed", { error: err instanceof Error ? err.message : String(err) });
    }
  }

  await prisma.aiBlogConfig.update({
    where: { id: row.id },
    data: { nextIndex: row.nextIndex + want, lastRunAt: new Date(), lastRunCount: posts.length },
  });
  return { ran: true, created: posts.length, posts };
}

/** The "Generate one now" button on the admin screen — a live test of the brief. */
export async function generateOneNow(userId: string): Promise<{ id: string; title: string }> {
  const row = await prisma.aiBlogConfig.findFirst({ orderBy: { createdAt: "asc" } });
  if (!row) throw AppError.badRequest("Save the brief first.");
  if (!aiConfigured()) throw AppError.badRequest("No AI model is configured yet (AI_API_URL).");
  const topics = toStrArray(row.topics);
  if (topics.length === 0) throw AppError.badRequest("Add at least one topic first.");

  const brief: Brief = {
    businessType: row.businessType,
    topics,
    keywords: toStrArray(row.keywords),
    locations: toStrArray(row.locations),
    wordLimit: row.wordLimit,
    language: row.language,
    autoPublish: row.autoPublish,
    categoryId: row.categoryId ?? "",
  };
  const authorId = await resolveAuthor(row.authorId ?? userId);
  const post = await writeOnePost(brief, row.nextIndex, authorId);
  if (!post) throw AppError.badRequest("The model couldn't be reached or returned nothing. Try again.");
  await prisma.aiBlogConfig.update({
    where: { id: row.id },
    data: { nextIndex: row.nextIndex + 1, lastRunAt: new Date(), lastRunCount: 1 },
  });
  return post;
}
