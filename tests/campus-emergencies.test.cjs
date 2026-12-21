const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { createRequire } = require("node:module");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

// Only the database, token verifier, clock and HTTP transport are substituted.
function load(relative, mocks = {}, globals = {}) {
  const filename = path.resolve(__dirname, "..", relative);
  const code = ts.transpileModule(readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  const requireFromFile = createRequire(filename);
  vm.compileFunction(code, ["exports", "require"], { filename, contextExtensions: [globals] })(exports, name => mocks[name] ?? requireFromFile(name));
  return exports;
}
const admins = load("src/lib/admin.ts");
const policy = load("src/lib/campus-emergency.ts");
const draft = { id: "af7010a0-6cef-4861-a57c-000000000001", title: "Exercise", body: "Test instructions", hours: 1, delivery: "push" };
const staff = { uid: "test-staff", email: admins.ADMIN_EMAILS[0], email_verified: true };

function fixture() {
  const docs = new Map(), requests = [];
  const transport = { response: () => Response.json({ success: true, id: "provider-id", info: { devices: 3 } }), failAudit: false };
  const db = {
    collection: name => ({ doc: id => {
      const path = name + "/" + id;
      return { path, update: async data => {
        if (transport.failAudit) throw Error("unavailable");
        assert.ok(docs.has(path));
        docs.set(path, { ...docs.get(path), ...data });
      } };
    } }),
    runTransaction: async fn => fn({
      get: async ref => ({ data: () => docs.get(ref.path) }),
      set: (ref, data) => docs.set(ref.path, { ...data }),
    }),
  };
  const env = { BAU_PUSHY_APP_ID: "public-id", BAU_PUSHY_SECRET_API_KEY: "test-secret" };
  const push = load("src/lib/campus-push.ts", {}, { process: { env }, fetch: async (url, init) => {
    assert.equal(docs.get("campusEmergencies/" + draft.id)?.body, draft.body);
    assert.equal(docs.get("campusEmergencyDispatch/" + draft.id)?.status, "sending");
    requests.push({ url, init, body: JSON.parse(init.body) });
    return transport.response();
  } });
  let identity;
  const next = { NextResponse: { json: (data, options) => ({ status: options?.status || 200, data }) } };
  const auth = load("src/lib/server-auth.ts", { "next/server": next, "./admin": admins,
    "./firebase-admin": { adminAuth: () => ({ verifyIdToken: async () => identity }) } });
  const handlers = load("src/app/api/campus-emergencies/route.ts", {
    "next/server": next, "firebase-admin/firestore": { Timestamp: { fromMillis: n => n } },
    "@/lib/server-auth": auth, "@/lib/firebase-admin": { adminDb: () => db },
    "@/lib/campus-emergency": policy, "@/lib/campus-push": push,
  });
  const request = (body, who, method) => {
    identity = who;
    return handlers[method]({ headers: new Headers(who ? { Authorization: "Bearer demo" } : {}), json: async () => body });
  };
  return { docs, requests, transport, env, accepted: transport.response,
    send: (body = draft, who = staff) => request(body, who, "POST"), settings: who => request(null, who, "GET") };
}
const auditPath = "campusEmergencyDispatch/" + draft.id;
const alertPath = "campusEmergencies/" + draft.id;

test("every verified current admin can send and the dispatch records their verified identity", async () => {
  for (const email of admins.ADMIN_EMAILS) {
    const f = fixture();
    assert.equal((await f.send(draft, { ...staff, email })).status, 200);
    assert.equal(f.docs.get(auditPath).uid, staff.uid);
  }
});

test("verified BAU members can enroll, but only verified admins can send", async () => {
  const f = fixture();
  for (const [user, expected] of [[null, 401], [{ ...staff, email_verified: false }, 403], [{ ...staff, email: "outside@example.test" }, 403]]) {
    assert.equal((await f.send(draft, user)).status, expected);
    assert.equal((await f.settings(user)).status, expected);
  }
  for (const email of ["test@bau.edu", "test@stu.bau.edu"]) {
    const member = { ...staff, email };
    assert.deepEqual((await f.settings(member)).data, { appId: "public-id" });
    assert.equal((await f.send({ ...draft, isAdmin: true }, member)).status, 403);
  }
  assert.equal(f.docs.size, 0); assert.equal(f.requests.length, 0);
});

test("invalid draft data and obsolete delivery modes are refused", async () => {
  const f = fixture();
  for (const change of [{ id: "../bad" }, { title: " " }, { title: "a".repeat(121) }, { body: "" }, { body: "a".repeat(1201) }, { hours: "1" }, { hours: 0 }, { delivery: "app" }, { delivery: "campus" }]) {
    assert.equal((await f.send({ ...draft, ...change })).status, 400);
  }
  assert.equal(f.docs.size, 0);
});

test("missing provider settings prevent publication and outbound requests", async () => {
  for (const key of ["BAU_PUSHY_APP_ID", "BAU_PUSHY_SECRET_API_KEY"]) {
    const f = fixture();
    f.env[key] = " ";
    assert.deepEqual((await f.settings(staff)).data, { appId: null });
    assert.equal((await f.send()).status, 503);
    assert.equal(f.docs.size, 0); assert.equal(f.requests.length, 0);
  }
});

test("Pushy receives a generic, audible, expiring notification and a retry reuses the receipt", async () => {
  const f = fixture();
  assert.deepEqual((await f.send()).data, { ok: true, devices: 3 });
  assert.deepEqual((await f.send()).data, { ok: true, devices: 3 });
  assert.equal((await f.send({ ...draft, body: "Changed" })).status, 409);
  assert.equal((await f.send(draft, { ...staff, uid: "another-admin" })).status, 409);
  assert.equal(f.requests.length, 1);
  const { url, init, body } = f.requests[0];
  assert.equal(url.origin + url.pathname, "https://api.pushy.me/push"); assert.equal(init.redirect, "error");
  assert.equal(url.searchParams.get("api_key"), f.env.BAU_PUSHY_SECRET_API_KEY);
  assert.equal(body.to, "/topics/bau-campus-emergencies"); assert.equal(body.notification.sound, "default");
  assert.equal(body.data.alertId, draft.id); assert.equal(body.collapse_key.length, 32);
  assert.ok(body.time_to_live > 0 && body.time_to_live <= 3600);
  assert.equal(Number(body.data.expiresAt), f.docs.get(auditPath).expiresAt);
  for (const privateValue of [draft.title, draft.body, staff.email, staff.uid]) assert.ok(!init.body.includes(privateValue));
  assert.equal(f.docs.get(alertPath).uid, undefined);
  assert.equal(f.docs.get(auditPath).receipt, "provider-id");
});

test("a definite provider rejection permits a retry with the original expiry", async () => {
  const f = fixture();
  f.transport.response = () => Response.json({ code: "NO_RECIPIENTS" }, { status: 400 });
  const result = await f.send();
  assert.equal(result.status, 503); assert.match(result.data.error, /No phones are enrolled/);
  assert.equal(f.docs.get(auditPath).status, "rejected"); assert.equal(f.docs.get(alertPath).body, draft.body);
  f.transport.response = f.accepted;
  assert.equal((await f.send()).status, 200);
  assert.equal(f.requests[0].body.data.expiresAt, f.requests[1].body.data.expiresAt);
});

test("an ambiguous result can never trigger a duplicate dispatch", async () => {
  for (const response of [() => { throw Error("timeout"); }, () => Response.json({ code: "TIMEOUT" }, { status: 408 }),
    () => new Response("", { status: 502 }), () => Response.json({ success: true, id: "missing-count" })]) {
    const f = fixture();
    f.transport.response = response;
    assert.equal((await f.send()).status, 409);
    assert.equal(f.docs.get(auditPath).status, "unknown");
    assert.equal((await f.send()).status, 409); assert.equal(f.requests.length, 1);
  }
});

test("a retry during dispatch, after an audit outage, or after expiry cannot duplicate the broadcast", async () => {
  const f = fixture();
  let started, finish;
  const waiting = new Promise(resolve => { started = resolve; });
  f.transport.response = () => { started(); return new Promise(resolve => { finish = resolve; }); };
  const first = f.send(); await waiting;
  assert.equal((await f.send()).status, 409);
  f.transport.failAudit = true;
  finish(f.accepted()); assert.equal((await first).status, 503);
  assert.equal((await f.send()).status, 409);
  f.docs.set(auditPath, { ...f.docs.get(auditPath), expiresAt: 1, status: "rejected" });
  assert.equal((await f.send()).status, 410); assert.equal(f.requests.length, 1);
});

test("the foreground chime requires a user gesture and skips hidden, stale, expired and replayed alerts", async () => {
  let notes = 0;
  class AudioContext {
    state = "running"; currentTime = 0; resume() { return Promise.resolve(); }
    createOscillator() { return { frequency: {}, connect() {}, start() { notes++; }, stop() {} }; }
    createGain() { return { connect() {}, gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} } }; }
  }
  const document = { visibilityState: "visible" };
  const sound = load("src/lib/campus-alert-sound.ts", {}, { window: { AudioContext }, AudioContext, document, Date: { now: () => 100 } });
  sound.soundNewAlert("a", 110, 300); assert.equal(notes, 0);
  await sound.enableSound(); assert.equal(notes, 2);
  sound.soundNewAlert("old", 90, 200); sound.soundNewAlert("expired", 110, 99);
  document.visibilityState = "hidden"; sound.soundNewAlert("a", 110, 300); assert.equal(notes, 2);
  document.visibilityState = "visible"; sound.soundNewAlert("a", 110, 300); sound.soundNewAlert("a", 110, 300); assert.equal(notes, 4);
  sound.disableSound(); sound.soundNewAlert("b", 110, 300); assert.equal(notes, 4);
});
