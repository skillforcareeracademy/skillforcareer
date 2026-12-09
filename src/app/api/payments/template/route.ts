import { withRoute } from "@/lib/api/handler";
import { requireApiPermission } from "@/lib/auth/api-guard";
import { PERMISSIONS } from "@/config/roles";
import { toCsv, csvResponse } from "@/lib/csv";
import { paymentImportTemplate } from "@/server/services/payment-import-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A two-row sample sheet. Two, not one, because the columns alone do not say
 * that leaving Invoice blank files a new record while filling it in pays down
 * an existing plan — and that is the whole of how this import behaves.
 */
export const GET = withRoute(async () => {
  await requireApiPermission(PERMISSIONS.MANAGE_PAYMENTS);
  const { headers, data } = paymentImportTemplate();
  return csvResponse("payments-upload-template.csv", toCsv(headers, data));
});
