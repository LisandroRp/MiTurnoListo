"use client";

import { useEffect, useRef } from "react";
import { usePathname, useSearchParams } from "next/navigation";

import { trackGooglePageView } from "@/lib/analytics/ga";
import { metaRegistrationPath } from "@/lib/analytics/meta";

export function GoogleAnalyticsPageViews() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lastTrackedUrl = useRef("");

  useEffect(() => {
    if (pathname === metaRegistrationPath) return;

    const queryString = searchParams.toString();
    const path = queryString ? `${pathname}?${queryString}` : pathname;
    const url = new URL(path, window.location.origin).toString();

    if (lastTrackedUrl.current === url) {
      return;
    }

    lastTrackedUrl.current = url;
    trackGooglePageView(url);
  }, [pathname, searchParams]);

  return null;
}
