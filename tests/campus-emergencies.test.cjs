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
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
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
  const docs = new Map(), requests = [], cancellations = [];
  const transport = { response: () => Response.json({ success: true, id: "provider-id", info: { devices: 3 } }),
    cancel: () => Response.json({ success: true }), failAudit: false };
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
      update: (ref, data) => {
        if (transport.failAudit) throw Error("unavailable");
        assert.ok(docs.has(ref.path));
        docs.set(ref.path, { ...docs.get(ref.path), ...data });
      },
    }),
  };
  const env = { BAU_PUSHY_APP_ID: "public-id", BAU_PUSHY_SECRET_API_KEY: "test-secret" };
  const push = load("src/lib/campus-push.ts", {}, { process: { env }, fetch: async (url, init) => {
    if (init.method === "DELETE") {
      cancellations.push({ url, init });
      return transport.cancel();
    }
    const id = JSON.parse(init.body).data.alertId;
    assert.equal(docs.get("campusEmergencies/" + id)?.body, draft.body);
    assert.equal(docs.get("campusEmergencyDispatch/" + id)?.status, "sending");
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
  return { docs, requests, cancellations, transport, env, accepted: transport.response,
    end: (body = { id: draft.id, action: "end" }, who = staff) => request(body, who, "PATCH"),
    send: (body = draft, who = staff) => request(body, who, "POST"), settings: who => request(null, who, "GET") };
}
const auditPath = "campusEmergencyDispatch/" + draft.id;
const alertPath = "campusEmergencies/" + draft.id;

const minuteDraft = { ...draft, hours: undefined, minutes: 17 };
const anotherAdmin = { ...staff, uid: "second-admin", email: admins.ADMIN_EMAILS[1] };

test("custom durations set both the instructions and push expiry, down to one minute", async () => {
  for (const minutes of [1, 17, 90, 3 * 60, 36 * 60, policy.MAX_ALERT_MINUTES]) {
    const f = fixture();
    assert.equal((await f.send({ ...minuteDraft, minutes })).status, 200);
    const data = f.docs.get(auditPath), alert = f.docs.get(alertPath);
    assert.equal(data.minutes, minutes);
    assert.equal(alert.expiresAt - alert.issuedAt, minutes * 60000);
    assert.equal(data.expiresAt, alert.expiresAt);
    assert.equal(+f.requests[0].body.data.expiresAt, alert.expiresAt);
    assert.ok(Math.abs(f.requests[0].body.time_to_live - minutes * 60) <= 1);
  }
});

test("invalid, duplicate or mixed duration fields do not post or send anything", async () => {
  const f = fixture();
  for (const minutes of [null, "1", 0, -1, 1.01, undefined, Infinity, policy.MAX_ALERT_MINUTES + 1]) {
    assert.equal((await f.send({ ...minuteDraft, minutes })).status, 400);
  }
  for (const change of [{ minutes: 60 }, { hours: 0.5 }, { action: "end" }]) {
    assert.equal((await f.send({ ...draft, ...change })).status, 400);
  }
  assert.equal(f.docs.size, 0); assert.equal(f.requests.length, 0);
});

test("legacy hours and equivalent minutes share the original receipt and expiry", async () => {
  const f = fixture();
  await f.send();
  const { minutes, ...old } = f.docs.get(auditPath);
  f.docs.set(auditPath, { ...old, hours: 1 });
  assert.equal((await f.send({ ...minuteDraft, minutes: 60 })).status, 200);
  assert.equal((await f.send(minuteDraft)).status, 409);
  assert.equal(f.requests.length, 1);
  assert.equal((await f.end()).status, 200);
});

test("ending requires a verified admin, explicit action and valid existing ID", async () => {
  const f = fixture();
  await f.send();
  const before = f.docs.get(alertPath);
  for (const [who, code] of [[null, 401], [{ ...staff, email_verified: false }, 403],
    [{ ...staff, email: "test@stu.bau.edu" }, 403], [{ ...staff, email: "test@bau.edu" }, 403]]) {
    assert.equal((await f.end(undefined, who)).status, code);
  }
  for (const body of [null, {}, { id: draft.id }, { action: "end", id: "../bad" }, { action: "send", id: draft.id }]) {
    assert.equal((await f.end(body)).status, 400);
  }
  assert.equal((await f.end({ action: "end", id: draft.id.slice(0, -1) + "9" })).status, 404);
  assert.deepEqual(f.docs.get(alertPath), before);
  assert.equal(f.cancellations.length, 0);
});

test("ending only the selected alert keeps a private audit and cancels its pending push exactly once", async () => {
  const f = fixture();
  await f.send(minuteDraft);
  const other = { ...minuteDraft, id: draft.id.slice(0, -1) + "2" };
  await f.send(other);
  const original = f.docs.get(auditPath);
  const result = await f.end({ action: "end", id: draft.id, receipt: "untrusted", endedBy: "fake" }, anotherAdmin);
  assert.deepEqual(result.data, { ok: true, queue: "cancelled" });
  const audit = f.docs.get(auditPath), alert = f.docs.get(alertPath);
  assert.equal(audit.endedBy, anotherAdmin.uid);
  assert.equal(audit.uid, staff.uid);
  assert.equal(audit.expiresAt, original.expiresAt);
  assert.equal(audit.endedAt, alert.endedAt);
  assert.equal(alert.expiresAt, audit.endedAt);
  assert.ok(alert.expiresAt <= Date.now());
  assert.equal(alert.endedBy, undefined);
  assert.equal(alert.receipt, undefined);
  assert.equal(f.docs.get("campusEmergencies/" + other.id).endedAt, undefined);
  assert.equal((await f.end()).status, 200);
  assert.equal(f.docs.get(auditPath).endedBy, anotherAdmin.uid);
  assert.equal((await f.send(minuteDraft)).status, 410);
  assert.equal(f.requests.length, 2); assert.equal(f.cancellations.length, 1);
  const { url, init } = f.cancellations[0];
  assert.equal(url.origin + url.pathname, "https://api.pushy.me/pushes/provider-id");
  assert.equal(init.redirect, "error");
  assert.equal(url.searchParams.get("api_key"), f.env.BAU_PUSHY_SECRET_API_KEY);
});

test("ending works without phone service and rejected or ambiguous alerts cannot be retried after end", async () => {
  for (const response of [() => Response.json({ code: "NO_RECIPIENTS" }, { status: 400 }), () => { throw Error("offline"); }]) {
    const f = fixture();
    f.transport.response = response;
    await f.send();
    f.env.BAU_PUSHY_SECRET_API_KEY = "";
    assert.equal((await f.end()).status, 200);
    assert.ok(f.docs.get(alertPath).endedAt);
    f.env.BAU_PUSHY_SECRET_API_KEY = "restored";
    assert.equal((await f.send()).status, 410);
    assert.equal(f.requests.length, 1); assert.equal(f.cancellations.length, 0);
  }
});

test("a late provider response cannot reactivate an ended alert or leave its receipt uncancelled", async () => {
  const f = fixture();
  let start, finish;
  const pending = new Promise(resolve => { start = resolve; });
  f.transport.response = () => { start(); return new Promise(resolve => { finish = resolve; }); };
  const sending = f.send(); await pending;
  const result = await f.end(undefined, anotherAdmin);
  assert.equal(result.data.queue, "unconfirmed");
  finish(f.accepted());
  assert.equal((await sending).status, 410);
  assert.equal(f.docs.get(auditPath).endedBy, anotherAdmin.uid);
  assert.ok(f.docs.get(alertPath).expiresAt <= Date.now());
  assert.equal(f.cancellations.length, 1);
  assert.equal((await f.send()).status, 410);
  assert.equal(f.requests.length, 1);
});

test("an expired alert stays expired and a provider outage cannot reverse a manual end", async () => {
  const f = fixture();
  await f.send();
  const original = f.docs.get(auditPath);
  f.docs.set(auditPath, { ...original, expiresAt: 1 });
  assert.equal((await f.end()).status, 410);
  assert.equal(f.cancellations.length, 0);
  f.docs.set(auditPath, original);
  f.transport.cancel = () => { throw Error("offline"); };
  assert.deepEqual((await f.end()).data, { ok: true, queue: "unconfirmed" });
  assert.ok(f.docs.get(alertPath).endedAt);
  assert.equal((await f.send()).status, 410);
  assert.equal(f.requests.length, 1);
});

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
  assert.equal(body.to, "/topics/bau-campus-emergencies"); assert.equal(body.notification.sound, "BAUCampusAlert.wav");
  assert.equal(body.data.alertId, draft.id); assert.equal(body.collapse_key.length, 32);
  assert.ok(body.time_to_live > 0 && body.time_to_live <= 3600);
  assert.equal(Number(body.data.expiresAt), f.docs.get(auditPath).expiresAt);
  for (const privateValue of [draft.title, draft.body, staff.email, staff.uid]) assert.ok(!init.body.includes(privateValue));
  assert.equal(f.docs.get(alertPath).uid, undefined);
  assert.equal(f.docs.get(auditPath).receipt, "provider-id");
});

