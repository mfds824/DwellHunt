import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { availabilityRequest, availabilitySafe } from "../cloudflare/worker";

const env = {
  TRIGGER_SECRET_KEY: "dummy-trigger-secret", WEBSITE_ORIGIN: "https://development.dwellhunt-viewing-dev.pages.dev",
  TELEGRAM_WEBHOOK_SECRET: "dummy-telegram-secret", TURNSTILE_SECRET_KEY: "dummy-turnstile-secret",
  AUTOMATION_ENABLED: "true", AUTOMATION_ENVIRONMENT: "development", VIEWING_BACKEND: "apps-script",
  VIEWING_TEST_ORIGIN: "https://mfds824.github.io",
  APPS_SCRIPT_EXEC_URL: "https://script.google.com/macros/s/dummy/exec",
  APPS_SCRIPT_AUTH_BODY_JSON: JSON.stringify({ gateway_secret: "dummy-gateway-secret" }),
} as any;
const KEY = "a".repeat(64);
const post = (body: unknown, origin = env.WEBSITE_ORIGIN) => new Request("https://api.example.test/api/dwellhunt/owner-availability", {
  method: "POST", headers: { Origin: origin, "Content-Type": "text/plain" }, body: JSON.stringify(body) });
function stub(reply: unknown) {
  const calls: any[] = [];
  globalThis.fetch = (async (_u: any, init: any) => { calls.push(JSON.parse(String(init.body))); return Response.json(reply); }) as any;
  return calls;
}

test("availabilityRequest accepts only a listing, week, 64-character key, known action and well-formed slots", () => {
  const ok = { reference: "OL-2611-0001", week: "2026-11-30", key: KEY, op: "save", slots: ["0-0800", "6-1930"], extra: "dropped" };
  assert.deepEqual(availabilityRequest(ok), { reference: "OL-2611-0001", week: "2026-11-30", key: KEY, op: "save", slots: ["0-0800", "6-1930"], visitSlots: [] });
  assert.deepEqual(availabilityRequest({ ...ok, visitSlots: ["0-0800", "6-1900"] })?.visitSlots, ["0-0800", "6-1900"], "in-person visits on the hour");
  assert.deepEqual(availabilityRequest({ ...ok, op: "get" }), { reference: "OL-2611-0001", week: "2026-11-30", key: KEY, op: "get" });
  for (const bad of [{ ...ok, key: "short" }, { ...ok, reference: "AG-2611-0001" }, { ...ok, op: "delete" }, { ...ok, week: "next" },
    { ...ok, slots: ["7-0900"] }, { ...ok, slots: ["0-2000"] }, { ...ok, slots: ["0-0745"] }, { ...ok, slots: "0-0900" },
    { ...ok, visitSlots: ["0-0830"] }, { ...ok, visitSlots: ["0-2000"] }, { ...ok, visitSlots: "0-0900" }])
    assert.equal(availabilityRequest(bad), null, JSON.stringify(bad));
});

test("availabilitySafe passes only the page's fields", () => {
  assert.deepEqual(availabilitySafe({ ok: true, httpStatus: 200, status: "saved", title: "Flat", week: "2026-11-30", slots: ["0-0900", "bad", 5],
    visitSlots: ["1-1000", "1-1030", "x"], video: true, paused: false, lastWeek: 3, editable: true, key: "secret", chat: "123" }),
    { ok: true, httpStatus: 200, status: "saved", title: "Flat", week: "2026-11-30", slots: ["0-0900"], visitSlots: ["1-1000"], video: true,
      paused: false, lastWeek: 3, editable: true });
  assert.deepEqual(availabilitySafe({ ok: false, httpStatus: 403, code: "LINK_INVALID", title: "x" }), { ok: false, httpStatus: 403, code: "LINK_INVALID" });
});

test("the page route needs no human check, refuses bad requests before Apps Script, and allows the GitHub test origin in Development", async () => {
  const original = globalThis.fetch;
  try {
    let calls = stub({ ok: true, httpStatus: 200, status: "invited", title: "Flat", week: "2026-11-30", slots: [], paused: false, lastWeek: 0, editable: true });
    assert.equal((await worker.fetch(post({ reference: "OL-2611-0001", week: "2026-11-30", key: "x", op: "get" }), env)).status, 422);
    assert.equal(calls.length, 0);
    const res = await worker.fetch(post({ reference: "OL-2611-0001", week: "2026-11-30", key: KEY, op: "get" }, "https://mfds824.github.io"), env);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get("Access-Control-Allow-Origin"), "https://mfds824.github.io");
    assert.equal(calls[0].action, "owner_availability");
    assert.deepEqual(calls[0].payload, { reference: "OL-2611-0001", week: "2026-11-30", key: KEY, op: "get" });
    calls = stub({ ok: false, httpStatus: 403, code: "LINK_INVALID" });
    const refused = await worker.fetch(post({ reference: "OL-2611-0001", week: "2026-11-30", key: KEY, op: "get" }), env);
    assert.deepEqual([refused.status, await refused.json()], [403, { ok: false, httpStatus: 403, code: "LINK_INVALID" }]);
    assert.equal((await worker.fetch(post({ reference: "OL-2611-0001", week: "2026-11-30", key: KEY, op: "get" }, "https://evil.example"), env)).status, 403);
  } finally { globalThis.fetch = original; }
});

