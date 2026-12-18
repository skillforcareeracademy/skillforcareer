import { prisma } from "@/lib/prisma";
import { AppError } from "@/lib/api/errors";
import { logger } from "@/lib/logger";
import { groupOptions } from "./content-group-service";
import {
  grantToBatch,
  CONTENT_KINDS,
  type ContentKind,
} from "./batch-content-service";

/**
 * Scheduled content release — "select folders and files to automatically
 * provide access to the students or batches … from the start date of batch".
 *
 * Each row says: this folder (or this one item), of this kind, reaches the
 * cohort `offsetDays` after its `startDate`. A daily sweep grants the ones whose
 * day has come and stamps `releasedAt` so none is granted twice. Granting reuses
 * the ordinary batch-content plumbing, so a learner sees the item exactly as if
 * the office had assigned it by hand that morning.
 */

const DAY_MS = 86_400_000;

function asContentKind(kind: string): ContentKind {
  if ((CONTENT_KINDS as string[]).includes(kind)) return kind as ContentKind;
  throw AppError.badRequest("That content type can't be scheduled.");
}

export interface ScheduleRow {
  id: string;
  kind: ContentKind;
  isFolder: boolean;
  targetName: string;
  offsetDays: number;
  releasedAt: string | null;
  /** When it will (or did) open, if the batch has a start date. */
  dueOn: string | null;
}

/** Everything scheduled for one cohort, newest offset last, with names resolved. */
export async function listSchedules(batchId: string): Promise<ScheduleRow[]> {
  const [batch, rows] = await Promise.all([
    prisma.batch.findUnique({ where: { id: batchId }, select: { startDate: true } }),
    prisma.batchContentSchedule.findMany({
      where: { batchId },
      orderBy: [{ kind: "asc" }, { offsetDays: "asc" }],
    }),
  ]);
  const start = batch?.startDate ?? null;

  // Resolve folder + item names, one lookup per kind rather than per row.
  const groupNames = new Map<string, string>();
  const itemNames = new Map<string, string>();
  for (const kind of CONTENT_KINDS) {
    if (rows.some((r) => r.kind === kind && r.groupId)) {
      for (const g of await groupOptions(kind)) groupNames.set(g.id, g.path);
    }
  }
  await Promise.all(
    rows
      .filter((r) => r.itemId)
      .map(async (r) => {
        const name = await resolveItemName(r.kind as ContentKind, r.itemId!);
        if (name) itemNames.set(r.itemId!, name);
      }),
  );

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind as ContentKind,
    isFolder: Boolean(r.groupId),
    targetName: r.groupId
      ? (groupNames.get(r.groupId) ?? "(folder)")
      : (itemNames.get(r.itemId ?? "") ?? "(item)"),
    offsetDays: r.offsetDays,
    releasedAt: r.releasedAt ? r.releasedAt.toISOString() : null,
    dueOn: start ? new Date(start.getTime() + r.offsetDays * DAY_MS).toISOString() : null,
  }));
}

async function resolveItemName(kind: ContentKind, itemId: string): Promise<string | null> {
  switch (kind) {
    case "QUIZ":
      return (await prisma.quiz.findUnique({ where: { id: itemId }, select: { title: true } }))?.title ?? null;
    case "MATERIAL":
      return (await prisma.studyMaterial.findUnique({ where: { id: itemId }, select: { title: true } }))?.title ?? null;
    case "ASSIGNMENT":
      return (await prisma.assignment.findUnique({ where: { id: itemId }, select: { title: true } }))?.title ?? null;
    case "CURRICULUM":
      return (await prisma.curriculum.findUnique({ where: { id: itemId }, select: { title: true } }))?.title ?? null;
  }
}

export interface AddScheduleInput {
  kind: string;
  groupId?: string | null;
  itemId?: string | null;
  offsetDays: number;
}

/** Add one scheduled release. Exactly one of folder/item, and a non-negative day. */
export async function addSchedule(
  batchId: string,
  input: AddScheduleInput,
  createdById?: string,
): Promise<string> {
  const kind = asContentKind(input.kind);
  const groupId = input.groupId?.trim() || null;
  const itemId = input.itemId?.trim() || null;
  if (Boolean(groupId) === Boolean(itemId)) {
    throw AppError.badRequest("Pick either a folder or a single item — one of the two.");
  }
  const offsetDays = Math.max(0, Math.round(Number(input.offsetDays) || 0));

  const row = await prisma.batchContentSchedule.create({
    data: { batchId, kind, groupId, itemId, offsetDays, createdById: createdById ?? null },
    select: { id: true },
  });
  return row.id;
}

export async function removeSchedule(id: string): Promise<void> {
  await prisma.batchContentSchedule.deleteMany({ where: { id } });
}

/**
 * The daily sweep: grant every scheduled item whose day has arrived and that
 * hasn't been granted yet. Best-effort per row — one failure is logged and the
 * rest still go out.
 */
export async function releaseScheduledContent(): Promise<{ released: number; checked: number }> {
  const now = new Date();
  const due = await prisma.batchContentSchedule.findMany({
    where: { releasedAt: null, batch: { startDate: { not: null } } },
    select: {
      id: true,
      batchId: true,
      kind: true,
      groupId: true,
      itemId: true,
      offsetDays: true,
      batch: { select: { startDate: true } },
    },
  });

  let released = 0;
  for (const s of due) {
    const start = s.batch.startDate;
    if (!start) continue;
    const openOn = new Date(start.getTime() + s.offsetDays * DAY_MS);
    if (openOn.getTime() > now.getTime()) continue; // not due yet
    try {
      await grantToBatch(s.batchId, s.kind as ContentKind, {
        groupId: s.groupId,
        itemId: s.itemId,
      });
      await prisma.batchContentSchedule.update({
        where: { id: s.id },
        data: { releasedAt: now },
      });
      released += 1;
    } catch (e) {
      logger.error("content_schedule.release_failed", { id: s.id, error: String(e) });
    }
  }
  logger.info("content_schedule.swept", { checked: due.length, released });
  return { released, checked: due.length };
}