test("the deployment can roll back to the system sound without a second dispatch", async () => {
  const f = fixture();
  f.env.BAU_IOS_CAMPUS_TONE = "default";
  assert.equal((await f.send()).status, 200);
  assert.equal(f.requests[0].body.notification.sound, "default");
  assert.equal(f.requests.length, 1);
});

test("bundled iOS sound targets one push with a playable WAV in the app resources", async () => {
  const f = fixture();
  assert.equal((await f.send()).status, 200);
  assert.equal((await f.send()).status, 200);
  assert.equal(f.requests.length, 1);
  const notification = f.requests[0].body.notification;
  assert.equal(notification.sound, "BAUCampusAlert.wav");
  assert.equal(notification.interruption_level, undefined);
  const project = readFileSync(path.resolve(__dirname, "../ios/App/App.xcodeproj/project.pbxproj"), "utf8");
  const resources = project.slice(project.indexOf("/* Begin PBXResourcesBuildPhase"), project.indexOf("/* End PBXResourcesBuildPhase"));
  assert.ok(resources.includes(notification.sound + " in Resources"));
  const wave = readFileSync(path.resolve(__dirname, "../ios/App/App", notification.sound));
  assert.equal(wave.toString("ascii", 0, 4), "RIFF");
  assert.equal(wave.toString("ascii", 8, 16), "WAVEfmt ");
  assert.equal(wave.readUInt32LE(4), wave.length - 8);
  assert.equal(wave.readUInt16LE(20), 1);
  assert.equal(wave.readUInt16LE(22), 1);
  assert.equal(wave.readUInt16LE(34), 16);
  assert.equal(wave.toString("ascii", 36, 40), "data");
  assert.equal(wave.readUInt32LE(40), wave.length - 44);
  const rate = wave.readUInt32LE(24);
  assert.equal(rate, 22050);
  assert.equal((wave.length - 44) / (2 * rate), 13.6);
  for (const burst of [0, 6, 12]) {
    let power = 0;
    for (let i = 0; i < rate; i++) power += (wave.readInt16LE(44 + 2 * (rate * burst + i)) / 32768) ** 2;
    assert.ok(Math.sqrt(power / rate) > 0.18);
  }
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

function audioFixture(initial = "running") {
  const sources = [], statuses = [], document = { visibilityState: "visible" };
  let audio, now = 1000;
  class AudioContext {
    state = initial; currentTime = 1; sampleRate = 24000;
    constructor() { audio = this; }
    resume() { return Promise.resolve(); }
    close() { this.state = "closed"; return Promise.resolve(); }
    createBuffer(_, length) {
      const samples = new Float32Array(length);
      return { samples, getChannelData: () => samples };
    }
    createBufferSource() {
      const source = { stops: [], connect() {}, start() { this.started = true; },
        disconnect() { this.disconnected = true; }, stop(time) { this.stops.push(time); } };
      sources.push(source);
      return source;
    }
  }
  const lib = load("src/lib/campus-alert-sound.ts", {}, { window: { AudioContext }, document, Date: { now: () => now } });
  const alarm = new lib.CampusAlarm(status => statuses.push(status));
  return { alarm, sources, statuses, document, get audio() { return audio; }, advance: ms => { now += ms; } };
}

test("one repeating alarm uses four audible pulses and a quiet interval, with an audio-clock expiry", () => {
  const { alarm, sources, statuses } = audioFixture();
  alarm.update(true, 61000);
  assert.equal(sources.length, 1);
  const [source] = sources;
  assert.ok(source.started && source.loop);
  assert.equal(source.stops.at(-1), 61);
  assert.equal(statuses.at(-1), "playing");
  const samples = source.buffer.samples;
  assert.equal(samples.length, 24000 * 6);
  for (let i = 0; i < 4; i++) {
    const pulse = samples.slice(i * 9600, (i + 1) * 9600);
    assert.ok(Math.max(...pulse) > 0.3 && Math.min(...pulse) < -0.3);
    assert.ok(pulse.every(x => Math.abs(x) < 0.41));
  }
  assert.ok(samples.slice(38400).every(x => x === 0));
});

test("overlaps and identical snapshots share a player, early end stops immediately", () => {
  const { alarm, sources, statuses } = audioFixture();
  for (const until of [31000, 31000, 61000, 31000]) alarm.update(true, until);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].stops.at(-1), 31);
  alarm.update(true, 0);
  assert.equal(sources[0].stops.at(-1), undefined);
  assert.ok(sources[0].disconnected);
  assert.equal(statuses.at(-1), "idle");
  alarm.update(true, 65000);
  assert.equal(sources.length, 2);
  alarm.dispose();
  assert.ok(sources[1].disconnected);
});

