"use client";

import { useCallback, useEffect, useState } from "react";

import { requestOnboardingStatus } from "@/lib/networking/endpoints/onboarding";
import type { OnboardingStep } from "@/lib/networking/onboarding-status";

export function useCatalogOnboarding(businessId: string | null, userId: string | null, revision: number) {
  const scope = businessId && userId ? `${userId}:${businessId}` : null;
  const [status, setStatus] = useState<{ scope: string; step: OnboardingStep } | null>(null);
  const step = status && status.scope === scope ? status.step : null;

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
        setStatus((current) => current?.scope === scope ? current : null);
      }
    });
    return () => request.abort();
  }, [businessId, revision, scope, isComplete]);

  const recordCatalogOpening = useCallback(async () => {
    if (!scope || !businessId || step !== "catalog") return;
    const result = await requestOnboardingStatus(businessId, "POST");
    setStatus((current) => current?.scope === scope ? { scope, step: result.step } : current);
  }, [businessId, scope, step]);

  return { step, recordCatalogOpening };
}
