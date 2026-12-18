"use client";

import { useEffect, useState } from "react";
import {
  CalendarClock,
  FolderTree,
  FileText,
  Loader2,
  Plus,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api-client";
import type { BatchContentSection } from "@/server/services/batch-content-service";
import type { ScheduleRow } from "@/server/services/content-schedule-service";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Schedule content to open for the cohort on its own clock — "select folders and
 * files to automatically provide access … from the start date of batch". Each
 * row opens `offsetDays` after the batch's start date; a daily sweep grants the
 * ones whose day has come. Set it once when the batch is created and the term's
 * material unfolds on its own.
 */
export function ScheduleTab({
  batchId,
  hasStartDate,
}: {
  batchId: string;
  hasStartDate: boolean;
}) {
  const [sections, setSections] = useState<BatchContentSection[] | null>(null);
  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [kind, setKind] = useState("");
  const [target, setTarget] = useState(""); // "g:<id>" folder, or "i:<id>" item
  const [offset, setOffset] = useState("0");
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    Promise.all([
      api.get<{ sections: BatchContentSection[] }>(`/api/batches/${batchId}/content`),
      api.get<{ schedules: ScheduleRow[] }>(`/api/batches/${batchId}/schedule`),
    ])
      .then(([c, s]) => {
        if (!alive) return;
        setSections(c.sections);
        setSchedules(s.schedules);
      })
      .catch(() => alive && setSections([]));
    return () => {
      alive = false;
    };
  }, [batchId]);

  const section = sections?.find((s) => s.kind === kind);

  async function reloadSchedules() {
    const s = await api.get<{ schedules: ScheduleRow[] }>(`/api/batches/${batchId}/schedule`);
    setSchedules(s.schedules);
  }

  async function add() {
    if (!kind || !target) {
      toast.error("Pick a content type and a folder or item first.");
      return;
    }
    const isFolder = target.startsWith("g:");
    const id = target.slice(2);
    setAdding(true);
    try {
      await api.post(`/api/batches/${batchId}/schedule`, {
        kind,
        groupId: isFolder ? id : undefined,
        itemId: isFolder ? undefined : id,
        offsetDays: Math.max(0, Math.round(Number(offset) || 0)),
      });
      toast.success("Scheduled.");
      setTarget("");
      setOffset("0");
      await reloadSchedules();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't schedule that.");
    } finally {
      setAdding(false);
    }
  }

  async function remove(id: string) {
    setRemoving(id);
    try {
      await api.del(`/api/batches/${batchId}/schedule/${id}`);
      setSchedules((xs) => xs.filter((x) => x.id !== id));
    } catch {
      toast.error("Couldn't remove that.");
    } finally {
      setRemoving(null);
    }
  }

  if (sections === null) {
    return <Skeleton className="h-64 w-full rounded-xl" />;
  }

  const offsetLabel = (d: number) =>
    d === 0 ? "On the start day" : d % 30 === 0 ? `+${d / 30} month${d / 30 === 1 ? "" : "s"}` : `+${d} day${d === 1 ? "" : "s"}`;

  return (
    <div className="space-y-5">
      {!hasStartDate && (
        <Card className="border-amber-200 bg-amber-50/60 dark:border-amber-900/40 dark:bg-amber-950/20">
          <CardContent className="py-3 text-sm text-amber-800 dark:text-amber-300">
            This batch has no <strong>start date</strong> yet — set one in Overview, or
            scheduled items will wait until it does.
          </CardContent>
        </Card>
      )}

      {/* Add a schedule */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="size-4" /> Schedule content to open later
          </CardTitle>
          <CardDescription>
            Pick a folder or a single item and how long after the batch starts it
            should open. e.g. notes on day&nbsp;0, a book on day&nbsp;3, exam quizzes
            after 90&nbsp;days.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-[10rem_1fr_9rem_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label>Type</Label>
              <Select
                value={kind}
                onValueChange={(v) => {
                  setKind(v ?? "");
                  setTarget("");
                }}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Choose…">
                    {(v) => sections.find((s) => s.kind === v)?.label ?? "Choose…"}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {sections.map((s) => (
                    <SelectItem key={s.kind} value={s.kind}>
                      {s.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Folder or item</Label>
              <Select value={target} onValueChange={(v) => setTarget(v ?? "")} disabled={!section}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder={section ? "Choose…" : "Pick a type first"} />
                </SelectTrigger>
                <SelectContent>
                  {section?.groups.map((g) => (
                    <SelectItem key={`g:${g.id}`} value={`g:${g.id}`}>
                      📁 {g.path}
                    </SelectItem>
                  ))}
                  {section?.items.map((i) => (
                    <SelectItem key={`i:${i.id}`} value={`i:${i.id}`}>
                      {i.title}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Days after start</Label>
              <Input
                type="number"
                min={0}
                value={offset}
                onChange={(e) => setOffset(e.target.value)}
              />
            </div>

            <Button onClick={add} disabled={adding}>
              {adding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Add
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            0 = the start day · 30 = +1 month · 90 = +3 months. A learner gets access
            exactly as if you had assigned it by hand that day.
          </p>
        </CardContent>
      </Card>

      {/* Existing schedule */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Scheduled so far</CardTitle>
        </CardHeader>
        <CardContent>
          {schedules.length === 0 ? (
            <p className="text-muted-foreground py-6 text-center text-sm">
              Nothing scheduled yet. Add a folder or item above.
            </p>
          ) : (
            <div className="divide-border divide-y">
              {schedules.map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="flex min-w-0 items-center gap-2.5">
                    {s.isFolder ? (
                      <FolderTree className="text-muted-foreground size-4 shrink-0" />
                    ) : (
                      <FileText className="text-muted-foreground size-4 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{s.targetName}</p>
                      <p className="text-muted-foreground text-xs">
                        {sections.find((x) => x.kind === s.kind)?.label ?? s.kind}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {s.releasedAt ? (
                      <Badge className="gap-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                        Opened
                      </Badge>
                    ) : (
                      <Badge variant="secondary">{offsetLabel(s.offsetDays)}</Badge>
                    )}
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="text-muted-foreground"
                      disabled={removing === s.id}
                      onClick={() => remove(s.id)}
                      aria-label="Remove"
                    >
                      {removing === s.id ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
