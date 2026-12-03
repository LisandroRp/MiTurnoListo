import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import test from "node:test";

import ts from "typescript";
import * as configuration from "./registration-confirmation.ts";

const require = createRequire(import.meta.url);
const productPath = configuration.registrationConfirmationPath;
const registrationEmail = "registration@example.test";

function load(file, modules) {
  const path = new URL(file, import.meta.url).pathname;
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    fileName: path
  }).outputText;
  const loaded = new Module(path);
  loaded.require = (specifier) => modules[specifier] ?? require(specifier);
  loaded._compile(code, path);
  return loaded.exports;
}

function setup(t) {
  let now = 10_000;
  let resendError = null;
  const outboundMail = [];
  const entries = new Map();
  const cookieStore = {
    get: (name) => entries.get(name),
    set: (name, value, options) => entries.set(name, { value, options })
  };

  t.mock.method(Date, "now", () => now);
  const previousSiteUrl = process.env.NEXT_PUBLIC_SITE_URL;
  delete process.env.NEXT_PUBLIC_SITE_URL;
  t.after(() => {
    if (previousSiteUrl !== undefined) process.env.NEXT_PUBLIC_SITE_URL = previousSiteUrl;
  });

  const settings = {
    "next/headers": {
      cookies: async () => cookieStore,
      headers: async () => ({ get: (name) => name === "origin" ? "https://example.test" : null })
    },
    "@/features/auth/registration-confirmation": configuration
  };
  const receipt = load("./server/registration-confirmation-cookie.ts", { ...settings, "server-only": {} });
  const actions = load("./actions/registration-confirmation.ts", {
    ...settings,
    "@/features/auth/server/registration-confirmation-cookie": receipt,
    "@/lib/networking/clients/supabase-public-server": {
      getSupabasePublicServerClient: () => ({
        auth: { resend: async (input) => { outboundMail.push(input); return { error: resendError }; } }
      })
    }
  });

  return {
    receipt, actions, outboundMail, entries,
    advance: (milliseconds) => { now += milliseconds; },
    limitResend: () => { resendError = { status: 429, message: registrationEmail }; }
  };
}

test("a receipt sets a private cookie on the confirmation URL and rejects invalid addresses", async (t) => {
  const { receipt, actions, entries } = setup(t);
  assert.equal(await actions.rememberRegistrationConfirmation("invalid"), false);
  assert.equal(entries.size, 0);
  assert.equal(await actions.rememberRegistrationConfirmation(registrationEmail), true);
  const [cookie] = entries.values();
  assert.equal(cookie.options.path, productPath);
  assert.equal(cookie.options.domain, undefined);
  assert.equal(cookie.options.httpOnly, true);
  assert.equal(cookie.options.sameSite, "strict");
  assert.equal(cookie.options.secure, process.env.NODE_ENV === "production");
  assert.equal(cookie.options.expires.getTime(), Date.now() + 15 * 60 * 1000);
  assert.equal((await receipt.readPendingConfirmation()).email, registrationEmail);
});

test("retries reuse the saved email and enforce the same thirty-second window after a reload", async (t) => {
  const { receipt, actions, advance, outboundMail } = setup(t);
  assert.deepEqual(await actions.resendRegistrationConfirmation(), { status: "expired" });
  await actions.rememberRegistrationConfirmation(registrationEmail);
  advance(29_999);
  assert.deepEqual(await actions.resendRegistrationConfirmation(), { status: "cooldown", resendAfter: 40_000 });
  assert.equal(outboundMail.length, 0);
  advance(1);
  assert.deepEqual(await actions.resendRegistrationConfirmation(), { status: "sent", resendAfter: 70_000 });
  assert.equal((await receipt.readPendingConfirmation()).resendAfter, 70_000);
  assert.deepEqual(outboundMail, [{
    type: "signup",
    email: registrationEmail,
    options: { emailRedirectTo: "https://example.test/login?confirmed=1" }
  }]);
  assert.deepEqual(await actions.resendRegistrationConfirmation(), { status: "cooldown", resendAfter: 70_000 });
  advance(30_000);
  assert.deepEqual(await actions.resendRegistrationConfirmation(), { status: "sent", resendAfter: 100_000 });
  assert.equal(outboundMail.length, 2);
  advance(15 * 60 * 1000);
  assert.deepEqual(await actions.resendRegistrationConfirmation(), { status: "expired" });
});

