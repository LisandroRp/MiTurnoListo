import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const site = "https://www.example.test";
const testPixelId = "10001";

class MemoryStorage {
  items = new Map();
  getItem(key) { return this.items.get(key) ?? null; }
  setItem(key, value) { this.items.set(key, value); }
  removeItem(key) { this.items.delete(key); }
}

async function mockBrowser(t, path = "/", { referrer = "", pixelId = testPixelId } = {}) {
  let url = new URL(path, site);
  const requests = [];
  const cookies = [];
  const localStorage = new MemoryStorage();
  const sessionStorage = new MemoryStorage();
  const location = {
    get href() { return url.href; },
    get pathname() { return url.pathname; },
    get hostname() { return url.hostname; },
    replace(value) { url = new URL(value, site); }
  };

  class TestHistory {
    state = null;
    replaceState(state, _title, value) {
      this.state = state;
      if (value) url = new URL(value, site);
    }
  }

  const history = new TestHistory();
  const browser = Object.assign(new EventTarget(), { location, history, localStorage, sessionStorage });
  const document = { referrer, set cookie(value) { cookies.push(value); } };
  const previousId = process.env.NEXT_PUBLIC_META_PIXEL_ID;
  if (pixelId) process.env.NEXT_PUBLIC_META_PIXEL_ID = pixelId;
  else delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
  Object.assign(globalThis, { window: browser, document, History: TestHistory });
  t.after(() => {
    delete globalThis.window;
    delete globalThis.document;
    delete globalThis.History;
    if (previousId === undefined) delete process.env.NEXT_PUBLIC_META_PIXEL_ID;
    else process.env.NEXT_PUBLIC_META_PIXEL_ID = previousId;
  });

  const meta = await import(`./meta.ts?case=${encodeURIComponent(t.name)}`);
  return {
    meta, browser, document, requests, cookies,
    loadSdk() {
      assert.equal(meta.prepareMetaPixel(), true);
      assert.equal(meta.activateMetaPixel(), false);
      browser.fbq.callMethod = (...args) => requests.push(args);
      assert.equal(meta.activateMetaPixel(), true);
    },
    navigate(pathname, state = null) {
      history.replaceState(state, "", pathname);
    }
  };
}

test("SSR can import the helper and has no browser tracking side effects", async () => {
  const meta = await import("./meta.ts?ssr");
  assert.equal(meta.getAdvertisingConsent(), null);
  assert.equal(meta.prepareMetaPixel(), false);
  assert.equal(meta.trackMetaEvent("PageView"), false);
  assert.equal(meta.getPendingRegistration(), null);
  assert.doesNotThrow(() => meta.recordMetaRegistrationSuccess("authenticated"));
});

test("explicit consent configures exactly one manual Pixel and revocation expires its cookies", async (t) => {
  const { meta, browser, requests, cookies, loadSdk } = await mockBrowser(t);
  assert.equal(meta.prepareMetaPixel(), false);
  assert.equal(browser.fbq, undefined);
  meta.setAdvertisingConsent("denied");
  assert.equal(meta.prepareMetaPixel(), false);
  assert.equal(meta.getAdvertisingConsent(), "denied");
  meta.setAdvertisingConsent("granted");
  loadSdk();
  assert.equal(meta.trackMetaEvent("PageView"), true);
  assert.equal(meta.activateMetaPixel(), true);
  meta.setAdvertisingConsent("denied");
  assert.equal(meta.prepareMetaPixel(), false);
  assert.equal(meta.trackMetaEvent("PageView"), false);
  assert.deepEqual(requests, [
    ["consent", "grant"],
    ["set", "autoConfig", false, testPixelId],
    ["init", testPixelId],
    ["trackSingle", testPixelId, "PageView"],
    ["consent", "revoke"]
  ]);
  for (const name of ["_fbp", "_fbc"]) {
    assert.ok(cookies.some((cookie) => cookie === `${name}=; Max-Age=0; Path=/`));
    assert.ok(cookies.some((cookie) => cookie.endsWith("Domain=example.test") && cookie.startsWith(name)));
  }
  meta.setAdvertisingConsent("granted");
  assert.equal(meta.activateMetaPixel(), true);
  assert.equal(meta.trackMetaEvent("PageView"), false);
  assert.equal(requests.filter(([command]) => command === "init").length, 1);
});

