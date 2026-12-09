"use client";

import { useRef, useState, type ChangeEvent } from "react";
import {
  AlertTriangle,
  Download,
  Loader2,
  Upload,
} from "lucide-react";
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

/**
 * "Payment bulk upload ka system bnao."
 *
 * Deliberately two steps. Picking a file previews it — every row read, every
 * learner and invoice looked up, every decision made — and shows what the
 * upload would do, without writing anything. Only the second button records
 * it. Money is the wrong thing to find out about afterwards.
 */

type RowAction = "INSTALMENT" | "SETTLE" | "NEW" | "ERROR";

interface ImportedRow {
  line: number;
  action: RowAction;
  learner: string | null;
  invoice: string | null;
  amount: number;
  paidAt: string | null;
  method: string | null;
  detail: string;
  error?: string;
}

interface ImportResult {
  preview: boolean;
  rows: ImportedRow[];
  recorded: number;
  skipped: number;
  total: number;
  message: string;
}

const ACTION_LABEL: Record<RowAction, string> = {
  INSTALMENT: "Instalment",
  SETTLE: "Settles",
  NEW: "New record",
  ERROR: "Skipped",
};

export function PaymentImportDialog({
  open,
  onOpenChange,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);

  function reset() {
    setCsv(null);
    setFileName(null);
    setResult(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setResult(null);
    setChecking(true);
    try {
      const text = await file.text();
      setCsv(text);
      setResult(
        await api.post<ImportResult>("/api/payments/import", { csv: text }),
      );
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't read that file.",
      );
      reset();
    } finally {
      setChecking(false);
      // Let the same file be chosen again after a fix.
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function commit() {
    if (!csv) return;
    setSaving(true);
    try {
      const res = await api.post<ImportResult>("/api/payments/import", {
        csv,
        commit: true,
      });
      toast.success(res.message);
      onDone();
      onOpenChange(false);
      reset();
    } catch (error) {
      toast.error(
        error instanceof ApiError ? error.message : "Couldn't record those.",
      );
    } finally {
      setSaving(false);
    }
  }

  const good = result ? result.rows.length - result.skipped : 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (saving) return;
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Bulk upload payments</DialogTitle>
          <DialogDescription>
            A sheet of receipts — one row per payment received. Rows with an
            invoice number pay down that plan&rsquo;s instalments, oldest
            first; rows without one are filed as new paid records. Nothing is
            saved until you press Record.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href="/api/payments/template" download />}
          >
            <Download className="size-4" /> Sample sheet
          </Button>
          <Button
            variant="outline"
            onClick={() => fileRef.current?.click()}
            disabled={checking || saving}
          >
            {checking ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Upload className="size-4" />
            )}
            {fileName ? "Choose another file" : "Choose a file"}
          </Button>
          {fileName && (
            <span className="text-muted-foreground truncate text-sm">
              {fileName}
            </span>
          )}
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={onPick}
          />
        </div>

        {result && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant="secondary">
                {good} row{good === 1 ? "" : "s"} ready
              </Badge>
              {result.skipped > 0 && (
                <Badge variant="destructive">{result.skipped} skipped</Badge>
              )}
              <span className="text-muted-foreground">
                ₹{result.total.toLocaleString("en-IN")} in total
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-lg border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 sticky top-0">
                  <tr className="text-muted-foreground text-left text-xs">
                    <th className="px-3 py-2 font-medium">Row</th>
                    <th className="px-3 py-2 font-medium">Learner</th>
                    <th className="px-3 py-2 text-right font-medium">Amount</th>
                    <th className="px-3 py-2 font-medium">What happens</th>
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((r) => (
                    <tr
                      key={r.line}
                      className="border-t align-top [&>td]:px-3 [&>td]:py-2"
                    >
                      <td className="text-muted-foreground tabular-nums">
                        {r.line}
                      </td>
                      <td className="min-w-0">
                        <div className="truncate">{r.learner ?? "—"}</div>
                        {r.invoice && (
                          <div className="text-muted-foreground text-xs">
                            {r.invoice}
                          </div>
                        )}
                      </td>
                      <td className="text-right tabular-nums">
                        ₹{r.amount.toLocaleString("en-IN")}
                      </td>
                      <td>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge
                            variant={
                              r.action === "ERROR" ? "destructive" : "secondary"
                            }
                          >
                            {ACTION_LABEL[r.action]}
                          </Badge>
                          <span
                            className={
                              r.action === "ERROR"
                                ? "text-destructive text-xs"
                                : "text-muted-foreground text-xs"
                            }
                          >
                            {r.error ?? r.detail}
                          </span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {result.skipped > 0 && (
              <p className="text-muted-foreground flex items-start gap-1.5 text-xs">
                <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                Skipped rows are left alone — fix them in the sheet and upload
                it again. Rows already recorded will not be recorded twice,
                because the ones that landed will no longer be owed.
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={saving}
          >
            Cancel
          </Button>
          <Button onClick={() => void commit()} disabled={!result || good === 0 || saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            Record {good} payment{good === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
