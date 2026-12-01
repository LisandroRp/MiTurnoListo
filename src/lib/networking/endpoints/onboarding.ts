import { getAccessToken } from "@/lib/networking/endpoints/auth";
import type { OnboardingStatus } from "@/lib/networking/onboarding-status";

export async function requestOnboardingStatus(businessId: string, method: "GET" | "POST", signal?: AbortSignal) {
  const accessToken = await getAccessToken();
  const response = await fetch(`/api/onboarding?businessId=${encodeURIComponent(businessId)}`, {
    method,
    signal,
    cache: "no-store",
    headers: { Authorization: `Bearer ${accessToken}` }
  });
  if (!response.ok) throw new Error("Unable to update onboarding status.");
  return await response.json() as OnboardingStatus;
}
