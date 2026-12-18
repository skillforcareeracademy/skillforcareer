import { withRoute } from "@/lib/api/handler";
import { created } from "@/lib/api/response";
import { enquirySchema } from "@/lib/validations/lead";
import { createLead } from "@/server/services/lead-service";
import {
  trackLead,
  newEventId,
  eventContextFromRequest,
} from "@/server/services/meta-conversions-service";
import { splitName } from "@/lib/name";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Public: website enquiry form → creates a WEBSITE lead. No auth. */
export const POST = withRoute(async (req) => {
  const input = enquirySchema.parse(await req.json().catch(() => ({})));
  await createLead(input, "WEBSITE");

  // Tell Meta a lead came in. The browser gets the same event id back so its
  // Pixel "Lead" and this server one are counted once, not twice.
  const eventId = newEventId();
  const { first, last } = splitName(input.name);
  trackLead({
    eventId,
    user: { email: input.email || null, phone: input.phone, firstName: first, lastName: last },
    context: eventContextFromRequest(req),
    customData: input.courseInterest ? { content_name: input.courseInterest } : undefined,
  });

  return created({
    message: "Thanks! Our team will reach out to you shortly.",
    eventId,
  });
});