test("the receipt never serializes the email and requires a pending confirmation", async () => {
  const { RegistrationConfirmation } = load("./components/RegistrationConfirmation.tsx", {
    react: { useEffect: () => {}, useState: (initial) => [initial, () => {}] },
    "next/link": { default: "link" },
    "next/navigation": { useRouter: () => ({}) },
    "@/components/composed/BrandMark": { BrandMark: "brand" },
    "@/components/ui/Button": { Button: "button" },
    "@/components/ui/Card": { Card: "card" },
    "@/features/auth/actions/registration-confirmation": {}
  });

  let pending = { email: registrationEmail, resendAfter: 10_000 };
  const redirectCalls = [];
  const { default: Page } = load("../../app/(product)/login/registro-confirmado/page.tsx", {
    "next/navigation": {
      redirect: (path) => { redirectCalls.push(path); throw new Error("redirect"); }
    },
    "@/features/auth/components/RegistrationConfirmation": { RegistrationConfirmation },
    "@/features/auth/server/registration-confirmation-cookie": {
      readPendingConfirmation: async () => pending
    }
  });

  const receipt = await Page();
  assert.deepEqual(receipt.props, { resendAfter: 10_000 });
  const success = JSON.stringify(RegistrationConfirmation(receipt.props));
  assert.match(success, /¡Felicitaciones! Tu cuenta ya está creada/);
  assert.match(success, /Reenviar correo/);
  assert.match(success, /Iniciar sesión/);
  assert.match(success, /"size":"lg"/);
  assert.doesNotMatch(success, /registration@example\.test/);

  pending = null;
  await assert.rejects(Page, /redirect/);
  assert.deepEqual(redirectCalls, ["/login?mode=confirm"]);
});

test("a provider rate limit keeps the cooldown and omits the provider error details", async (t) => {
  const { actions, advance, limitResend } = setup(t);
  await actions.rememberRegistrationConfirmation(registrationEmail);
  advance(30_000);
  limitResend();

  assert.deepEqual(await actions.resendRegistrationConfirmation(), {
    status: "rate_limited",
    resendAfter: 70_000
  });
  assert.deepEqual(await actions.resendRegistrationConfirmation(), { status: "cooldown", resendAfter: 70_000 });
});

test("a successful pending signup opens the receipt with or without Meta consent", async () => {
  for (const consent of [false, true]) {
    const calls = [];
    const fields = ["Example business", registrationEmail, "test-password", "test-password", true];
    const { SignUpForm } = load("./components/SignUpForm.tsx", {
      react: { useState: (initial) => [fields.length ? fields.shift() : initial, () => {}] },
      "next/link": { default: "link" },
      "next/navigation": { useRouter: () => ({ replace: (path) => calls.push(["replace", path]) }) },
      "@/components/ui/Button": { Button: "button" },
      "@/components/ui/CheckboxField": { CheckboxField: "checkbox" },
      "@/components/ui/TextField": { TextField: "field" },
      "@/features/auth/registration-confirmation": configuration,
      "@/features/auth/components/EmailConfirmationResendButton": { EmailConfirmationResendButton: "resend" },
      "@/features/auth/components/AuthProvider": {
        useAuth: () => ({ signUp: async () => ({ status: "confirmation_required", email: registrationEmail }) })
      },
      "@/features/auth/actions/registration-confirmation": {
        rememberRegistrationConfirmation: async (email) => { calls.push(["remember", email]); return true; }
      },
      "@/lib/analytics/meta": {
        forwardMetaRegistration: () => { calls.push(["measurement", consent]); return consent; },
        clearRegistration: () => {}
      }
    });

    await SignUpForm({ nextPath: "/inicio" }).props.onSubmit({ preventDefault() {} });

    assert.deepEqual(calls, [
      ["remember", registrationEmail],
      ["measurement", consent],
      ...(consent ? [] : [["replace", productPath]])
    ]);
  }
});
