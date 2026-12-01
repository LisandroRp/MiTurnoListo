import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module from "node:module";
import test from "node:test";
import ts from "typescript";

const routeUrl = new URL("./route.ts", import.meta.url);
const { outputText } = ts.transpileModule(readFileSync(routeUrl, "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS }
});

function setup(rows = {}, membership = "owner") {
  const writes = [];
  const data = {
    businesses: [{ id: "business", onboarding_completed_at: null }],
    business_memberships: [{ business_id: "business", user_id: "user", role: membership }],
    appointments: [],
    employees: [],
    services: [],
    ...rows
  };

  function from(table) {
    let result = data[table];
    let update;
    const query = {
      select: () => query,
      eq: (key, value) => { result = result.filter((row) => row[key] === value); return query; },
      is: (key, value) => query.eq(key, value),
      order: (key) => { result = [...result].sort((a, b) => Number(b[key]) - Number(a[key])); return query; },
      limit: (limit) => { result = result.slice(0, limit); return query; },
      maybeSingle: async () => ({ data: result[0] ?? null }),
      single: async () => ({ data: result[0] }),
      update: (value) => { update = value; return query; },
      then(resolve) {
        if (update) {
          for (const row of result) {
            writes.push(update);
            Object.assign(row, update);
          }
        }
        resolve({ data: result });
      }
    };
    return query;
  }

  const route = new Module(routeUrl.pathname);
  route.require = (name) => {
    if (name === "next/server") return { NextResponse: Response };
    assert.equal(name, "@/lib/networking/clients/supabase-admin");
    return { getSupabaseAdminClient: () => ({
      from,
      auth: { getUser: async (token) => ({ data: { user: token.startsWith("session-") ? { id: "user" } : null } }) }
    }) };
  };
  route._compile(outputText, routeUrl.pathname);

  async function call(method = "GET", { token = "session-one", businessId = "business" } = {}) {
    const nextUrl = new URL("https://example.com/api/onboarding");
    nextUrl.searchParams.set("businessId", businessId);
    const response = await route.exports[method]({ nextUrl, headers: new Headers({ authorization: `Bearer ${token}` }) });
    return { code: response.status, body: await response.json() };
  }
  return { data, writes, call, step: async (options) => (await call("GET", options)).body.step };
}

const professional = { business_id: "business", is_active: true, is_public: true };
const service = { business_id: "business", is_active: true };

test("the server returns the first incomplete step and rejects premature catalog completion", async () => {
  const app = setup({ services: [{ ...service, is_active: false }, { ...service, business_id: "other" }] });
  assert.equal(await app.step(), "professional");
  assert.equal((await app.call("POST")).code, 409);
  app.data.employees.push({ ...professional, is_active: false });
  assert.equal(await app.step(), "professional");
  app.data.employees.push({ ...professional, is_public: false });
  assert.equal(await app.step(), "enable-professional");
  app.data.employees.push(professional);
  assert.equal(await app.step(), "service");
  assert.equal((await app.call("POST")).code, 409);
  assert.equal(app.writes.length, 0);
  app.data.services.push(service);
  assert.equal(await app.step(), "catalog");
});

test("opening the catalog persists completion for a separate session and repeated openings are safe", async () => {
  const app = setup({ employees: [professional], services: [service] });
  assert.equal(await app.step(), "catalog");
  assert.deepEqual(await app.call("POST"), { code: 200, body: { step: "complete" } });
  assert.equal(await app.step({ token: "session-two" }), "complete");
  assert.equal((await app.call("POST")).body.step, "complete");
  assert.equal(app.writes.length, 1);
});

test("any existing appointment completes onboarding, including historical dashboard and public bookings", async () => {
  for (const source of ["dashboard", "public"]) {
    const app = setup({ appointments: [{ business_id: "business", source, appointment_status: "completed" }] });
    assert.equal(await app.step(), "complete");
    app.data.appointments = [];
    assert.equal(await app.step({ token: "session-two" }), "complete");
    assert.equal(app.writes.length, 1);
  }
});

test("appointments from another business do not complete onboarding", async () => {
  const app = setup({ appointments: [{ business_id: "other" }] });
  assert.equal(await app.step(), "professional");
  assert.equal(app.writes.length, 0);
});

test("only authorized admins and owners can inspect or record completion", async () => {
  const app = setup();
  assert.equal((await app.call("GET", { token: "invalid" })).code, 401);
  assert.equal((await app.call("POST", { businessId: "other" })).code, 403);
  assert.equal((await setup({}, "staff").call("GET")).code, 403);
  assert.equal((await setup({}, "admin").call("GET")).code, 200);
  assert.equal(app.writes.length, 0);
});
