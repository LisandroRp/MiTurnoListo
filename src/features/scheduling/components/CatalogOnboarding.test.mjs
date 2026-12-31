import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import test from "node:test";
import ts from "typescript";
import { messages } from "../i18n/messages.ts";

const require = createRequire(import.meta.url);

function createLoader(modules) {
  const cache = new Map();
  function load(path) {
    const url = new URL(path, import.meta.url);
    if (cache.has(url.pathname)) return cache.get(url.pathname);
    const loaded = new Module(url.pathname);
    loaded.require = (name) => {
      if (name in modules) return modules[name];
      if (name.startsWith("@/components/")) {
        return new Proxy({}, { get: (_, key) => key === "cx" ? (...values) => values.filter(Boolean).join(" ") : key });
      }
      if (name.startsWith("@/")) return load(`../../../${name.slice(2)}.ts`);
      return require(name);
    };
    loaded._compile(ts.transpileModule(readFileSync(url, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }
    }).outputText, url.pathname);
    cache.set(url.pathname, loaded.exports);
    return loaded.exports;
  }
  return load;
}

function browser() {
  const events = new EventTarget();
  return Object.assign(events, {
    location: { origin: "https://example.com" }
  });
}

function setupServices(overrides = {}) {
  let cursor = 0;
  let effects = [];
  const states = [];
  const completed = [];
  let leaves = 0;
  let tree;
  const modules = {
    react: {
      useState: (initial) => {
        const index = cursor++;
        if (!(index in states)) states[index] = typeof initial === "function" ? initial() : initial;
        return [states[index], (value) => { states[index] = value; }];
      },
      useRef: (initial) => ({ current: initial }),
      useEffect: (effect) => effects.push(effect)
    },
    "@/components/composed/useDualActionVisibility": { useDualActionVisibility: () => ({ topRef: {}, bottomRef: {} }) },
    "@/features/scheduling/components/ServicesView/ShareResourceModal": { ShareCatalogModal: "ShareCatalogModal", ShareServiceModal: "ShareServiceModal" },
    "@/features/scheduling/components/PlanLimitIndicator": { PlanLimitIndicator: "PlanLimitIndicator" },
    "@/features/scheduling/components/AvailabilityEditor": {},
    "@/features/scheduling/components/employeeColors": { employeeColorClasses: {} },
    "@/lib/networking/endpoints/scheduling": { createNewServiceDraft: () => ({}) }
  };
  const { ServicesView } = createLoader(modules)("./ServicesView.tsx");
  const props = {
    messages: messages.es, businessId: "business", businessSlug: "my-business", subscriptionTier: "unlimited",
    employees: [{ id: "person", name: "Person", isVisible: true }],
    services: [{ id: "service", name: "Service", durationMinutes: 30, price: 100, paymentMethod: "cash", employeeIds: ["person"] }],
    appointments: [], onCatalogOpen: () => completed.push("opened"), onLeaveSetupCreation: () => leaves++, ...overrides
  };
  function nodes(node = tree) {
    if (!node || typeof node !== "object") return [];
    return [node, ...[node.props?.children, node.props?.actions].flat(Infinity).filter((child) => child && typeof child === "object").flatMap((child) => nodes(child))];
  }
  function render(updates = {}) {
    Object.assign(props, updates);
    cursor = 0;
    effects = [];
    tree = ServicesView(props);
    effects.forEach((effect) => effect());
  }
  render();
  return { render, nodes, completed, leaves: () => leaves, modal: () => nodes().find((node) => node.type === "ShareCatalogModal"), share: () => nodes().find((node) => node.props?.children === messages.es.services.shareCatalogAction) };
}

test("the direct catalog link opens the existing modal without completing WhatsApp setup", () => {
  const previous = globalThis.window;
  globalThis.window = browser();
  try {
    const app = setupServices({ startsInCatalogShareMode: true });
    assert.equal(app.modal().props.catalogUrl, "https://example.com/my-business");
    assert.deepEqual(app.completed, []);
    app.modal().props.onClose();
    assert.equal(app.leaves(), 1);
    app.render({ startsInCatalogShareMode: false });
    assert.equal(app.modal(), undefined);
  } finally {
    globalThis.window = previous;
  }
});

test("catalog sharing also opens after navigation on an already mounted services page", () => {
  const previous = globalThis.window;
  globalThis.window = browser();
  try {
    const app = setupServices();
    assert.equal(app.modal(), undefined);
    assert.deepEqual(app.completed, []);
    app.render({ startsInCatalogShareMode: true });
    assert.ok(app.modal());
    assert.deepEqual(app.completed, []);
  } finally {
    globalThis.window = previous;
  }
});