test("disabled, expired and hidden alerts do not start audio and permission changes stop it", () => {
  const f = audioFixture();
  f.alarm.update(false, 65000); f.alarm.unlock();
  f.alarm.update(true, 1000);
  f.document.visibilityState = "hidden";
  f.alarm.update(true, 65000);
  assert.equal(f.sources.length, 0);
  f.document.visibilityState = "visible";
  f.alarm.update(true, 65000);
  f.alarm.update(false, 65000);
  assert.ok(f.sources[0].disconnected);
  f.alarm.unlock();
  assert.equal(f.sources.length, 1);
});

test("a suspended context can resume while active but never resurrects ended or expired alerts", async () => {
  for (const end of ["early", "expiry", "logout", "active"]) {
    const f = audioFixture("suspended");
    f.alarm.update(true, 31000);
    assert.equal(f.statuses.at(-1), "blocked");
    assert.equal(f.sources.length, 0);
    if (end === "early") f.alarm.update(true, 0);
    if (end === "expiry") f.advance(31000);
    if (end === "logout") f.alarm.dispose();
    f.audio.state = "running";
    f.audio.onstatechange?.();
    await Promise.resolve();
    assert.equal(f.sources.length, end === "active" ? 1 : 0);
  }
});

test("a local sound preview plays once and yields to a live alert", async () => {
  const f = audioFixture("suspended");
  f.alarm.update(true, 0); f.alarm.unlock(true);
  f.audio.state = "running"; f.audio.onstatechange();
  await Promise.resolve();
  assert.equal(f.sources.length, 1);
  assert.equal(f.sources[0].loop, false);
  f.alarm.update(true, 65000);
  assert.ok(f.sources[0].disconnected);
  assert.ok(f.sources[1].loop);
});

