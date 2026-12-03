import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { RegistrationConfirmation } from "@/features/auth/components/RegistrationConfirmation";
import { readPendingConfirmation } from "@/features/auth/server/registration-confirmation-cookie";

export const metadata: Metadata = {
  title: "Confirmación de registro",
  robots: { index: false, follow: false }
};

export default async function RegistrationConfirmationPage() {
  const pending = await readPendingConfirmation();
  if (!pending) redirect("/login?mode=confirm");
  return <RegistrationConfirmation resendAfter={pending.resendAfter} />;
}
