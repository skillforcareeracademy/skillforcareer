"use client";

import { useState, type FormEvent } from "react";
import {
  CheckCircle2,
  Loader2,
  Send,
  PhoneCall,
  Mail,
  Sparkles,
} from "lucide-react";
import { toast } from "sonner";
import { api, ApiError } from "@/lib/api-client";
import { metaPixelTrack } from "@/lib/meta-pixel";
import { enquirySchema } from "@/lib/validations/lead";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PhoneInput } from "@/components/shared/phone-input";
import { siteConfig } from "@/config/site";
import type { HomeData } from "@/lib/validations/homepage";

const { contact } = siteConfig;
const blank = {
  name: "",
  phone: "",
  email: "",
  courseInterest: "",
  message: "",
};

export function EnquiryForm({ data }: { data: HomeData<"enquiry"> }) {
  // Blank falls back to the business's own details rather than hiding the line —
  // an admin clearing the field means "use the default", not "remove it".
  const phone = data.contactPhone || contact.phoneDisplay;
  const email = data.contactEmail || contact.email;

  const [form, setForm] = useState(blank);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const parsed = enquirySchema.safeParse(form);
    if (!parsed.success) {
      toast.error(parsed.error.issues[0]?.message ?? "Please check the form.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post<{ eventId?: string }>(
        "/api/enquiries",
        parsed.data,
      );
      // Mirror the server's Lead event in the browser, same id so Meta dedups.
      metaPixelTrack(
        "Lead",
        parsed.data.courseInterest
          ? { content_name: parsed.data.courseInterest }
          : undefined,
        res.eventId,
      );
      setDone(true);
      setForm(blank);
    } catch (err) {
      toast.error(
        err instanceof ApiError ? err.message : "Couldn't send. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="enquiry" className="bg-muted/30 border-y py-10 sm:py-16">
      {/* The form column is sized to the card rather than a half-width track —
          a 50/50 split across the full 7xl container left a dead gap down the
          middle and made the card read much heavier than the short form it
          holds. Capping the pair at 5xl keeps the two halves visually related. */}
      <div className="container-page">
        <div className="mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-[1fr_380px] lg:gap-12">
          {/* Left: pitch */}
          <div className="max-w-lg">
            {data.badge && (
              <span className="text-primary inline-flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1 text-sm font-medium">
                <Sparkles className="size-4" /> {data.badge}
              </span>
            )}
            <h2 className="mt-4 text-3xl sm:text-4xl">{data.title}</h2>
            {data.description && (
              <p className="text-muted-foreground mt-3 text-lg">
                {data.description}
              </p>
            )}
            {data.bullets.length > 0 && (
              <ul className="mt-6 space-y-3">
                {data.bullets.map((bullet, i) => (
                  <li key={i} className="flex items-start gap-2.5 text-sm">
                    <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-emerald-500" />{" "}
                    {bullet.text}
                  </li>
                ))}
              </ul>
            )}
            {data.showContact && (
              <div className="text-muted-foreground mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
                <a
                  href={`tel:${phone.replace(/[^+\d]/g, "")}`}
                  title={`Call ${phone}`}
                  className="hover:text-foreground flex items-center gap-2 transition-colors"
                >
                  <PhoneCall className="size-4" /> {phone}
                </a>
                <a
                  href={`mailto:${email}`}
                  title={`Email ${email}`}
                  className="hover:text-foreground flex items-center gap-2 transition-colors"
                >
                  <Mail className="size-4" /> {email}
                </a>
              </div>
            )}
          </div>

          {/* Right: form — a titled card, so the heading sits in the header strip
            instead of eating body padding, and the fields stay compact. */}
          <div className="bg-card w-full overflow-hidden rounded-2xl border shadow-sm">
            <div className="bg-muted/40 flex items-center gap-2.5 border-b px-5 py-3">
              <span className="bg-primary/10 text-primary grid size-8 shrink-0 place-items-center rounded-lg">
                <PhoneCall className="size-4" />
              </span>
              <div className="min-w-0">
                <h3 className="text-sm leading-tight font-semibold">
                  {data.formTitle}
                </h3>
                <p className="text-muted-foreground text-xs">
                  {data.formSubtitle}
                </p>
              </div>
            </div>

            {done ? (
              <div className="flex flex-col items-center px-5 py-9 text-center">
                <span className="mb-3 flex size-12 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15">
                  <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-400" />
                </span>
                <h4 className="text-base font-semibold">{data.successTitle}</h4>
                <p className="text-muted-foreground mt-1.5 max-w-xs text-sm">
                  {data.successBody}
                </p>
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-5"
                  onClick={() => setDone(false)}
                >
                  Send another enquiry
                </Button>
              </div>
            ) : (
              <form onSubmit={onSubmit} className="space-y-3 p-5">
                <div className="space-y-1">
                  <Label htmlFor="en-name" className="text-xs">
                    Full name
                  </Label>
                  <Input
                    id="en-name"
                    value={form.name}
                    onChange={(e) => set("name", e.target.value)}
                    placeholder="Your name"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Phone number</Label>
                  <PhoneInput
                    value={form.phone}
                    onChange={(v) => set("phone", v)}
                  />
                </div>
                {/* Both optional — pairing them saves a whole row. */}
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="en-email" className="text-xs">
                      Email{" "}
                      <span className="text-muted-foreground font-normal">
                        (optional)
                      </span>
                    </Label>
                    <Input
                      id="en-email"
                      type="email"
                      value={form.email}
                      onChange={(e) => set("email", e.target.value)}
                      placeholder="you@example.com"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="en-course" className="text-xs">
                      Course{" "}
                      <span className="text-muted-foreground font-normal">
                        (optional)
                      </span>
                    </Label>
                    <Input
                      id="en-course"
                      value={form.courseInterest}
                      onChange={(e) => set("courseInterest", e.target.value)}
                      placeholder="e.g. Data Science"
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="en-msg" className="text-xs">
                    Message{" "}
                    <span className="text-muted-foreground font-normal">
                      (optional)
                    </span>
                  </Label>
                  <Textarea
                    id="en-msg"
                    rows={2}
                    value={form.message}
                    onChange={(e) => set("message", e.target.value)}
                    placeholder="Tell us your goals…"
                  />
                </div>
                <Button
                  type="submit"
                  className="mt-1 w-full"
                  disabled={submitting}
                >
                  {submitting ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <Send className="size-4" />
                  )}
                  {data.submitLabel}
                </Button>
                <p className="text-muted-foreground text-center text-[11px] leading-snug">
                  {data.consentNote}
                </p>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
