"use client";

import { useEffect, useRef, useState } from "react";

import { MetaPixelScript } from "@/components/composed/MetaPixel";
import { WorkspaceLoadingState } from "@/components/composed/WorkspaceLoadingState";
import { registrationConfirmationPath } from "@/features/auth/registration-confirmation";
import {
  activateMetaPixel,
  advertisingConsentChange,
  advertisingConsentKey,
  clearRegistration,
  getAdvertisingConsent,
  getPendingRegistration,
  prepareMetaPixel,
  trackMetaEvent
} from "@/lib/analytics/meta";

function continueRegistration(destination: string) {
  clearRegistration();
  window.location.replace(destination);
}

export function RegistrationMeasurement() {
  const [destination, setDestination] = useState<string | null>(null);
  const continueTimer = useRef<number>(undefined);

  useEffect(() => {
    function syncConsent() {
      if (getAdvertisingConsent() === "granted") return;
      setDestination(null);
      clearRegistration();
    }

    window.addEventListener(advertisingConsentChange, syncConsent);
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === advertisingConsentKey) syncConsent();
    }
    window.addEventListener("storage", onStorage);

    const readSignal = window.setTimeout(() => {
      const pending = getPendingRegistration();
      const target = pending === "authenticated" ? "/inicio" : registrationConfirmationPath;
      if (!pending || !prepareMetaPixel()) {
        continueRegistration(target);
        return;
      }

      setDestination(target);
      continueTimer.current = window.setTimeout(() => continueRegistration(target), 1500);
    }, 0);

    return () => {
      window.clearTimeout(readSignal);
      window.clearTimeout(continueTimer.current);
      window.removeEventListener(advertisingConsentChange, syncConsent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function onReady() {
    if (destination && activateMetaPixel() && trackMetaEvent("CompleteRegistration")) {
      window.clearTimeout(continueTimer.current);
      continueTimer.current = window.setTimeout(() => continueRegistration(destination), 250);
    }
  }

  return (
    <>
      <WorkspaceLoadingState title="Preparando el siguiente paso…" />
      {destination ? <MetaPixelScript onReady={onReady} /> : null}
    </>
  );
}
