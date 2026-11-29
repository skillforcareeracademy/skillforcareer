import { z } from "zod";

/**
 * The office's standing brief for the AI blog writer — "I can provide blog
 * topics, keywords, locations, business type … AI automatically writes blogs …
 * and post automatically on daily basis."
 */

const lines = z.array(z.string().trim().min(1).max(200)).max(300).default([]);

export const aiBlogConfigSchema = z.object({
  active: z.boolean().default(false),
  businessType: z.string().trim().max(255).default(""),
  topics: lines,
  keywords: lines,
  locations: lines,
  wordLimit: z.coerce.number().int().min(100).max(5000).default(800),
  postsPerDay: z.coerce.number().int().min(1).max(10).default(1),
  autoPublish: z.boolean().default(true),
  language: z.string().trim().max(40).default("English"),
  categoryId: z.string().trim().max(40).default(""),
});

export type AiBlogConfigInput = z.infer<typeof aiBlogConfigSchema>;
