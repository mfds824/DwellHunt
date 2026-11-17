import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import worker from "../cloudflare/worker";

// ---- Apps Script: ListingReports.gs + the Hide / Restore / Keep review buttons in OwnerListings.gs ----
const read = (f: string) => readFileSync(new URL("../apps-script/" + f, import.meta.url), "utf8");
const source = ["Code.gs", "Leads.gs", "OwnerListings.gs", "OwnerTelegram.gs", "ListingReports.gs"].map(read).join("\n");

function fakeSheet() {
  const rows: any[][] = [];
  return { rows, getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push([...r]); },
    getRange: (row: number, column: number, nr = 1, nc = 1) => ({
      getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(column - 1, column - 1 + nc).map(v => String(v ?? ""))),
      setValue: (v: any) => { rows[row - 1][column - 1] = v; },
      setValues: (vs: any[][]) => { vs.forEach((r, i) => { rows[row - 1 + i] = r; }); } }) };
}
function harness() {
  const store: Record<string, string> = { LIVE_TELEGRAM_ID: "8394706632", LIVE_WEBSITE_URL: "https://site.example.test/" };
  const telegram: any[] = [], mail: any[] = [], sheets: Record<string, any> = {};
  const c: any = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store[k] ?? null, setProperty: (k: string, v: string) => { store[k] = v; } }) },
    MailApp: { sendEmail: (m: any) => { mail.push(m); } },
    Utilities: { formatDate: (d: Date, _tz: string, f: string) => f === "yyMM" ? "2611" : d.toISOString().slice(0, 10), getUuid: () => "1234abcd-5678-90ef-aaaa-bbbbccccdddd" },
    UrlFetchApp: { fetch: () => { throw Error("Unexpected external request"); } },
  };
  runInNewContext(source, c);
  c.sheet = (name: string, cols: string[]) => { const s = sheets[name] ||= fakeSheet(); if (!s.rows.length) s.rows.push(cols); return s; };
  c.tg = (method: string, data: any) => { telegram.push({ method, data }); return {}; };
  c.log = () => {};
  c.DH_VIEWING_CONTEXT_ = "production";
  return { c, telegram, mail, sheets };
}
const photo = { url: "https://res.cloudinary.com/demo/image/upload/p1.jpg" };
function publishedListing(c: any, telegram: any[]) {
  c.dhOwnerListing_({
    selection: { listingRole: "owner", listingPurpose: "rent", propertyCategory: "annex" },
    owner: { name: "Nimal Perera", email: "nimal@example.test", phone: "+94771234567", preferredContact: "whatsapp" },
    privateLocation: { district: "Colombo", city: "Nugegoda", street: "12 Private Lane" },
    publicListing: { title: "Annex for Rent in Nugegoda", purpose: "rent", category: "annex", price: 45000, currency: "LKR",
      location: { district: "Colombo", city: "Nugegoda" }, photos: [photo] },
    confirmations: { authorized: true, accurate: true, photoPermission: true }, consent: true, draftId: "d1" });
  const key = telegram[0].data.reply_markup.inline_keyboard[0][0].callback_data.split("|")[2];
  const press = (op: string, from = "8394706632") => c.dhOwnerAction_({ id: "cb", data: `O|OL-2611-0001|${key}|${op}`,
    from: { id: Number(from) }, message: { message_id: 7, chat: { id: Number(from) } } });
  press("p");
  return { key, press };
}
const status = (c: any, sheets: any) => sheets.DwellHunt_Owner_Listings.rows[1][c.DH_OWNER_COLUMNS.indexOf("Status")];
const live = (c: any) => c.dhOwnerListingsPublic_().listings.length;

test("a report on a live listing is stored anonymously and alerts the admin with Hide / Keep buttons", () => {
  const { c, telegram, sheets } = harness();
  const { key } = publishedListing(c, telegram);
  const before = telegram.length;
  const r = c.dhListingReport_({ reference: "OL-2611-0001", reason: "unavailable", note: "Rented last week <b>x</b>" });
  assert.equal(r.status, "received");
  const row = sheets.DwellHunt_Listing_Reports.rows[1];
  assert.equal(row[2], "OL-2611-0001");
  assert.equal(row[3], "Already rented or sold");
  assert.doesNotMatch(row[4], /[<>]/);
  const alert = telegram[before];
  assert.match(alert.data.text, /LISTING REPORTED[\s\S]*Annex for Rent in Nugegoda[\s\S]*Already rented or sold/);
  assert.deepEqual([...alert.data.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data)],
    [`O|OL-2611-0001|${key}|h`, `O|OL-2611-0001|${key}|k`]);
});

