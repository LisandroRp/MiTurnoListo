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
    "@/components/composed/useDualActionVisibility": { useDualActionVisibility: () => ({}) },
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
  return { render, completed, leaves: () => leaves, modal: () => nodes().find((node) => node.type === "ShareCatalogModal"), share: () => nodes().find((node) => node.props?.children === messages.es.services.shareCatalogAction) };
}

test("the direct catalog link opens the existing modal and finishes onboarding before copying or closing", () => {
  const previous = globalThis.window;
  globalThis.window = browser();
  try {
    const app = setupServices({ startsInCatalogShareMode: true });
    assert.equal(app.modal().props.catalogUrl, "https://example.com/my-business");
    assert.deepEqual(app.completed, ["opened"]);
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
    assert.deepEqual(app.completed, ["opened"]);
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

test("opening the regular catalog modal also finishes onboarding and keeps its close action working", () => {
  const previous = globalThis.window;
  globalThis.window = browser();
  try {
    const app = setupServices();
    app.share().props.onClick();
    app.render();
    assert.ok(app.modal());
    assert.deepEqual(app.completed, ["opened"]);
    app.modal().props.onClose();
    app.render();
    assert.equal(app.modal(), undefined);
    assert.equal(app.leaves(), 0);
  } finally {
    globalThis.window = previous;
  }
});