// Exercise the actual settings buttons without loading Firebase or a native device.
function phoneFixture() {
  const calls = [], state = [];
  let index;
  const phone = { enrolled: true, allowed: true, sound: true, lockScreen: true, canTestTone: true };
  const feed = { native: true, supported: true, enabled: true, phone, active: [], connection: "live",
    setPhone(next) { feed.phone = next; } };
  const config = { platform: "ios", appId: "demo-app", result: phone };
  const Settings = load("src/components/PhoneAlertSettings.tsx", {
    react: { useEffect() {}, useState(initial) {
      const i = index++;
      if (i >= state.length) state[i] = initial;
      return [state[i], next => { state[i] = next; }];
    } },
    "@capacitor/core": { Capacitor: { getPlatform: () => config.platform } },
    "./CampusAlertsProvider": { useActiveCampusAlerts: () => feed },
    "@/lib/safety": { safetyRequest: async (...args) => { calls.push(args); return { appId: config.appId }; } },
    "@/lib/phone-alerts": { phoneAlerts: {
      async enable({ appId }) {
        calls.push(["register", appId]);
        if (config.result instanceof Error) throw config.result;
        return config.result;
      },
      async testLockScreenSound() { calls.push(["local"]); },
    } },
  }).default;
  function render(compact = false) {
    index = 0;
    const buttons = {}, messages = [];
    function visit(element) {
      if (Array.isArray(element)) return element.forEach(visit);
      if (!element?.props) return;
      if (element.type === "button") buttons[element.props.children] = element.props;
      if (element.props.role === "status") messages.push(element.props.children);
      visit(element.props.children);
    }
    visit(Settings({ compact }));
    return { buttons, messages };
  }
  return { calls, feed, config, render };
}

