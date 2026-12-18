import { withRoute } from "@/lib/api/handler";
import { created } from "@/lib/api/response";
import { registerSchema } from "@/lib/validations/auth";
import { register } from "@/server/services/auth-service";
import {
  trackCompleteRegistration,
  newEventId,
  eventContextFromRequest,
} from "@/server/services/meta-conversions-service";
import { splitName } from "@/lib/name";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const isDev = process.env.NODE_ENV !== "production";

export const POST = withRoute(async (req) => {
  const body = await req.json().catch(() => ({}));
  const input = registerSchema.parse(body);
  const { email, code } = await register(input);

  // A completed sign-up — reported to Meta with the same id the browser Pixel
  // uses, so the two reports dedup.
  const eventId = newEventId();
  const { first, last } = splitName(input.name);
  trackCompleteRegistration({
    eventId,
    user: { email, firstName: first, lastName: last },
    context: eventContextFromRequest(req),
  });

  return created(
    {
      email,
      message: "We've sent a 6-digit verification code to your email.",
      eventId,
      // dev convenience so the flow can be completed without an inbox.
      ...(isDev ? { devOtp: code } : {}),
    },
  );
});
