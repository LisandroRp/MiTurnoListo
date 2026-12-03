type MetaEvent = "PageView" | "CompleteRegistration";
type RegistrationResult = "authenticated" | "confirmation_required";
type AdvertisingConsent = "granted" | "denied";

type PixelQueue = ((...args: unknown[]) => void) & {
  callMethod?: (...args: unknown[]) => void;
  loaded: boolean;
  push: (...args: unknown[]) => void;
  queue: unknown[][];
  version: string;
};

declare global {
  interface Window {
    fbq?: PixelQueue;
    _fbq?: PixelQueue;
  }
}

export const metaRegistrationPath = "/login/registro-medicion";
export const advertisingConsentKey = "miturnolisto.advertising-consent.v1";
export const advertisingConsentChange = "miturnolisto:advertising-consent";
const registrationKey = "miturnolisto.pending-registration";
const registrationLifetimeMs = 30_000;
const pageViewKey = "miturnolistoMetaPageView";
const landingPaths = ["/", "/barberias", "/peluquerias", "/estetica"];
const landingAnchors = ["#como-funciona", "#planes"];

let ownPixel: PixelQueue | undefined;
let configuredPixelId: string | undefined;
let pixelGranted = false;
let forwardingRegistration = false;
let consentWriteFailed = false;

export function getMetaPixelId() {
  const pixelId = process.env.NEXT_PUBLIC_META_PIXEL_ID?.trim();
  return pixelId && /^\d+$/.test(pixelId) ? pixelId : undefined;
}

export function isMetaLanding(pathname: string) {
  return landingPaths.includes(pathname);
}