test("an enrolled iPhone can refresh the existing subscription without a notification", async () => {
  const f = phoneFixture();
  assert.deepEqual(f.calls, []);
  const refresh = f.render().buttons["Refresh registration"].onClick();
  assert.equal(f.render().buttons["Test lock-screen sound"].disabled, true);
  await refresh;
  assert.deepEqual(f.calls, [["/api/campus-emergencies", undefined, "GET"], ["register", "demo-app"]]);
  assert.match(f.render().messages.join(" "), /Registration refreshed/);
});

test("the local iOS test stays local and prevents registration while the test is scheduled", async () => {
  const f = phoneFixture();
  await f.render().buttons["Test lock-screen sound"].onClick();
  assert.equal(f.render().buttons["Refresh registration"].disabled, true);
  assert.deepEqual(f.calls, [["local"]]);
});

test("a configuration or registration failure never reports a successful refresh", async () => {
  for (const scenario of [{ appId: null }, { result: new Error("Registration timed out.") },
    { result: { enrolled: true, allowed: false } }]) {
    const f = phoneFixture();
    Object.assign(f.config, scenario);
    await f.render().buttons["Refresh registration"].onClick();
    assert.match(f.render().messages.join(" "), /not activated|timed out|could not be confirmed/);
    assert.equal(f.calls.length, scenario.appId === null ? 1 : 2);
  }
});

test("registration refresh is excluded from the dashboard, live alerts, and unsupported devices", () => {
  const f = phoneFixture();
  assert.equal(f.render(true).buttons["Refresh registration"], undefined);
  f.feed.active = [{ id: draft.id }];
  assert.deepEqual(f.render().buttons, {});
  f.feed.active = [];
  f.config.platform = "android";
  assert.equal(f.render().buttons["Refresh registration"], undefined);
  f.config.platform = "ios";
  f.feed.phone.enrolled = false;
  assert.ok(f.render().buttons["Enable phone alerts"]);
  assert.equal(f.render().buttons["Refresh registration"], undefined);
  f.feed.native = false;
  assert.deepEqual(f.render().buttons, {});
  assert.deepEqual(f.calls, []);
});