test("direct catalog sharing waits for both setup resources and a business", () => {
  for (const overrides of [{ employees: [] }, { services: [] }, { businessId: null }, { services: [{ isArchived: true }] }]) {
    const app = setupServices({ startsInCatalogShareMode: true, ...overrides });
    assert.equal(app.modal(), undefined);
    assert.deepEqual(app.completed, []);
  }
});

test("opening the regular catalog modal keeps setup pending and keeps its close action working", () => {
  const previous = globalThis.window;
  globalThis.window = browser();
  try {
    const app = setupServices();
    app.share().props.onClick();
    app.render();
    assert.ok(app.modal());
    assert.deepEqual(app.completed, []);
    app.modal().props.onClose();
    app.render();
    assert.equal(app.modal(), undefined);
    assert.equal(app.leaves(), 0);
  } finally {
    globalThis.window = previous;
  }
});

test("empty public results distinguish active, visible and assigned staff within plan limits", (context) => {
  const previous = globalThis.window;
  globalThis.window = browser();
  context.after(() => { globalThis.window = previous; });
  const service = { id: "s", name: "Service", isVisible: true, employeeIds: ["a"], addons: [], schedule: {} };
  const person = { id: "a", name: "A", isVisible: true };
  const cases = [
    [[], [service], "noStaff"],
    [[{ ...person, isArchived: true }], [service], "noStaff"],
    [[{ ...person, isVisible: false }], [service], "hiddenStaff"],
    [[person], [{ ...service, isVisible: false }], "noPublicServices"],
    [[person], [{ ...service, employeeIds: [] }], "noAssignments"],
    [[person, { id: "b", name: "B", isVisible: true }], [{ ...service, employeeIds: ["b"] }], "noAssignments"],
    [[person], [service], "checkFailed"]
  ];
  for (const [employees, services, reason] of cases) {
    const app = setupServices({ employees, services, subscriptionTier: "free", validateCatalog: true });
    app.share().props.onClick();
    app.render();
    assert.equal(app.modal().props.emptyCatalogReason, reason);
    if (reason === "noAssignments") {
      app.modal().props.onAssignStaff();
      app.render();
      const progress = app.nodes().find((node) => node.type === "StepProgress");
      assert.equal(progress.props.steps[progress.props.currentStepIndex].id, "staff");
    }
  }
});

test("catalog verification checks public staff, payments, quota and bookable hours", async () => {
  const schedule = Object.fromEntries(["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"]
    .map((day) => [day, [{ start: "13:00", end: "14:00" }]]));
  const catalog = { services: [] };
  const data = {
    timeZone: "UTC", fullMonths: [], businessDayBlocks: [], appointments: [],
    employees: [{ id: "staff", schedule }],
    service: { id: "service", employeeIds: ["staff"], inheritEmployeeHours: true, schedule,
      paymentMethod: "cash", durationMinutes: 30, capacity: 1, reservationLeadMinutes: 0 },
    paymentSettings: { mercadoPago: { isConfigured: false }, transfers: { accountHolder: "", cbu: "", alias: "" } }
  };
  const { checkCatalog } = createLoader({
    "@/lib/networking/endpoints/public-services": { getPublicServicesPayload: async () => catalog },
    "@/lib/networking/endpoints/public-booking": { getPublicBookingPayload: async () => data },
    "@/lib/networking/utils/date-time": { businessClock: () => new Date(2026, 11, 27, 12) }
  })("../check-catalog.ts");
  const check = () => checkCatalog("studio");
  assert.equal(await check(), "noPublicServices");
  catalog.services.push(data.service);
  assert.equal(await check(), "ready");
  data.fullMonths = ["2026-12"];
  assert.equal(await check(), "ready");
  data.fullMonths.push("2027-01", "2027-02");
  assert.equal(await check(), "noFutureSlots");
  data.fullMonths = [];
  data.service.durationMinutes = 90;
  assert.equal(await check(), "noFutureSlots");
  data.service.paymentMethod = "card";
  assert.equal(await check(), "noPayment");
});

test("failed onboarding status can be retried and a completed status stops requests", async () => {
  const states = [];
  let cursor;
  let effect;
  let calls = 0;
  const { useCatalogOnboarding: runOnboardingHook } = createLoader({
    react: {
      useCallback: (callback) => callback,
      useEffect: (callback) => { effect = callback; },
      useState: (initial) => {
        const index = cursor++;
        if (!(index in states)) states[index] = initial;
        return [states[index], (next) => { states[index] = typeof next === "function" ? next(states[index]) : next; }];
      }
    },
    "@/lib/networking/endpoints/onboarding": {
      requestOnboardingStatus: async () => {
        if (++calls === 1) throw new Error("Unavailable");
        return { step: "complete" };
      }
    }
  })("./useCatalogOnboarding.ts");
  function renderOnboarding() {
    cursor = 0;
    return runOnboardingHook("business", "user", 0);
  }
  assert.equal(renderOnboarding().step, null);
  effect();
  await new Promise(setImmediate);
  renderOnboarding().retryOnboardingStatus();
  assert.equal(renderOnboarding().retryOnboardingStatus, undefined);
  effect();
  await new Promise(setImmediate);
  assert.equal(renderOnboarding().step, "complete");
  effect();
  assert.equal(calls, 2);
});

