import "server-only";

import { cookies } from "next/headers";

import { registrationConfirmationPath } from "@/features/auth/registration-confirmation";

const cookieName = "miturnolisto-registration-confirmation";
const confirmationLifetimeMs = 15 * 60 * 1000;

type PendingConfirmation = {
  email: string;
  resendAfter: number;
  expiresAt: number;
};

export function isConfirmationEmail(value: unknown): value is string {
  return typeof value === "string" && value.length <= 254 && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
}

export async function readPendingConfirmation(): Promise<PendingConfirmation | null> {
  const raw = (await cookies()).get(cookieName)?.value;
  if (!raw) return null;

  try {
    const { email, resendAfter, expiresAt } = JSON.parse(raw) as Partial<PendingConfirmation>;
    if (
      !isConfirmationEmail(email) ||
      typeof resendAfter !== "number" || !Number.isSafeInteger(resendAfter) ||
      typeof expiresAt !== "number" || !Number.isSafeInteger(expiresAt) ||
      expiresAt <= Date.now() || expiresAt > Date.now() + confirmationLifetimeMs
    ) return null;

    return { email, resendAfter, expiresAt };
  } catch {
    return null;
  }
}

export async function writePendingConfirmation(email: string, resendAfter: number, expiresAt = Date.now() + confirmationLifetimeMs) {
  const store = await cookies();
  store.set(cookieName, JSON.stringify({ email, resendAfter, expiresAt }), {
    expires: new Date(expiresAt),
    httpOnly: true,
    path: registrationConfirmationPath,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production"
  });
}