test("a blocked or changed consent store fails closed even with the SDK loaded", async (t) => {
  const { meta, browser, requests, loadSdk } = await mockBrowser(t);
  meta.setAdvertisingConsent("granted");
  loadSdk();
  browser.localStorage.setItem = () => { throw new Error("blocked"); };

  meta.setAdvertisingConsent("denied");
  assert.equal(meta.getAdvertisingConsent(), null);
  assert.equal(meta.activateMetaPixel(), false);
  assert.equal(meta.trackMetaEvent("PageView"), false);
  assert.deepEqual(requests.at(-1), ["consent", "revoke"]);
});

test("only allowed landing documents can track and campaign click IDs survive URL cleanup", async (t) => {
  const { meta, browser, document, requests, navigate, loadSdk } = await mockBrowser(t,
    "/peluquerias?fbclid=Ad_Click-0&utm_campaign=summer&name=example#access_token=test", {
      referrer: "https://www.facebook.com/"
    });
  meta.setAdvertisingConsent("granted");
  loadSdk();
  assert.equal(browser.location.href, `${site}/peluquerias?fbclid=Ad_Click-0`);
  assert.equal(meta.trackMetaEvent("PageView"), true);

  for (const path of ["/clinica", "/clinica/consulta", "/cancelar-turno/token", "/inicio", "/login", "/login/registro-confirmado", "/login/registro-medicion"]) {
    navigate(path);
    assert.equal(meta.prepareMetaPixel(), false);
    assert.equal(meta.trackMetaEvent("PageView"), false);
    assert.equal(meta.trackMetaEvent("CompleteRegistration"), false);
  }

  for (const referrer of [`${site}/clinica/consulta`, `${site}/?email=example`, `${site}/#token`]) {
    navigate("/");
    document.referrer = referrer;
    assert.equal(meta.prepareMetaPixel(), false);
    assert.equal(meta.trackMetaEvent("PageView"), false);
  }

  document.referrer = `${site}/`;
  navigate("/barberias?fbclid=one&fbclid=two#planes");
  assert.equal(meta.trackMetaEvent("PageView"), true);
  assert.equal(browser.location.href, `${site}/barberias#planes`);
  assert.equal(requests.filter(([command]) => command === "trackSingle").length, 2);
});

test("history marks prevent repeats across effect replay, refresh, and back-forward restores", async (t) => {
  const { meta, browser, requests, navigate, loadSdk } = await mockBrowser(t);
  meta.setAdvertisingConsent("granted");
  loadSdk();
  assert.equal(meta.trackMetaEvent("PageView"), true);
  assert.equal(meta.trackMetaEvent("PageView"), false);
  const firstEntry = browser.history.state;

  navigate("/estetica");
  assert.equal(meta.trackMetaEvent("PageView"), true);

  meta.suspendMetaPixel();
  assert.equal(meta.trackMetaEvent("PageView"), false);
  navigate("/", firstEntry);
  assert.equal(meta.activateMetaPixel(), true);
  assert.equal(meta.trackMetaEvent("PageView"), false);

  // A reload has a new helper instance and SDK but retains the history entry.
  delete browser.fbq;
  delete browser._fbq;
  const afterReload = await import("./meta.ts?reload");
  assert.equal(afterReload.prepareMetaPixel(), true);
  browser.fbq.callMethod = (...args) => requests.push(args);
  assert.equal(afterReload.activateMetaPixel(), true);
  assert.equal(afterReload.trackMetaEvent("PageView"), false);
  assert.equal(requests.filter(([command]) => command === "trackSingle").length, 2);
});