test("reports are validated, only live listings can be reported, and alerts stop after 5 a day per listing", () => {
  const { c, telegram, sheets } = harness();
  const bad = (p: any) => { try { c.dhListingReport_(p); return "accepted"; } catch (e: any) { return e.publicCode + ":" + (e.fields || []).join(","); } };
  assert.match(bad({ reference: "OL-2611-0001", reason: "price" }), /^NOT_FOUND/, "unknown listing");
  publishedListing(c, telegram);
  assert.match(bad({ reference: "x", reason: "nope" }), /INVALID_REQUEST:reference,reason/);
  assert.match(bad({ reference: "OL-2611-0001", reason: "other", note: "" }), /INVALID_REQUEST:note/);
  const before = telegram.length;
  for (let i = 0; i < 7; i++) c.dhListingReport_({ reference: "OL-2611-0001", reason: "price" });
  assert.equal(telegram.length - before, 5, "only 5 alerts reach Telegram");
  assert.equal(sheets.DwellHunt_Listing_Reports.rows.length - 1, 7, "all reports are stored");
});

test("Hide takes a listing off the public feed, Restore brings it back, Keep changes nothing, and only the admin can use them", () => {
  const { c, telegram, sheets } = harness();
  const { press } = publishedListing(c, telegram);
  assert.equal(live(c), 1);
  assert.throws(() => press("h", "999"), /UNAUTHORIZED/);
  press("k"); assert.equal(status(c, sheets), "published");
  press("h"); assert.equal(status(c, sheets), "hidden");
  assert.equal(live(c), 0);
  assert.throws(() => c.dhListingReport_({ reference: "OL-2611-0001", reason: "price" }), /NOT_FOUND/);
  assert.throws(() => c.dhOwnerApply_("OL-2611-0001", "u", "owner"), /INVALID_AGENT_ACTION/, "owners cannot restore a hidden listing");
  press("u"); assert.equal(status(c, sheets), "published");
  assert.equal(live(c), 1);
});

// ---- Worker route ----
const env: any = {
  TRIGGER_SECRET_KEY: "dummy", WEBSITE_ORIGIN: "https://development.dwellhunt-viewing-dev.pages.dev", TURNSTILE_SECRET_KEY: "dummy-turnstile",
  AUTOMATION_ENABLED: "true", AUTOMATION_ENVIRONMENT: "development", VIEWING_BACKEND: "apps-script",
  APPS_SCRIPT_EXEC_URL: "https://script.google.com/macros/s/dummy/exec", APPS_SCRIPT_AUTH_BODY_JSON: JSON.stringify({ gateway_secret: "dummy" }),
};
const post = (body: unknown) => new Request("https://api.example.test/api/dwellhunt/listing-report", {
  method: "POST", headers: { Origin: env.WEBSITE_ORIGIN, "Content-Type": "text/plain" }, body: JSON.stringify(body) });
async function withFetch(action: string, run: (calls: any[]) => Promise<void>) {
  const original = globalThis.fetch, calls: any[] = [];
  globalThis.fetch = (async (input: any, init: any) => {
    const url = String(input);
    calls.push({ url, body: url.includes("siteverify") ? undefined : JSON.parse(String(init.body)) });
    return url.includes("siteverify") ? Response.json({ success: true, hostname: "development.dwellhunt-viewing-dev.pages.dev", action })
      : Response.json({ ok: true, httpStatus: 200, status: "received", secret: "x" });
  }) as typeof fetch;
  try { await run(calls); } finally { globalThis.fetch = original; }
}

test("the report route needs a listing_report human check and forwards only reference, reason and note", async () => {
  await withFetch("listing_report", async calls => {
    const r = await worker.fetch(post({ turnstile_token: "t", website: "", reference: "OL-2611-0001", reason: "price", note: "n", email: "x@y.z" }), env);
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { ok: true, httpStatus: 200, status: "received" });
    const gw = calls.find(c => c.url.includes("script.google.com"));
    assert.equal(gw.body.action, "listing_report");
    assert.deepEqual(Object.keys(gw.body.payload).sort(), ["note", "reason", "reference"]);
  });
  await withFetch("lead", async calls => {
    assert.equal((await worker.fetch(post({ turnstile_token: "t", reference: "OL-2611-0001", reason: "price" }), env)).status, 403, "a lead token is refused");
    assert.ok(!calls.some(c => c.url.includes("script.google.com")));
  });
  await withFetch("listing_report", async calls => {
    assert.equal((await worker.fetch(post({ turnstile_token: "t", reference: "../x", reason: "price" }), env)).status, 422);
    assert.equal((await worker.fetch(post({ turnstile_token: "t", website: "spam", reference: "OL-2611-0001", reason: "price" }), env)).status, 200);
    assert.ok(!calls.some(c => c.url.includes("script.google.com")), "a bad reference or a filled honeypot never reaches Apps Script");
  });
});