test("the cron calls the availability schedule only when OWNER_AVAILABILITY_SCHEDULE is on", async () => {
  const original = globalThis.fetch;
  try {
    const fifth = Date.UTC(2026, 10, 29, 12, 35);
    const run = async (flag?: string) => {
      const calls = stub({ ok: true, httpStatus: 200, processed: 0 });
      const waits: Promise<unknown>[] = [];
      worker.scheduled({ scheduledTime: fifth }, { ...env, OWNER_AVAILABILITY_SCHEDULE: flag }, { waitUntil: p => { waits.push(p); } });
      await Promise.all(waits);
      return calls.map(c => c.action);
    };
    assert.ok(!(await run()).includes("owner_availability_tick"));
    assert.ok(!(await run("yes")).includes("owner_availability_tick"));
    assert.ok((await run("on")).includes("owner_availability_tick"));
  } finally { globalThis.fetch = original; }
});

test("free times: GET only, a listing reference, and only well-formed UTC half-hours reach the page", async () => {
  const original = globalThis.fetch;
  try {
    const calls = stub({ ok: true, httpStatus: 200, slots: ["2026-11-26T03:30:00Z", "2026-11-26T03:45:00Z", "nonsense", 7],
      visitSlots: ["2026-11-27T08:30:00Z", "bad"], secret: "x" });
    const get = (ref: string) => worker.fetch(new Request("https://api.example.test/api/dwellhunt/owner-slots?ref=" + ref, { headers: { Origin: env.WEBSITE_ORIGIN } }), env);
    assert.equal((await get("bad")).status, 404);
    assert.equal(calls.length, 0);
    const res = await get("OL-2611-0001");
    assert.deepEqual(await res.json(), { ok: true, slots: ["2026-11-26T03:30:00Z"], visitSlots: ["2026-11-27T08:30:00Z"] });
    assert.equal(res.headers.get("Cache-Control"), "public, max-age=60");
    assert.deepEqual([calls[0].action, calls[0].payload], ["owner_slots_public", { reference: "OL-2611-0001" }]);
  } finally { globalThis.fetch = original; }
});

test("a viewing request needs the viewing_request human check; a filled honeypot reaches nothing", async () => {
  const original = globalThis.fetch;
  try {
    const calls: any[] = [];
    let action = "viewing_request";
    globalThis.fetch = (async (url: any, init: any) => {
      if (String(url).includes("challenges.cloudflare.com")) return Response.json({ success: true, hostname: "development.dwellhunt-viewing-dev.pages.dev", action });
      calls.push(JSON.parse(String(init.body))); return Response.json({ ok: true, httpStatus: 200, status: "requested", booking_id: "VR-2611-0001", email: "x" });
    }) as any;
    const send = (body: unknown) => worker.fetch(new Request("https://api.example.test/api/dwellhunt/viewing-requests", {
      method: "POST", headers: { Origin: env.WEBSITE_ORIGIN, "Content-Type": "text/plain" }, body: JSON.stringify(body) }), env);
    assert.equal((await send({ reference: "OL-2611-0001" })).status, 403, "no token");
    const ok = await send({ reference: "OL-2611-0001", turnstile_token: "t", website: "" });
    assert.deepEqual(await ok.json(), { ok: true, httpStatus: 200, status: "requested", booking_id: "VR-2611-0001" });
    assert.equal(calls[0].action, "viewing_request");
    assert.equal("turnstile_token" in calls[0].payload, false);
    assert.equal((await send({ reference: "OL-2611-0001", turnstile_token: "t", website: "bot" })).status, 200);
    assert.equal(calls.length, 1, "honeypot: nothing sent");
    action = "lead";
    assert.equal((await send({ reference: "OL-2611-0001", turnstile_token: "t" })).status, 403, "a token for another form is refused");
  } finally { globalThis.fetch = original; }
});