test("both catalog entry points check readiness until onboarding is complete", () => {
  for (const startsInCatalogShareMode of [true, false]) {
    for (const onboardingStep of [null, "professional", "enable-professional", "service", "catalog", "complete"]) {
      const page = createLoader({
        "@/features/scheduling/components/ServicesView": { ServicesView: "ServicesView" },
        "@/features/scheduling/components/useSetupCreation": { useSetupCreation: () => ({ startsInCatalogShareMode }) },
        "@/features/scheduling/components/SchedulingProvider": {
          useScheduling: () => ({
            onboardingStep, profile: {}, paymentSettings: { transfers: { accountHolder: "" }, mercadoPago: {} }
          })
        }
      })("../../../app/(product)/(dashboard)/servicios/page.tsx").default;
      assert.equal(page().props.validateCatalog, onboardingStep === null ? null : onboardingStep !== "complete");
    }
  }
});

test("real verification shows actionable issues and completion dismisses them without another check", async (context) => {
  const effects = [];
  let verification = null;
  let response;
  const checkCatalog = context.mock.fn(async () => response);
  const render = createLoader({
    react: {
      useEffect: (effect) => effects.push(effect),
      useState: (value) => value === null ? [verification, (next) => { verification = next; }] : [value, () => {}]
    },
    "next/image": "Image", "next/link": "Link", qrcode: {},
    "@/features/scheduling/check-catalog": { checkCatalog }
  })("./ServicesView/ShareResourceModal/ShareResourceModal.tsx").ShareResourceModal;
  for (const result of ["noStaff", "hiddenStaff", "noPublicServices", "noAssignments", "noPayment", "noFutureSlots", "checkFailed"]) {
    const empty = ["noStaff", "hiddenStaff", "noPublicServices", "noAssignments"].includes(result);
    response = empty ? "noPublicServices" : result;
    const props = { catalog: true, messages: messages.es, url: "https://example.com/studio", validateCatalog: true,
      emptyCatalogReason: empty ? result : "checkFailed" };
    verification = null;
    effects.length = 0;
    const calls = checkCatalog.mock.callCount();
    assert.equal(render(props).props.children[1].props.role, "status");
    effects[0]();
    await Promise.resolve();
    const [, body, footer] = render(props).props.children;
    if (result === "noFutureSlots") {
      assert.equal(footer.props.children[0].props.children, messages.es.services.noFutureSlots);
    } else {
      const [alert, action] = body.props.children;
      const copy = messages.es.services.catalogIssues[result];
      assert.equal(alert.props.role, "alert");
      assert.equal(alert.props.children[1].props.children, copy.title);
      assert.equal(alert.props.children[2].props.children, copy.description);
      assert.equal(action.props.children[0], copy.action);
      if (["noStaff", "hiddenStaff"].includes(result)) assert.equal(action.props.href, "/personal");
      if (result === "noPayment") assert.equal(action.props.href, "/metodos-de-pago");
      assert.equal(footer, false);
    }
    effects.length = 0;
    const shared = render({ ...props, validateCatalog: false });
    effects[0]();
    assert.equal(shared.props.children[2].props.children[1].type, "Link");
    assert.doesNotMatch(shared.props.children[2].props.children[1].props.className, /button-bounce/);
    assert.equal(checkCatalog.mock.callCount(), calls + 1);
  }
});

