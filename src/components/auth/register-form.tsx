"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { User, Mail } from "lucide-react";
import { registerSchema, type RegisterInput } from "@/lib/validations/auth";
import { api, ApiError } from "@/lib/api-client";
import { metaPixelTrack } from "@/lib/meta-pixel";
import { AuthCard } from "./auth-card";
import { Input } from "@/components/ui/input";
import { Field } from "./field";
import { IconInput } from "./icon-input";
import { PasswordInput } from "./password-input";
import { SubmitButton } from "./submit-button";
import { ROUTES } from "@/lib/constants";
import { safeNext } from "@/lib/auth/next-url";

export function RegisterForm({
  next,
  title = "Create your account",
  description = "Start learning in minutes.",
  showReferral = true,
}: {
  next?: string;
  /** Both come from Admin → Homepage → Sign-in panel. */
  title?: string;
  description?: string;
  /** Refer and earn is on (Admin → Referral System). */
  showReferral?: boolean;
}) {
  const router = useRouter();
  const nextQuery = safeNext(next) ? `&next=${encodeURIComponent(next!)}` : "";
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });

  async function onSubmit(values: RegisterInput) {
    try {
      const res = await api.post<{ email: string; eventId?: string; devOtp?: string }>(
        "/api/auth/register",
        values,
      );
      // Mirror the server's CompleteRegistration event, same id so Meta dedups.
      metaPixelTrack("CompleteRegistration", undefined, res.eventId);
      toast.success("Verification code sent to your email.");
      if (res.devOtp) toast.info(`Dev code: ${res.devOtp}`);
      router.push(`${ROUTES.verifyOtp}?email=${encodeURIComponent(res.email)}${nextQuery}`);
    } catch (e) {
      toast.error(e instanceof ApiError ? e.message : "Something went wrong.");
    }
  }

  return (
    <AuthCard
      title={title}
      description={description}
      footer={
        <span className="text-muted-foreground">
          Already have an account?{" "}
          <Link
            className="text-primary font-medium"
            href={next ? `${ROUTES.login}?next=${encodeURIComponent(next)}` : ROUTES.login}
          >
            Sign in
          </Link>
        </span>
      }
    >
      {/* method="post": see the sign-in form — never a password in the URL */}
      <form method="post" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
        <Field label="Full name" htmlFor="name" error={errors.name?.message}>
          <IconInput id="name" icon={User} autoComplete="name" placeholder="Aarav Mehta" {...register("name")} />
        </Field>
        <Field label="Email" htmlFor="email" error={errors.email?.message}>
          <IconInput id="email" icon={Mail} type="email" autoComplete="email" placeholder="you@example.com" {...register("email")} />
        </Field>
        <Field label="Password" htmlFor="password" error={errors.password?.message}>
          <PasswordInput id="password" autoComplete="new-password" placeholder="••••••••" {...register("password")} />
        </Field>
        <Field
          label="Confirm password"
          htmlFor="confirmPassword"
          error={errors.confirmPassword?.message}
        >
          <PasswordInput id="confirmPassword" autoComplete="new-password" placeholder="••••••••" {...register("confirmPassword")} />
        </Field>
        {/* Refer and earn: a friend's code, if they were given one. A code
            that doesn't exist is quietly ignored rather than blocking a
            sign-up. */}
        {showReferral && (
        <Field
          label="Referral code (optional)"
          htmlFor="referralCode"
          error={errors.referralCode?.message}
        >
          <Input
            id="referralCode"
            placeholder="SFCXXXXXX"
            autoCapitalize="characters"
            {...register("referralCode")}
          />
        </Field>
        )}
        <SubmitButton loading={isSubmitting} className="h-11">
          Create account
        </SubmitButton>
      </form>
    </AuthCard>
  );
}