test("the manage route takes only a request id, a 64-character key and get/cancel/feedback, and passes only the page's fields", async () => {
  const original = globalThis.fetch;
  try {
    const calls = stub({ ok: true, httpStatus: 200, status: "approved", title: "Flat", reference: "OL-2611-0001", slot: "2026-11-27T08:30:00Z", zone: "Asia/Dubai",
      meet: "https://meet.google.com/abc-defg-hij", canCancel: true, email: "secret@example.test", whatsapp: "+971" });
    const post2 = (body: unknown) => new Request("https://api.example.test/api/dwellhunt/viewing-manage", {
      method: "POST", headers: { Origin: "https://mfds824.github.io", "Content-Type": "text/plain" }, body: JSON.stringify(body) });
    for (const bad of [{ id: "VR-2611-0001", key: "x", op: "get" }, { id: "OL-2611-0001", key: KEY, op: "get" }, { id: "VR-2611-0001", key: KEY, op: "delete" }])
      assert.equal((await worker.fetch(post2(bad), env)).status, 422);
    assert.equal(calls.length, 0);
    const res = await worker.fetch(post2({ id: "VR-2611-0001", key: KEY, op: "get", extra: 1 }), env);
    assert.deepEqual(await res.json(), { ok: true, httpStatus: 200, status: "approved", title: "Flat", reference: "OL-2611-0001", slot: "2026-11-27T08:30:00Z",
      zone: "Asia/Dubai", meet: "https://meet.google.com/abc-defg-hij", canCancel: true, canFeedback: false, feedbackDone: false, kind: "video", address: "",
      canBookVisit: false, feedbackNext: "", visitSlots: [], visitBooked: "", visitId: "" });
    assert.deepEqual([calls[0].action, calls[0].payload], ["viewing_manage", { id: "VR-2611-0001", key: KEY, op: "get" }]);
  } finally { globalThis.fetch = original; }
});

test("feedback through the manage route: satisfaction, next step, two boxes, a short note and the missed flag; visit booking takes a time", async () => {
  const { manageRequest, manageSafe } = await import("../cloudflare/worker");
  const base = { id: "VR-2611-0001", key: KEY, op: "feedback" };
  assert.deepEqual(manageRequest({ ...base, satisfaction: "good", next: "visit", ticks: ["shown"], comment: "x".repeat(900), missed: "yes", other: 1 }),
    { ...base, satisfaction: "good", next: "visit", ticks: ["shown"], comment: "x".repeat(500), missed: false });
  assert.deepEqual(manageRequest({ ...base, satisfaction: "amazing", next: "maybe", ticks: [] }), { ...base, satisfaction: "", next: "", ticks: [], comment: "", missed: false });
  assert.equal(manageRequest({ ...base, ticks: ["shown", "interested"] }), null);
  assert.equal(manageRequest({ ...base, ticks: ["shown", "clear", "shown"] }), null);
  assert.equal(manageRequest({ ...base, ticks: [], comment: 5 }), null);
  assert.deepEqual(manageRequest({ id: "VR-2611-0001", key: KEY, op: "visit", slot: "2026-11-28T04:30:00Z", extra: 1 }),
    { id: "VR-2611-0001", key: KEY, op: "visit", slot: "2026-11-28T04:30:00Z" });
  assert.equal(manageRequest({ id: "VR-2611-0001", key: KEY, op: "visit", slot: "soon" }), null);
  const safe: any = manageSafe({ ok: true, httpStatus: 200, status: "completed", canBookVisit: true, visitSlots: ["2026-11-28T04:30:00Z", "bad"],
    visitBooked: "x", visitId: "VR-2611-0002", feedbackNext: "visit", email: "secret@example.test" });
  assert.deepEqual([safe.canBookVisit, safe.visitSlots, safe.visitBooked, safe.visitId, safe.feedbackNext, "email" in safe],
    [true, ["2026-11-28T04:30:00Z"], "", "VR-2611-0002", "visit", false]);
  const closed: any = manageSafe({ ok: true, httpStatus: 200, canBookVisit: false, visitSlots: ["2026-11-28T04:30:00Z"] });
  assert.deepEqual(closed.visitSlots, [], "no times unless booking is open");
});

test("a visit's manage page gets the kind and the owner's address; a video viewing never gets an address", async () => {
  const original = globalThis.fetch;
  try {
    const post2 = (body: unknown) => new Request("https://api.example.test/api/dwellhunt/viewing-manage", {
      method: "POST", headers: { Origin: "https://mfds824.github.io", "Content-Type": "text/plain" }, body: JSON.stringify(body) });
    stub({ ok: true, httpStatus: 200, status: "approved", title: "Flat", reference: "OL-2611-0001", slot: "2026-11-27T08:30:00Z", zone: "Asia/Colombo",
      kind: "visit", address: "No 12, Lake Road", meet: "https://evil.example.test" });
    const visit: any = await (await worker.fetch(post2({ id: "VR-2611-0001", key: KEY, op: "get" }), env)).json();
    assert.deepEqual([visit.kind, visit.address, visit.meet], ["visit", "No 12, Lake Road", ""]);
    stub({ ok: true, httpStatus: 200, status: "approved", kind: "video", address: "should not pass" });
    const video: any = await (await worker.fetch(post2({ id: "VR-2611-0001", key: KEY, op: "get" }), env)).json();
    assert.deepEqual([video.kind, video.address], ["video", ""]);
  } finally { globalThis.fetch = original; }
});
