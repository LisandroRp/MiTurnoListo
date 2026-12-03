"use server";

import { headers } from "next/headers";

import { registrationResendIntervalMs } from "@/features/auth/registration-confirmation";
import {
  isConfirmationEmail,
  readPendingConfirmation,
  writePendingConfirmation
} from "@/features/auth/server/registration-confirmation-cookie";
import { getSupabasePublicServerClient } from "@/lib/networking/clients/supabase-public-server";

export async function rememberRegistrationConfirmation(email: string): Promise<boolean> {
  if (!isConfirmationEmail(email)) return false;

  await writePendingConfirmation(email, Date.now() + registrationResendIntervalMs);
  return true;
}

export async function resendRegistrationConfirmation(): Promise<{
  status: "sent" | "cooldown" | "expired" | "rate_limited" | "error";
  resendAfter?: number;
}> {
  const pending = await readPendingConfirmation();
  if (!pending) return { status: "expired" };

  const now = Date.now();
  if (now < pending.resendAfter) {
    return { status: "cooldown", resendAfter: pending.resendAfter };
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL?.trim() || (await headers()).get("origin");
  if (!origin) return { status: "error" };

  const resendAfter = now + registrationResendIntervalMs;
  try {
    const redirect = new URL("/login?confirmed=1", origin);
    if (redirect.protocol !== "https:" && redirect.protocol !== "http:") return { status: "error" };

    await writePendingConfirmation(pending.email, resendAfter, pending.expiresAt);

    const supabase = getSupabasePublicServerClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: pending.email,
      options: { emailRedirectTo: redirect.toString() }
    });

    if (!error) return { status: "sent", resendAfter };
    return { status: error.status === 429 ? "rate_limited" : "error", resendAfter };
  } catch {
    return { status: "error", resendAfter };
  }
}