test("completed onboarding shares immediately and pending onboarding checks readiness", async (context) => {
  const effects = [];
  const checks = [];
  let verification = null;
  const generateQr = context.mock.fn(async () => "data:image/png;base64,abc");
  const setVerification = (value) => { verification = value; };
  const render = createLoader({
    react: {
      useEffect: (effect) => effects.push(effect),
      useState: (value) => {
        if (value === null) return [verification, setVerification];
        return [value === "" ? "data:image/png;base64,abc" : value, () => {}];
      }
    },
    "next/image": "Image", "next/link": "Link", qrcode: { toDataURL: generateQr },
    "@/features/scheduling/check-catalog": {
      checkCatalog: async (business) => { checks.push(business); return "ready"; }
    }
  })("./ServicesView/ShareResourceModal/ShareResourceModal.tsx").ShareResourceModal;
  const props = { catalog: true, messages: messages.es, url: "https://example.com/studio" };
  const waiting = render({ ...props, validateCatalog: null });
  assert.equal(waiting.props.children[1].props.role, "status");
  assert.equal(waiting.props.children[1].props.children[1].props.children, messages.es.services.loadingSetup);
  assert.equal(waiting.props.children[2], false);
  effects.forEach((effect) => effect());
  assert.deepEqual(checks, []);
  assert.equal(generateQr.mock.callCount(), 0);
  effects.length = 0;
  const retryOnboardingStatus = context.mock.fn();
  const failed = render({ ...props, validateCatalog: null, retryOnboardingStatus });
  failed.props.children[1].props.children[1].props.onClick();
  assert.equal(retryOnboardingStatus.mock.callCount(), 1);
  effects.length = 0;
  const actions = render(props).props.children.at(-1).props.children;
  effects[0]();
  assert.deepEqual(checks, []);
  const [, whatsapp, options] = actions;
  assert.equal(whatsapp.props.href, "/mensajes?setup=share-catalog");
  assert.match(whatsapp.props.className, /hover:brightness-90/);
  assert.doesNotMatch(whatsapp.props.className, /button-bounce/);
  assert.match(options.props.className, /grid-cols-2/);
  const [copy, download] = options.props.children;
  assert.equal(copy.props.variant, download.props.variant);
  assert.equal(copy.props.className, download.props.className);
  const previous = globalThis.document;
  context.after(() => {
    if (previous) globalThis.document = previous;
    else delete globalThis.document;
  });
  const anchor = { click: context.mock.fn() };
  globalThis.document = { createElement: () => anchor };
  download.props.onClick();
  assert.equal(anchor.download, "catalogo.png");
  assert.equal(anchor.href, "data:image/png;base64,abc");
  assert.equal(anchor.click.mock.callCount(), 1);
  assert.equal(actions.at(-1).props.href, props.url);
  assert.equal(actions.at(-1).props.target, "_blank");
  assert.match(actions.at(-1).props.className, /hover:bg-brand-soft/);

  effects.length = 0;
  const setupProps = { ...props, validateCatalog: true };
  const setup = render(setupProps);
  effects[0]();
  effects[1]();
  assert.deepEqual(checks, ["studio"]);
  const [, loading, hiddenActions] = setup.props.children;
  assert.equal(loading.props.role, "status");
  assert.match(setup.props.className, /min-h-\[min\(100cqw,36rem,calc\(100dvh-2rem\)\)\]/);
  assert.match(loading.props.className, /content-center-safe justify-items-center gap-4/);
  const [spinner, label] = loading.props.children;
  assert.match(spinner.props.className, /border-brand.*animate-spin/);
  assert.equal(spinner.props["aria-hidden"], "true");
  assert.equal(label.props.children, messages.es.services.checking);
  assert.match(label.props.className, /font-normal text-muted/);
  assert.equal(hiddenActions, false);
  assert.equal(generateQr.mock.callCount(), 0);
  await Promise.resolve();
  assert.deepEqual(verification, { url: props.url, result: "ready" });

  for (const result of ["ready", "noFutureSlots", "noPayment", "noPublicServices", "checkFailed"]) {
    effects.length = 0;
    verification = { url: props.url, result };
    const [, content, footer] = render(setupProps).props.children;
    const calls = generateQr.mock.callCount();
    effects[1]();
    if (result === "ready" || result === "noFutureSlots") {
      assert.equal(generateQr.mock.callCount(), calls + 1);
      assert.equal(generateQr.mock.calls.at(-1).arguments[1].type, "image/png");
      assert.equal(content.props.children[0].type, "Image");
      assert.equal(footer.props.children[1].type, "Link");
      assert.match(footer.props.children[1].props.className, /button-bounce/);
    } else {
      assert.equal(generateQr.mock.callCount(), calls);
      assert.equal(content.props.children[0].props.children[1].props.children, messages.es.services.catalogIssues[result].title);
      if (result === "noPublicServices") {
        const onAssignStaff = context.mock.fn();
        const [, body] = render({ ...setupProps, emptyCatalogReason: "noAssignments", onAssignStaff }).props.children;
        body.props.children[1].props.onClick();
        assert.equal(onAssignStaff.mock.callCount(), 1);
      }
      if (result === "checkFailed") {
        content.props.children[1].props.onClick();
        effects.length = 0;
        assert.equal(render(setupProps).props.children[1].props.role, "status");
        effects[0]();
        assert.deepEqual(checks, ["studio", "studio"]);
        await Promise.resolve();
        assert.equal(verification.result, "ready");
      }
      assert.equal(footer, false);
    }
  }
});
