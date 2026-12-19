"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, Undo2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { AdmissionStatus } from "@/server/services/student-detail-service";

/**
 * The office's review of a submitted admission — confirm it, or send it back
 * with a note. A confirmed or rejected admission shows its state; a draft (not
 * yet submitted) shows nothing to act on.
 */
export function AdmissionReviewActions({
  userId,
  status,
  reviewNote,
}: {
  userId: string;
  status: AdmissionStatus;
  reviewNote: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [note, setNote] = useState("");

  async function act(action: "confirm" | "reject", noteText?: string) {
    setBusy(true);
    try {
      const res = await api.post<{ message: string }>(
        `/api/admin/students/${userId}/admission-review`,
        { action, note: noteText },
      );
      toast.success(res.message);
      setRejectOpen(false);
      setNote("");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Couldn't do that.");
    } finally {
      setBusy(false);
    }
  }

  if (status === "DRAFT") {
    return (
      <Badge variant="secondary" className="gap-1">
        Not submitted yet
      </Badge>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {status === "CONFIRMED" && (
        <Badge className="gap-1 bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
          <CheckCircle2 className="size-3.5" /> Admission confirmed
        </Badge>
      )}
      {status === "REJECTED" && (
        <Badge variant="secondary" className="gap-1 bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300">
          <Undo2 className="size-3.5" /> Sent back{reviewNote ? ` — ${reviewNote}` : ""}
        </Badge>
      )}

      {status === "SUBMITTED" && (
        <>
          <Badge variant="secondary">Awaiting review</Badge>
          <Button size="sm" disabled={busy} onClick={() => act("confirm")}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <CheckCircle2 className="size-3.5" />}
            Confirm
          </Button>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setRejectOpen(true)}>
            <XCircle className="size-3.5" /> Send back
          </Button>
        </>
      )}

      {status === "CONFIRMED" && (
        <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRejectOpen(true)}>
          Re-open
        </Button>
      )}

      <Dialog open={rejectOpen} onOpenChange={setRejectOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Send the admission back</DialogTitle>
            <DialogDescription>
              The learner sees this note and can fix and resubmit. The form reopens
              for them.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="What needs to change? e.g. the date of birth doesn't match the ID."
            rows={3}
          />
          <DialogFooter className="gap-2 sm:justify-end">
            <Button variant="ghost" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" disabled={busy} onClick={() => act("reject", note)}>
              {busy && <Loader2 className="size-4 animate-spin" />}
              Send back
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
