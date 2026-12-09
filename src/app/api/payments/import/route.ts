import { z } from "zod";
import { withRoute } from "@/lib/api/handler";
import { ok } from "@/lib/api/response";
import { requireApiPermission } from "@/lib/auth/api-guard";
import { PERMISSIONS } from "@/config/roles";
import { importPayments } from "@/server/services/payment-import-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const schema = z.object({
  csv: z.string().min(1, "Choose a file first.").max(2_000_000),
  /**
   * Absent or false runs the preview. The browser always previews before it
   * commits, and the two are separate calls so that nothing is written by a
   * request the office has not seen the consequences of.
   */
  commit: z.boolean().optional(),
});

/** Bulk-upload a sheet of receipts — preview first, then commit. */
export const POST = withRoute(async (req) => {
  const user = await requireApiPermission(PERMISSIONS.MANAGE_PAYMENTS);
  const input = schema.parse(await req.json().catch(() => ({})));

  const result = await importPayments(input, { id: user.id, name: user.name });

  const message = result.preview
    ? `${result.rows.length - result.skipped} row${
        result.rows.length - result.skipped === 1 ? "" : "s"
      } ready${result.skipped ? `, ${result.skipped} skipped` : ""}.`
    : `${result.recorded} payment${result.recorded === 1 ? "" : "s"} recorded${
        result.skipped ? `, ${result.skipped} skipped` : ""
      }.`;

  return ok({ ...result, message });
});
