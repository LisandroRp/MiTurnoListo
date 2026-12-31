"use client";

import { useCallback, useEffect, useState } from "react";

import { requestOnboardingStatus } from "@/lib/networking/endpoints/onboarding";
import type { OnboardingStep } from "@/lib/networking/onboarding-status";

export function useCatalogOnboarding(businessId: string | null, userId: string | null, revision: number) {
  const scope = businessId && userId ? `${userId}:${businessId}` : null;
  const [status, setStatus] = useState<{ scope: string; step: OnboardingStep | null } | null>(null);
  const step = status && status.scope === scope ? status.step : null;

  const failed = status?.scope === scope && status?.step === null;
  const [retryCount, setRetryCount] = useState(0);
  function retryStatus() {
    setStatus(null);
    setRetryCount((count) => count + 1);
  }

  const isComplete = step === "complete";
  useEffect(() => {
    if (!scope || !businessId || isComplete) return;
    const request = new AbortController();
    void requestOnboardingStatus(businessId, "GET", request.signal).then(({ step }) => {
      if (!request.signal.aborted) {
        setStatus((current) => current?.scope === scope && current.step === "complete" ? current : { scope, step });
      }
    }).catch(() => {
      if (!request.signal.aborted) {
        setStatus((current) => current?.scope === scope ? current : { scope, step: null });
      }
    });
    return () => request.abort();
  }, [businessId, revision, scope, isComplete, retryCount]);

  const completeWhatsAppSetup = useCallback(async () => {
    if (!scope || !businessId || step !== "catalog") return;
    const result = await requestOnboardingStatus(businessId, "POST");
    setStatus((current) => current?.scope === scope ? { scope, step: result.step } : current);
  }, [businessId, scope, step]);

  return { step, completeWhatsAppSetup, retryOnboardingStatus: failed ? retryStatus : undefined };
}