test("registration conversion requires a successful commercial signup and consumes its anonymous signal", async (t) => {
  const { meta, browser, requests, navigate, loadSdk } = await mockBrowser(t, "/login/registro-medicion");
  meta.setAdvertisingConsent("granted");
  assert.equal(meta.prepareMetaPixel(), false);
  assert.equal(meta.trackMetaEvent("CompleteRegistration"), false);

  for (const path of ["/login", "/login?mode=signup&next=%2Fclinica", "/login?mode=signup#access_token=test"]) {
    navigate(path);
    meta.recordMetaRegistrationSuccess("authenticated");
    assert.equal(meta.getPendingRegistration(), null);
  }

  navigate("/login?mode=signup&ref=test-referral");
  meta.recordMetaRegistrationSuccess("confirmation_required");
  const [signal] = browser.sessionStorage.items.values();
  assert.deepEqual(Object.keys(JSON.parse(signal)).sort(), ["expiresAt", "result"]);
  assert.equal(meta.forwardMetaRegistration(), true);
  assert.equal(browser.location.href, `${site}/login/registro-medicion`);
  loadSdk();
  assert.equal(meta.trackMetaEvent("PageView"), false);
  assert.equal(meta.trackMetaEvent("CompleteRegistration"), true);
  assert.equal(meta.getPendingRegistration(), null);
  assert.equal(meta.trackMetaEvent("CompleteRegistration"), false);
  assert.deepEqual(requests.at(-1), ["trackSingle", testPixelId, "CompleteRegistration"]);
});

test("expired or revoked registration signals and existing foreign Pixel bootstraps are rejected", async (t) => {
  const { meta, browser, navigate } = await mockBrowser(t, "/login?mode=signup");
  meta.setAdvertisingConsent("granted");
  t.mock.method(Date, "now", () => 1_000);
  meta.recordMetaRegistrationSuccess("authenticated");
  Date.now.mock.restore();
  navigate("/login/registro-medicion");
  assert.equal(meta.getPendingRegistration(), null);
  assert.equal(meta.prepareMetaPixel(), false);

  navigate("/login?mode=signup");
  meta.recordMetaRegistrationSuccess("authenticated");
  meta.setAdvertisingConsent("denied");
  assert.equal(meta.getPendingRegistration(), null);

  navigate("/");
  meta.setAdvertisingConsent("granted");
  browser.fbq = () => { assert.fail("another Pixel must not be initialized"); };
  assert.equal(meta.prepareMetaPixel(), false);
});

test("without a configured Pixel ID the helper never initializes a fallback", async (t) => {
  const { meta, browser } = await mockBrowser(t, "/", { pixelId: "" });
  meta.setAdvertisingConsent("granted");
  assert.equal(meta.prepareMetaPixel(), false);
  assert.equal(browser.fbq, undefined);
});

test("the App Router document boundary isolates registration and product URLs from the Pixel", () => {
  const src = new URL("../../", import.meta.url);
  const read = (file) => readFileSync(new URL(file, src), "utf8");
  assert.match(read("app/(commercial)/layout.tsx"), /<RootDocument analytics=/);
  assert.match(read("app/(product)/layout.tsx"), /<RootDocument>[\s\S]+<AuthProvider>[\s\S]+<SchedulingProvider/);
  assert.doesNotMatch(read("app/(product)/layout.tsx"), /MetaPixel/);
  const shared = read("app/_shared/RootDocument.tsx");
  assert.match(shared, /<GoogleAnalytics \/>/);
  assert.match(shared, /referrer: "strict-origin"/);
  assert.doesNotMatch(shared, /MetaPixel|AuthProvider|SchedulingProvider/);
  const component = read("components/composed/MetaPixel.tsx");
  assert.match(component, /import Script from "next\/script"/);
  assert.match(component, /addEventListener\("pagehide", suspendMetaPixel\)/);
  assert.match(component, /addEventListener\("pageshow", trackLanding\)/);
  assert.match(read("app/(commercial)/login/registro-medicion/page.tsx"), /index: false/);
  assert.doesNotMatch(read("app/(product)/login/registro-confirmado/page.tsx"), /MetaPixel|RegistrationMeasurement/);
  assert.doesNotMatch(read("features/auth/components/RegistrationMeasurement.tsx"), /resendRegistrationConfirmation|readPendingConfirmation/);
  const auth = read("features/auth/components/AuthProvider.tsx");
  assert.equal([...auth.matchAll(/recordMetaRegistrationSuccess\("/g)].length, 2);
  assert.doesNotMatch(read("features/scheduling/components/SchedulingProvider.tsx"), /trackMetaEvent/);
});
