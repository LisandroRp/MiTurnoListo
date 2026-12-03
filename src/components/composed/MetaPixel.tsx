"use client";

import Script from "next/script";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

import { MetaPixelConsent } from "@/components/composed/MetaPixelConsent";
import {
  activateMetaPixel,
  advertisingConsentChange,
  advertisingConsentKey,
  getAdvertisingConsent,
  getMetaPixelId,
  isMetaLanding,
  prepareMetaPixel,
  removeMetaCookies,
  suspendMetaPixel,
  trackMetaEvent
} from "@/lib/analytics/meta";

export function MetaPixel() {
  const pathname = usePathname();
  const [consent, setConsent] = useState<ReturnType<typeof getAdvertisingConsent> | undefined>(undefined);
  const [preparedPath, setPreparedPath] = useState<string | null>(null);
  const isLanding = isMetaLanding(pathname);
  const pixelId = getMetaPixelId();

  useEffect(() => {
    if (!pixelId) return;

    function syncConsent() {
      const current = getAdvertisingConsent();
      setConsent(current);
      if (current !== "granted") {
        setPreparedPath(null);
        suspendMetaPixel();
        removeMetaCookies();
      }
    }

    function syncStorage(event: StorageEvent) {
      if (event.key === null || event.key === advertisingConsentKey) syncConsent();
    }

    window.addEventListener(advertisingConsentChange, syncConsent);
    window.addEventListener("storage", syncStorage);
    window.addEventListener("pagehide", suspendMetaPixel);
    window.addEventListener("pageshow", syncConsent);
    syncConsent();

    return () => {
      window.removeEventListener(advertisingConsentChange, syncConsent);
      window.removeEventListener("storage", syncStorage);
      window.removeEventListener("pagehide", suspendMetaPixel);
      window.removeEventListener("pageshow", syncConsent);
      suspendMetaPixel();
    };
  }, [pixelId]);

  useEffect(() => {
    if (consent !== "granted" || !isLanding) return;

    function trackLanding() {
      const canLoad = prepareMetaPixel();
      setPreparedPath(canLoad ? pathname : null);
      if (canLoad && activateMetaPixel()) trackMetaEvent("PageView");
    }

    window.addEventListener("pageshow", trackLanding);
    trackLanding();
    return () => window.removeEventListener("pageshow", trackLanding);
  }, [consent, isLanding, pathname]);

  if (!pixelId || !isLanding || consent === undefined) return null;

  return (
    <>
      <MetaPixelConsent consent={consent} />
      {consent === "granted" && preparedPath === pathname ? (
        <MetaPixelScript onReady={() => {
          if (activateMetaPixel()) trackMetaEvent("PageView");
        }} />
      ) : null}
    </>
  );
}

export function MetaPixelScript({ onReady }: { onReady: () => void }) {
  return (
    <Script
      src="https://connect.facebook.net/en_US/fbevents.js"
      strategy="afterInteractive"
      referrerPolicy="strict-origin"
      onReady={onReady}
    />
  );
}