export function getAdvertisingConsent(): AdvertisingConsent | null {
  if (typeof window === "undefined" || consentWriteFailed) return null;

  try {
    const value = window.localStorage.getItem(advertisingConsentKey);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function setAdvertisingConsent(consent: AdvertisingConsent) {
  try {
    window.localStorage.setItem(advertisingConsentKey, consent);
    consentWriteFailed = false;
  } catch {
    // Revocation must still take effect if browser storage becomes unavailable.
    consentWriteFailed = true;
  }
  if (consent === "denied") {
    suspendMetaPixel();
    removeMetaCookies();
    clearRegistration();
  }
  window.dispatchEvent(new Event(advertisingConsentChange));
}

export function removeMetaCookies() {
  const labels = window.location.hostname.split(".");
  for (const name of ["_fbp", "_fbc"]) {
    const expiredCookie = `${name}=; Max-Age=0; Path=/`;
    document.cookie = expiredCookie;
    for (let offset = 0; offset < labels.length - 1; offset += 1) {
      document.cookie = `${expiredCookie}; Domain=${labels.slice(offset).join(".")}`;
    }
  }
}

export function isSafeMetaReferrer(referrer: string) {
  if (referrer === "") return true;

  try {
    const url = new URL(referrer);
    return (url.protocol === "https:" || url.protocol === "http:") &&
      referrer === `${url.origin}/`;
  } catch {
    return false;
  }
}

export function getMetaPageUrl(url: URL) {
  if (url.pathname === metaRegistrationPath) {
    return !url.search && !url.hash ? new URL(url) : null;
  }
  if (!isMetaLanding(url.pathname)) return null;

  const clean = new URL(url.pathname, url.origin);
  const clickIds = url.searchParams.getAll("fbclid");
  if (clickIds.length === 1 && /^[A-Za-z0-9_-]{1,512}$/.test(clickIds[0])) {
    clean.searchParams.set("fbclid", clickIds[0]);
  }
  if (landingAnchors.includes(url.hash)) clean.hash = url.hash;
  return clean;
}

function prepareMetaDocument() {
  if (typeof window === "undefined" || getAdvertisingConsent() !== "granted" ||
      !isSafeMetaReferrer(document.referrer)) return false;

  const url = getMetaPageUrl(new URL(window.location.href));
  if (!url) return false;
  if (url.pathname === metaRegistrationPath && !getPendingRegistration()) return false;

  if (url.href !== window.location.href) {
    try {
      // Keep the router's original campaign parameters available to GA.
      History.prototype.replaceState.call(window.history, window.history.state, "", url);
    } catch {
      return false;
    }
  }
  return true;
}

export function prepareMetaPixel() {
  if (!getMetaPixelId() || !prepareMetaDocument()) return false;
  if (ownPixel) return window.fbq === ownPixel;
  if (window.fbq || window._fbq) return false;

  const pixel: PixelQueue = Object.assign(function queuePixelCommand(...args: unknown[]) {
    if (pixel.callMethod) {
      pixel.callMethod(...args);
    } else {
      pixel.queue.push(args);
    }
  }, {
    queue: [] as unknown[][],
    push: (...args: unknown[]) => pixel(...args),
    loaded: true,
    version: "2.0"
  });
  ownPixel = window.fbq = window._fbq = pixel;
  return true;
}

export function suspendMetaPixel() {
  if (ownPixel && pixelGranted) {
    ownPixel("consent", "revoke");
    pixelGranted = false;
  }
}

export function activateMetaPixel() {
  const pixelId = getMetaPixelId();
  if (!pixelId || !ownPixel?.callMethod || !prepareMetaDocument() || window.fbq !== ownPixel) return false;

  if (!pixelGranted) {
    ownPixel("consent", "grant");
    pixelGranted = true;
  }
  if (!configuredPixelId) {
    ownPixel("set", "autoConfig", false, pixelId);
    ownPixel("init", pixelId);
    configuredPixelId = pixelId;
  }
  return configuredPixelId === pixelId;
}

export function trackMetaEvent(event: MetaEvent) {
  if (typeof window === "undefined" || !pixelGranted || !configuredPixelId || !ownPixel ||
      !prepareMetaDocument()) return false;

  const pathname = window.location.pathname;
  if (event === "PageView" && isMetaLanding(pathname)) {
    if (window.history.state?.[pageViewKey] === pathname) return false;

    try {
      window.history.replaceState({ ...window.history.state, [pageViewKey]: pathname }, "");
    } catch {
      return false;
    }
  } else if (event === "CompleteRegistration" && pathname === metaRegistrationPath) {
    if (!consumeRegistration()) return false;
  } else {
    return false;
  }

  ownPixel("trackSingle", configuredPixelId, event);
  return true;
}

export function recordMetaRegistrationSuccess(result: RegistrationResult) {
  if (typeof window === "undefined" || !getMetaPixelId() || getAdvertisingConsent() !== "granted") return;

  const url = new URL(window.location.href);
  const modes = url.searchParams.getAll("mode");
  const destinations = url.searchParams.getAll("next");
  if (url.pathname !== "/login" || url.hash || modes.length !== 1 || modes[0] !== "signup" ||
      destinations.length > 1 || (destinations.length === 1 && destinations[0] !== "/inicio")) return;

  try {
    window.sessionStorage.setItem(registrationKey, JSON.stringify({
      result,
      expiresAt: Date.now() + registrationLifetimeMs
    }));
  } catch {
    // Analytics must never interrupt account creation.
  }
}

export function getPendingRegistration(): RegistrationResult | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.sessionStorage.getItem(registrationKey);
    if (!raw) return null;
    const record = JSON.parse(raw);
    if (typeof record.expiresAt !== "number" || record.expiresAt <= Date.now() ||
        (record.result !== "authenticated" && record.result !== "confirmation_required")) {
      clearRegistration();
      return null;
    }
    return record.result;
  } catch {
    return null;
  }
}

export function clearRegistration() {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.removeItem(registrationKey);
  } catch {
    // Storage can be disabled.
  }
}

function consumeRegistration() {
  if (!getPendingRegistration()) return false;
  try {
    window.sessionStorage.removeItem(registrationKey);
    return true;
  } catch {
    return false;
  }
}

export function forwardMetaRegistration() {
  if (getAdvertisingConsent() !== "granted" || !getPendingRegistration()) return false;
  forwardingRegistration = true;
  window.location.replace(metaRegistrationPath);
  return true;
}

export function isForwardingMetaRegistration() {
  return forwardingRegistration || (getAdvertisingConsent() === "granted" && Boolean(getPendingRegistration()));
}
