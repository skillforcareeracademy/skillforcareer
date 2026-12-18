import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { invalidateBranding } from "./branding-service";
import { invalidateTracking } from "./tracking-service";
import { clearMemo, readMemo, writeMemo } from "./memo";
import {
  DEFAULT_SETTINGS,
  settingsSchema,
  type Settings,
  type UpdateSettingsInput,
} from "@/lib/validations/settings";

const GLOBAL_ID = "global";
const MEMO_KEY = "settings";
const TTL_MS = 1_800_000; // 30 min — dropped on save (single process), so this only bounds a rare bypass

/** Drop the settings memo so a save is visible on the very next request. */
export function invalidateSettings(): void {
  clearMemo(MEMO_KEY);
}

export interface SettingsWithMeta {
  settings: Settings;
  updatedAt: string | null;
}

/**
 * The current platform settings, with every default filled in.
 *
 * Deduped for the length of one request: the fee screens ask for the grace
 * period and penalty rate once per payment on the page, and the database is a
 * region away — twenty rows used to mean twenty round-trips for one unchanging
 * answer. A save still shows immediately, because the next request reads afresh.
 */
export const getSettings = cache(async (): Promise<SettingsWithMeta> => {
  // Cross-request cache: settings are read on nearly every page and in many
  // services, change only on an admin save (which drops this memo), yet the DB
  // is a region away at ~230-700 ms a hit — so reading the row on every request
  // was one of the biggest single drags on the whole site.
  const hit = readMemo<SettingsWithMeta>(MEMO_KEY);
  if (hit) return hit;

  const row = await prisma.setting.findUnique({ where: { id: GLOBAL_ID } });
  const stored = (row?.data ?? {}) as Record<string, unknown>;

  // Defaults first, stored values on top, then validate/coerce. If a stored
  // value is somehow invalid we fall back to the default for that field.
  const parsed = settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...stored });
  const settings = parsed.success ? parsed.data : DEFAULT_SETTINGS;

  const value: SettingsWithMeta = {
    settings,
    updatedAt: row?.updatedAt ? row.updatedAt.toISOString() : null,
  };
  writeMemo(MEMO_KEY, value, TTL_MS);
  return value;
});

/** Merge a partial update over the current settings and persist. */
export async function updateSettings(
  input: UpdateSettingsInput,
  updatedById: string,
): Promise<SettingsWithMeta> {
  const { settings: current } = await getSettings();
  const merged = settingsSchema.parse({ ...current, ...input });

  const row = await prisma.setting.upsert({
    where: { id: GLOBAL_ID },
    create: { id: GLOBAL_ID, data: merged, updatedById },
    update: { data: merged, updatedById },
  });

  // Branding and the Google tags live in this same row and are memoised for
  // reads — drop all three (settings, branding, tags) so a logo, site name or
  // newly pasted tracking ID is visible on the very next request.
  invalidateSettings();
  invalidateBranding();
  invalidateTracking();

  return { settings: merged, updatedAt: row.updatedAt.toISOString() };
}
