type OptionalBinding = "TELEGRAM_WEBHOOK_SECRET" | "TURNSTILE_SECRET_KEY" |
  "AUTOMATION_ENABLED" | "AUTOMATION_ENVIRONMENT" | "VIEWING_TEST_ORIGIN" | "PUBLIC_BOOKINGS_ENABLED";
// VIEWING_BACKEND=apps-script sends viewing requests and maintenance straight to the Apps Script gateway,
// so bookings do not depend on Trigger.dev. Leaving it unset keeps the Trigger.dev route.
type DirectBinding = { VIEWING_BACKEND?: string; APPS_SCRIPT_EXEC_URL?: string;
  APPS_SCRIPT_AUTH_BODY_JSON?: string; APPS_SCRIPT_AUTH_HEADERS_JSON?: string;
  // WhatsApp Cloud API webhook: the verify token typed into Meta's webhook form, and the Meta app secret that signs each call.
  WHATSAPP_VERIFY_TOKEN?: string; WHATSAPP_APP_SECRET?: string;
  // "on" lets the cron run the owner availability schedule (Sunday link, Monday reminder). Unset = off.
  OWNER_AVAILABILITY_SCHEDULE?: string;
  // Google OAuth client ID (public) for "Continue with Google". Unset = Google sign-in is off.
  GOOGLE_CLIENT_ID?: string;
  // Secret key mixed into agent password verifiers (32+ characters). Unset = password sign-in is off; codes still work.
  AGENT_PASSWORD_PEPPER?: string };
type Env = Omit<WorkerBindings, OptionalBinding> & Partial<Pick<WorkerBindings, OptionalBinding>> & DirectBinding;

const ROUTES: Record<string, string> = {
  "/api/dwellhunt/leads": "dwellhunt-new-lead",
  "/api/dwellhunt/owner-listings": "dwellhunt-owner-listing",
  "/api/dwellhunt/owner-listings/public": "dwellhunt-owner-listings-public",
  "/api/dwellhunt/listing-report": "dwellhunt-listing-report",
  "/api/dwellhunt/experiment-view": "dwellhunt-experiment-view",
  "/api/dwellhunt/agents/signup": "dwellhunt-agent-signup",
  "/api/dwellhunt/agents/code": "dwellhunt-agent-code",
  "/api/dwellhunt/agents/verify": "dwellhunt-agent-verify",
  "/api/dwellhunt/agents/login": "dwellhunt-agent-login",
  "/api/dwellhunt/agents/google": "dwellhunt-agent-google",
  "/api/dwellhunt/agents/password": "dwellhunt-agent-password",
  "/api/dwellhunt/agents/me": "dwellhunt-agent-me",
  "/api/dwellhunt/agents/signout": "dwellhunt-agent-signout",
  "/api/dwellhunt/agents/listings": "dwellhunt-agent-listing",
  "/api/dwellhunt/agents/listings/check": "dwellhunt-agent-listing-check",
  "/api/dwellhunt/agents/listings/edit": "dwellhunt-agent-listing-edit",
  "/api/dwellhunt/agents/leads": "dwellhunt-agent-leads",
  "/api/dwellhunt/agents/leads/update": "dwellhunt-agent-lead-update",
  "/api/dwellhunt/agents/times": "dwellhunt-agent-times",
  "/api/dwellhunt/agent-viewing": "dwellhunt-agent-viewing",
  "/api/dwellhunt/agents/profile": "dwellhunt-agent-profile",
  "/api/dwellhunt/agents/posts": "dwellhunt-agent-post",
  "/api/dwellhunt/agents/posts/delete": "dwellhunt-agent-post-delete",
  "/api/dwellhunt/agents/public": "dwellhunt-agents-public",
  "/api/dwellhunt/agents/public/one": "dwellhunt-agent-public",
  "/api/dwellhunt/agents/telegram": "dwellhunt-agent-telegram",
  "/api/dwellhunt/telegram/owners": "dwellhunt-owner-bot",
  "/api/dwellhunt/telegram/agents": "dwellhunt-agent-bot",
  "/api/dwellhunt/owner-availability": "dwellhunt-owner-availability",
  "/api/dwellhunt/owner-slots": "dwellhunt-owner-slots",
  "/api/dwellhunt/viewing-requests": "dwellhunt-viewing-request",
  "/api/dwellhunt/viewing-manage": "dwellhunt-viewing-manage",
  "/api/dwellhunt/bookings": "dwellhunt-viewing-booking",
  "/api/dwellhunt/agent": "dwellhunt-viewing-agent-approval",
  "/api/dwellhunt/buyer-actions": "dwellhunt-viewing-buyer-actions",
  "/webhook/dwellhunt-ai-leads-v2": "dwellhunt-new-lead",
  "/webhook/dwellhunt-virtual-viewing": "dwellhunt-viewing-booking",
  "/webhook/dwellhunt-viewing-agent": "dwellhunt-viewing-agent-approval",
  "/webhook/dwellhunt-viewing-actions": "dwellhunt-viewing-buyer-actions",
};

const MAX_BODY_BYTES = 65_536;
// Owner listings are served only by the Apps Script gateway; there is no Trigger.dev task for them.
const OWNER_LISTING = "dwellhunt-owner-listing";
const OWNER_PUBLIC = "dwellhunt-owner-listings-public";
// Anonymous "Report this listing" (Apps Script ListingReports.gs). Needs a human check; only three fields are forwarded.
const LISTING_REPORT = "dwellhunt-listing-report";
// "A visitor saw version B of the running split test" (Apps Script Experiments.gs): only a count, with no visitor details.
const EXPERIMENT_VIEW = "dwellhunt-experiment-view";
const EXPERIMENT_KEY = /^[a-z0-9-]{1,40}$/;
// Buyer video viewing requests on owner listings (Apps Script ViewingRequests.gs): free times (GET) and a request (human check).
const OWNER_SLOTS = "dwellhunt-owner-slots";
const VIEWING_REQUEST = "dwellhunt-viewing-request";
// Agent accounts (Apps Script Agents.gs). Applying, asking for a code and sending a listing need a human check;
// checking a code and reading or ending a session rely on the code's attempt limit or the session token instead.
const AGENT_TASKS: Record<string, string> = {
  "dwellhunt-agent-signup": "agent_signup", "dwellhunt-agent-code": "agent_code", "dwellhunt-agent-verify": "agent_verify",
  "dwellhunt-agent-me": "agent_me", "dwellhunt-agent-signout": "agent_signout", "dwellhunt-agent-listing": "agent_listing",
  "dwellhunt-agent-profile": "agent_profile_save", "dwellhunt-agent-post": "agent_post", "dwellhunt-agent-post-delete": "agent_post_delete",
  "dwellhunt-agent-telegram": "agent_telegram", "dwellhunt-agent-login": "agent_login", "dwellhunt-agent-password": "agent_password",
  "dwellhunt-agent-listing-check": "agent_listing_check", "dwellhunt-agent-leads": "agent_leads", "dwellhunt-agent-lead-update": "agent_lead_update", "dwellhunt-agent-google": "agent_google",
  "dwellhunt-agent-times": "agent_times", "dwellhunt-agent-listing-edit": "agent_listing_edit",
};
// "Continue with Google": the browser gets a signed ID token from Google and the Worker checks it here (signature against
// Google's published keys, issuer, our client ID, expiry, verified email). Apps Script only ever sees the proven email.
type GoogleKey = JsonWebKey & { kid?: string };
let googleKeys: { keys: GoogleKey[]; until: number } | null = null;
async function googleKey(kid: string) {
  if (!googleKeys || googleKeys.until < Date.now() || !googleKeys.keys.some(k => k.kid === kid)) {
    const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
    if (!response.ok) throw new Error("GOOGLE_KEYS_UNAVAILABLE");
    const body = await response.json() as { keys?: GoogleKey[] };
    const age = Number(/max-age=(\d+)/.exec(response.headers.get("cache-control") ?? "")?.[1] ?? 3600);
    googleKeys = { keys: Array.isArray(body.keys) ? body.keys : [], until: Date.now() + Math.min(age, 86_400) * 1000 };
  }
  return googleKeys.keys.find(k => k.kid === kid);
}
/** The proven email of a Google ID token, or null. "authoritative" is true when Google itself runs the mailbox
 * (Gmail or a Google Workspace domain); for other addresses Google only checked it once, so it cannot sign anyone in. */
export async function verifyGoogleToken(credential: unknown, clientId: string, now = Date.now()) {
  if (typeof credential !== "string" || credential.length > 4096) return null;
  const parts = credential.split(".");
  if (parts.length !== 3 || parts.some(p => !/^[A-Za-z0-9_-]+$/.test(p))) return null;
  const bytes = (p: string) => Uint8Array.from(atob(p.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
  let header: Record<string, unknown>, claims: Record<string, unknown>;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(bytes(parts[1])));
  } catch { return null; }
  if (header.alg !== "RS256" || typeof header.kid !== "string") return null;
  const jwk = await googleKey(header.kid);
  if (!jwk) return null;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
  if (!await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, bytes(parts[2]), signed)) return null;
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!["accounts.google.com", "https://accounts.google.com"].includes(String(claims.iss)) || claims.aud !== clientId) return null;
  if (!(Number(claims.exp) * 1000 > now) || claims.email_verified !== true || !email || email.length > 254) return null;
  return { email, issuedAt: Number(claims.iat) * 1000,
    authoritative: email.endsWith("@gmail.com") || (typeof claims.hd === "string" && claims.hd.length > 0) };
}
// Agent passwords: the browser stretches the password (PBKDF2, password-strength.js) so the plain password never reaches
// DwellHunt. The Worker keys that with its own secret, and Apps Script stores only a salted hash of the result.
export async function passwordVerifier(key: string, email: string, pepper: string) {
  const enc = new TextEncoder();
  const mac = await crypto.subtle.importKey("raw", enc.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", mac, enc.encode(email + "|" + key)))].map(x => x.toString(16).padStart(2, "0")).join("");
}
// Owners and Agents bot webhooks: the path alone decides which bot the update is for. Each bot's webhook secret is
// SHA-256 hex of TELEGRAM_WEBHOOK_SECRET + "|owner-bot" / "|agent-bot"; Apps Script (registerOwnerAndAgentBots)
// derives the same value from its copy, so no second secret has to be copied by hand.
const BOT_TASKS: Record<string, { bot: "owner" | "agent" }> = {
  "dwellhunt-owner-bot": { bot: "owner" },
  "dwellhunt-agent-bot": { bot: "agent" },
};
export async function botWebhookSecret(base: string | undefined, bot: string) {
  if (!base) return undefined;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(base + "|" + bot + "-bot"));
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, "0")).join("");
}
// Read-only public agent pages (GET). Only public profile fields leave the gateway.
const AGENT_PUBLIC_TASKS: Record<string, string> = { "dwellhunt-agents-public": "agents_public", "dwellhunt-agent-public": "agent_public" };
const cut = (v: unknown, n: number) => String(v ?? "").slice(0, n);
const cloudinary = (v: unknown) => /^https:\/\/res\.cloudinary\.com\//.test(String(v ?? "")) ? cut(v, 400) : "";
const num = (v: unknown) => Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : null;
const POST_TOPICS = ["listed", "price", "viewing", "closed", "tip"];
// A post's listing card: public listing fields only.
const safePostListing = (x: unknown) => { const l = x && typeof x === "object" ? x as Record<string, unknown> : null;
  if (!l || !/^OL-\d{4}-\d{4}$/.test(String(l.reference ?? ""))) return undefined;
  return { reference: cut(l.reference, 20), title: cut(l.title, 120), purpose: l.purpose === "buy" ? "buy" : "rent", price: num(l.price), currency: cut(l.currency, 3),
    pricePeriod: cut(l.pricePeriod, 10), bedrooms: num(l.bedrooms), bathrooms: num(l.bathrooms), floorArea: num(l.floorArea), floorUnit: cut(l.floorUnit, 10),
    place: cut(l.place, 120), photo: cloudinary(l.photo), live: l.live === true, checked: l.checked === true }; };
const safePost = (x: unknown) => { const p = x && typeof x === "object" ? x as Record<string, unknown> : {};
  return { id: cut(p.id, 20), agentId: cut(p.agentId, 20), kind: p.kind === "story" ? "story" : "post", caption: cut(p.caption, 500),
    topic: POST_TOPICS.includes(String(p.topic)) ? String(p.topic) : "", listing: safePostListing(p.listing),
    photo: /^https:\/\/res\.cloudinary\.com\//.test(String(p.photo ?? "")) ? cut(p.photo, 400) : "", listingRef: cut(p.listingRef, 20), at: cut(p.at, 40), expiresAt: cut(p.expiresAt, 40) }; };
export function publicAgentSafe(x: unknown) {
  const a = x && typeof x === "object" ? x as Record<string, unknown> : {};
  const out: Record<string, unknown> = { id: cut(a.id, 20), name: cut(a.name, 120), agency: cut(a.agency, 120), bio: cut(a.bio, 600),
    areas: Array.isArray(a.areas) ? a.areas.slice(0, 8).map(v => cut(v, 40)) : [], verified: a.verified === true,
    logo: /^https:\/\/res\.cloudinary\.com\//.test(String(a.logo ?? "")) ? cut(a.logo, 400) : "",
    videoViewings: a.videoViewings === true, registeredAgency: a.registeredAgency === true,
    ...(/^\d{9,15}$/.test(String(a.whatsapp ?? "")) ? { whatsapp: String(a.whatsapp) } : {}),
    ...(/^\d{9,15}$/.test(String(a.phone ?? "")) ? { phone: String(a.phone) } : {}),
    languages: Array.isArray(a.languages) ? a.languages.slice(0, 10).map(v => cut(v, 20)) : [] };
  if (Array.isArray(a.stories)) out.stories = a.stories.slice(0, 10).map(safePost);
  if (Array.isArray(a.posts)) out.posts = a.posts.slice(0, 30).map(safePost);
  if (Array.isArray(a.listings)) out.listings = a.listings.slice(0, 50);
  if (typeof a.listingCount === "number") out.listingCount = a.listingCount;
  return out;
}
const AGENT_TURNSTILE_ACTIONS: Record<string, string> = {
  "dwellhunt-agent-signup": "agent_signup", "dwellhunt-agent-code": "agent_signin", "dwellhunt-agent-login": "agent_signin", "dwellhunt-agent-google": "agent_signin", "dwellhunt-agent-listing": "owner_listing",
};
const AGENT_SESSION_TASKS = new Set(["dwellhunt-agent-me", "dwellhunt-agent-signout", "dwellhunt-agent-listing",
  "dwellhunt-agent-profile", "dwellhunt-agent-post", "dwellhunt-agent-post-delete", "dwellhunt-agent-telegram", "dwellhunt-agent-password", "dwellhunt-agent-listing-check", "dwellhunt-agent-listing-edit", "dwellhunt-agent-leads", "dwellhunt-agent-lead-update", "dwellhunt-agent-times"]);
/** Only these fields of an agent reply reach the browser. */
/** The agent's own viewing times (Apps Script AgentTimes.gs): rebuilt field by field, numbers and known words only. */
function agentTimesSafe(value: unknown) {
  const o = (x: unknown) => x && typeof x === "object" ? x as Record<string, unknown> : {};
  const list = (x: unknown, max: number) => Array.isArray(x) ? x.slice(0, max) : [];
  const t = o(value), kinds = o(t.kinds), n = (x: unknown) => Number(x) || 0;
  return {
    share: t.share === true, hours: list(t.hours, 7).map(x => ({ on: o(x).on === true, from: n(o(x).from), to: n(o(x).to) })),
    kinds: { video: kinds.video === true, visit: kinds.visit === true }, gap: n(t.gap), notice: n(t.notice), cap: n(t.cap),
    busy: list(t.busy, 450).map(x => String(x).slice(0, 15)),
    plan: Array.isArray(t.plan) ? list(t.plan, 90).map(x => ({ d: String(o(x).d).slice(0, 10), s: n(o(x).s), k: o(x).k === "visit" ? "visit" : "video" })) : null,
  };
}
export function agentSafeResponse(value: unknown) {
  const safe = safeResponse(value);
  const r = value && typeof value === "object" ? value as Record<string, unknown> : {};
  if (typeof r.session === "string" && /^[a-f0-9]{64}$/.test(r.session)) safe.session = r.session;
  if (typeof r.passwordSet === "boolean") safe.passwordSet = r.passwordSet;
  if (typeof r.expires === "string") safe.expires = r.expires.slice(0, 40);
  if (r.agent && typeof r.agent === "object") {
    const a = r.agent as Record<string, unknown>;
    safe.agent = Object.fromEntries(["id", "name", "agency", "email", "phone"].map(k => [k, String(a[k] ?? "").slice(0, 254)]));
    // Only the two states a signed-in agent can be in.
    if (a.status === "pending" || a.status === "approved") (safe.agent as Record<string, string>).status = a.status;
  }
  if (r.profile && typeof r.profile === "object") { const p = publicAgentSafe(r.profile); safe.profile = { bio: p.bio, areas: p.areas, logo: p.logo, videoViewings: p.videoViewings, languages: p.languages,
    showWhatsApp: (r.profile as Record<string, unknown>).showWhatsApp === true,
    callPhone: /^\d{9,15}$/.test(String((r.profile as Record<string, unknown>).callPhone ?? "")) ? String((r.profile as Record<string, unknown>).callPhone) : "" }; }
  // Telegram connect: only a t.me start link and two flags reach the browser.
  if (typeof r.link === "string" && /^https:\/\/t\.me\/[A-Za-z0-9_]{5,32}\?start=[A-Za-z0-9_-]{8,64}$/.test(r.link)) safe.link = r.link;
  if (r.telegram && typeof r.telegram === "object") { const t = r.telegram as Record<string, unknown>; safe.telegram = { available: t.available === true, connected: t.connected === true }; }
  if (r.times && typeof r.times === "object") safe.times = agentTimesSafe(r.times);
  if (Array.isArray(r.booked)) safe.booked = r.booked.slice(0, 200).map(x => cut(x, 15));
  if (typeof r.emailed === "boolean") Object.assign(safe, { emailed: r.emailed, others: Number(r.others) || 0, missed: Number(r.missed) || 0 });
  if (Array.isArray(r.areas)) safe.areas = r.areas.slice(0, 12).map(x => { const a = x && typeof x === "object" ? x as Record<string, unknown> : {};
    return { area: String(a.area ?? "").slice(0, 60), listings: Number(a.listings) || 0, asked: Number(a.asked) || 0 }; });
  if (Array.isArray(r.posts)) safe.posts = r.posts.slice(0, 50).map(x => { const p = x && typeof x === "object" ? x as Record<string, unknown> : {};
    return { ...safePost(p), expired: p.expired === true }; });
  if (Array.isArray(r.leads)) safe.leads = r.leads.slice(0, 200).map(item => {
    const l = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const out: Record<string, unknown> = Object.fromEntries(["id", "date", "name", "phone", "email", "reference", "about", "message", "budget", "preferredDate", "preferredTime", "zone", "priority", "status", "note", "followUp"]
      .map(k => [k, String(l[k] ?? "").slice(0, 1000)]));
    out.next = Array.isArray(l.next) ? l.next.filter(x => ["c", "n", "v", "d", "m", "p"].includes(String(x))) : [];
    // What the agent can do about the viewing time this buyer chose (Apps Script AgentViewings.gs).
    if (l.time && typeof l.time === "object") { const t = l.time as Record<string, unknown>;
      out.time = { confirmed: t.confirmed === true, ahead: t.ahead === true, taken: t.taken === true, told: t.told === true, when: cut(t.when, 40), people: Number(t.people) || 0, place: Number(t.place) || 0, answer: t.answer === "yes" ? "yes" : "", start: Number(t.start) || 0, theirs: cut(t.theirs, 60) }; }
    out.erased = l.erased === true;
    return out;
  });
  // The agent's own free start times, for the "Send 3 times" button.
  if (r.free && typeof r.free === "object") { const f = r.free as Record<string, unknown>;
    const times = (v: unknown) => (Array.isArray(v) ? v : []).filter(x => typeof x === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/.test(x)).slice(0, 200);
    safe.free = { slots: times(f.slots), visitSlots: times(f.visitSlots) }; }
  if (Array.isArray(r.listings)) safe.listings = r.listings.slice(0, 100).map(item => {
    const l = item && typeof item === "object" ? item as Record<string, unknown> : {};
    const out: Record<string, unknown> = Object.fromEntries(["reference", "title", "status", "purpose", "category", "price", "currency", "pricePeriod", "city", "sentAt", "publishedAt", "expiresAt", "check"]
      .map(k => [k, String(l[k] ?? "").slice(0, 200)]));
    // Edit my listings (Apps Script Agents.gs): the agent's own text, three flags and the last few changes.
    if (l.editable === true) Object.assign(out, { editable: true, description: String(l.description ?? "").slice(0, 4000), underOffer: l.underOffer === true,
      verified: l.verified === true, canRenew: l.canRenew === true,
      history: (Array.isArray(l.history) ? l.history : []).slice(0, 5).map(x => { const c = x && typeof x === "object" ? x as Record<string, unknown> : {};
        return { at: cut(c.at, 40), field: cut(c.field, 40), old: cut(c.old, 300), now: cut(c.now, 300) }; }) });
    return out;
  });
  return safe;
}
const TASK_TIMEOUT_MS = 90_000;
const TERMINAL_FAILURES = new Set(["FAILED", "CRASHED", "CANCELED", "INTERRUPTED", "SYSTEM_FAILURE"]);

function json(body: unknown, status: number, headers: HeadersInit = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

function safeResponse(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return { ok: false, httpStatus: 503, code: "SERVICE_UNAVAILABLE" };
  const result = value as Record<string, unknown>;
  if (typeof result.ok !== "boolean" || !Number.isInteger(result.httpStatus) ||
      Number(result.httpStatus) < 200 || Number(result.httpStatus) > 599)
    return { ok: false, httpStatus: 503, code: "SERVICE_UNAVAILABLE" };
  const safe: Record<string, unknown> = { ok: result.ok, httpStatus: Number(result.httpStatus) };
  for (const key of ["code", "fields", "booking_id", "status", "duplicate", "message", "ignored", "reference"])
    if (result[key] !== undefined) safe[key] = result[key];
  return safe;
}

function sameSecret(value: string | null, expected: string | undefined) {
  if (!value || !expected || value.length !== expected.length) return false;
  let mismatch = 0;
  for (let i = 0; i < value.length; i++) mismatch |= value.charCodeAt(i) ^ expected.charCodeAt(i);
  return mismatch === 0;
}

async function idempotencyKey(taskId: string, payload: Record<string, unknown>) {
  const bytes = new TextEncoder().encode(`${taskId}:${JSON.stringify(payload)}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

type TurnstileCheck =
  | { ok: true }
  | { ok: false; reason: string; errorCodes?: string[]; hostname?: string; action?: string; httpStatus?: number };

async function verifyTurnstile(
  token: unknown,
  secret: string | undefined,
  expectedHostname: string,
  expectedAction?: string,
): Promise<TurnstileCheck> {
  if (typeof token !== "string" || !token) return { ok: false, reason: "missing_token" };
  if (!secret) return { ok: false, reason: "missing_secret" };
  const body = new URLSearchParams({ secret, response: token });
  let response: Response;
  try {
    response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
  } catch {
    return { ok: false, reason: "siteverify_network_error" };
  }
  if (!response.ok) {
    let errorCodes: string[] = [];
    try {
      const rejected: unknown = await response.json();
      if (rejected && typeof rejected === "object" && !Array.isArray(rejected)) {
        const codes = (rejected as { "error-codes"?: unknown })["error-codes"];
        if (Array.isArray(codes))
          errorCodes = codes.filter((code): code is string => typeof code === "string" && /^[a-z0-9-]{1,64}$/.test(code)).slice(0, 8);
      }
    } catch { /* Keep only the HTTP status when Siteverify returns a non-JSON error. */ }
    return { ok: false, reason: "siteverify_http_error", httpStatus: response.status, errorCodes };
  }

  let result: unknown;
  try { result = await response.json(); } catch {
    return { ok: false, reason: "siteverify_invalid_response" };
  }
  if (!result || typeof result !== "object" || Array.isArray(result))
    return { ok: false, reason: "siteverify_invalid_response" };

  const checked = result as { success?: unknown; hostname?: unknown; action?: unknown; "error-codes"?: unknown };
  const errorCodes = Array.isArray(checked["error-codes"])
    ? checked["error-codes"].filter((code): code is string => typeof code === "string" && /^[a-z0-9-]{1,64}$/.test(code)).slice(0, 8)
    : [];
  const hostname = typeof checked.hostname === "string" ? checked.hostname.slice(0, 253) : undefined;
  const action = typeof checked.action === "string" ? checked.action.slice(0, 32) : undefined;
  if (checked.success !== true)
    return { ok: false, reason: "siteverify_rejected", errorCodes };
  if (hostname !== expectedHostname)
    return { ok: false, reason: "hostname_mismatch", hostname, action };
  if (expectedAction && action !== expectedAction)
    return { ok: false, reason: "action_mismatch", hostname, action };
  return { ok: true };
}

async function triggerAndWait(taskId: string, payload: Record<string, unknown>, key: string, secret: string) {
  const headers = { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" };
  const started = await fetch(`https://api.trigger.dev/api/v1/tasks/${encodeURIComponent(taskId)}/trigger`, {
    method: "POST",
    headers,
    body: JSON.stringify({ payload, options: { idempotencyKey: key, ttl: "24h" } }),
  });
  if (!started.ok) throw new Error("Trigger.dev rejected the task request");
  const startBody: unknown = await started.json();
  const runId = startBody && typeof startBody === "object" ? (startBody as { id?: unknown }).id : undefined;
  if (typeof runId !== "string" || !/^run_[a-zA-Z0-9]+$/.test(runId)) throw new Error("Invalid task run response");

  const deadline = Date.now() + TASK_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const response = await fetch(`https://api.trigger.dev/api/v3/runs/${encodeURIComponent(runId)}`, { headers });
    if (!response.ok) throw new Error("Could not read the task run status");
    const run: unknown = await response.json();
    if (!run || typeof run !== "object") throw new Error("Invalid task run status");
    const result = run as { status?: unknown; output?: unknown };
    if (result.status === "COMPLETED") return result.output;
    if (typeof result.status === "string" && TERMINAL_FAILURES.has(result.status))
      throw new Error("Trigger.dev task failed");
    await new Promise(resolve => setTimeout(resolve, 700));
  }
  throw new Error("Task response deadline exceeded");
}

const GATEWAY_ACTIONS: Record<string, string> = {
  "dwellhunt-new-lead": "lead",
  "dwellhunt-lead-digest": "lead_digest",
  [OWNER_LISTING]: "owner_listing",
  [OWNER_PUBLIC]: "owner_listings_public",
  [LISTING_REPORT]: "listing_report",
  [EXPERIMENT_VIEW]: "experiment_view",
  ...AGENT_TASKS,
  ...AGENT_PUBLIC_TASKS,
  "dwellhunt-viewing-booking": "intake",
  "dwellhunt-viewing-agent-approval": "telegram",
  "dwellhunt-owner-bot": "telegram_bot",
  "dwellhunt-agent-bot": "telegram_bot",
  "dwellhunt-viewing-buyer-actions": "customer_action",
  "dwellhunt-viewing-reminders-recovery": "reminders",
  "dwellhunt-viewing-completion-followup": "followup",
  "dwellhunt-owner-availability": "owner_availability",
  "dwellhunt-owner-availability-tick": "owner_availability_tick",
  "dwellhunt-viewing-requests-tick": "viewing_requests_tick",
  "dwellhunt-owner-slots": "owner_slots_public",
  "dwellhunt-viewing-request": "viewing_request",
  "dwellhunt-viewing-manage": "viewing_manage",
  "dwellhunt-agent-viewing": "agent_viewing",
};
const GATEWAY_TIMEOUT_MS = 60_000;

/** Fixed, value-free reasons. Only these codes are ever logged for gateway failures. */
export class GatewayFailure extends Error {
  constructor(readonly code: string) { super(code); this.name = "GatewayFailure"; }
}

export function usesAppsScriptDirect(env: Pick<Env, "VIEWING_BACKEND">, taskId: string) {
  return env.VIEWING_BACKEND === "apps-script" && taskId in GATEWAY_ACTIONS;
}

function jsonObject(value: string | undefined, code: string): Record<string, unknown> {
  let parsed: unknown;
  try { parsed = JSON.parse(value || ""); } catch { throw new GatewayFailure(code); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new GatewayFailure(code);
  return parsed as Record<string, unknown>;
}

/** Same contract as src/gateway.ts callGateway, for the Cloudflare runtime. */
// Apps Script runs one change at a time and answers BUSY_RETRY before doing anything, so asking again is safe.
// The timed sweeps are not repeated: the next minute runs them anyway.
const BACKGROUND_ACTIONS = new Set(["reminders", "followup", "viewing_health", "lead_digest", "meet_readiness", "owner_availability_tick", "viewing_requests_tick"]);
export const BUSY_RETRY_DELAYS_MS = [1500, 4000];
export async function callAppsScript(action: string, payload: Record<string, unknown>, env: Env) {
  for (let attempt = 0; ; attempt++) {
    const result = await callAppsScriptOnce(action, payload, env);
    if (result.code !== "BUSY_RETRY" || BACKGROUND_ACTIONS.has(action) || attempt >= BUSY_RETRY_DELAYS_MS.length) return result;
    await new Promise(resolve => setTimeout(resolve, BUSY_RETRY_DELAYS_MS[attempt]));
  }
}
async function callAppsScriptOnce(action: string, payload: Record<string, unknown>, env: Env) {
  let url: URL;
  try { url = new URL(env.APPS_SCRIPT_EXEC_URL || ""); } catch { throw new GatewayFailure("CONFIG_EXEC_URL"); }
  if (url.protocol !== "https:" || url.hostname !== "script.google.com" || !url.pathname.endsWith("/exec"))
    throw new GatewayFailure("CONFIG_EXEC_URL");
  const auth = jsonObject(env.APPS_SCRIPT_AUTH_BODY_JSON, "CONFIG_AUTH_BODY");
  if ("action" in auth || "payload" in auth || "environment" in auth) throw new GatewayFailure("CONFIG_AUTH_BODY");
  const extra = env.APPS_SCRIPT_AUTH_HEADERS_JSON ? jsonObject(env.APPS_SCRIPT_AUTH_HEADERS_JSON, "CONFIG_AUTH_HEADERS") : {};
  if (Object.keys(extra).some(k => ["content-type", "host", "content-length"].includes(k.toLowerCase())) ||
      Object.values(extra).some(v => typeof v !== "string")) throw new GatewayFailure("CONFIG_AUTH_HEADERS");
  const environment = env.AUTOMATION_ENVIRONMENT === "production" ? "production" : "development";
  let response: Response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { ...extra as Record<string, string>, "Content-Type": "application/json" },
      body: JSON.stringify({ ...auth, action, payload, environment }),
      signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
    });
  } catch (error) {
    throw new GatewayFailure(error instanceof Error && error.name === "TimeoutError" ? "GATEWAY_TIMEOUT" : "GATEWAY_NETWORK");
  }
  if (!response.ok) throw new GatewayFailure(`GATEWAY_HTTP_${response.status}`);
  const type = response.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() || "";
  if (type !== "application/json" && !type.endsWith("+json")) throw new GatewayFailure("GATEWAY_NON_JSON");
  let result: unknown;
  try { result = await response.json(); } catch { throw new GatewayFailure("GATEWAY_MALFORMED_JSON"); }
  if (!result || typeof result !== "object" || Array.isArray(result)) throw new GatewayFailure("GATEWAY_INVALID_RESPONSE");
  const r = result as Record<string, unknown>;
  // Apps Script reports its own internal failures as SERVICE_UNAVAILABLE plus a fixed diagnostic code.
  if (r.ok === false && r.code === "SERVICE_UNAVAILABLE" && typeof r.diagnostic_code === "string" &&
      /^[A-Z][A-Z0-9_]{2,40}$/.test(r.diagnostic_code))
    throw new GatewayFailure(`SCRIPT_${r.diagnostic_code}`);
  return r;
}

function failureCode(error: unknown) {
  return error instanceof GatewayFailure ? error.code : "UNEXPECTED";
}

async function runMaintenanceDirect(scheduledTime: number, env: Env) {
  // The COLD-lead digest is checked every fifth minute; Apps Script sends it once a day after 18:00 Sri Lanka time.
  const fifth = Math.floor(scheduledTime / 60_000) % 5 === 0;
  const tasks = [...maintenanceTasksAt(scheduledTime), ...(fifth ? ["dwellhunt-lead-digest"] : []),
    // Owner availability (Sunday 18:00 link, Monday 12:30 reminder) only when switched on for this Worker.
    // and the 12-hour answer-by expiry of video viewing requests.
    ...(fifth && env.OWNER_AVAILABILITY_SCHEDULE === "on" ? ["dwellhunt-owner-availability-tick", "dwellhunt-viewing-requests-tick"] : [])];
  for (const taskId of tasks) {
    const action = GATEWAY_ACTIONS[taskId];
    try {
      const result = await callAppsScript(action, {}, env);
      const errors = Number(result.errors || 0);
      if (result.ok !== true || errors > 0)
        // The gateway's fixed reason code (never data) says why a run was not ok.
        console.error("Viewing maintenance reported errors", { action, processed: Number(result.processed || 0), errors,
          code: String(result.code ?? "").slice(0, 40) });
      else console.log("Viewing maintenance ok", { action, processed: Number(result.processed || 0) });
    } catch (error) {
      // The next minute's run repeats the sweep, so a failed run is not retried here.
      console.error("Viewing maintenance failed", { action, reason: failureCode(error) });
    }
  }
}

// Owner weekly availability page (owner-availability.html, Apps Script OwnerAvailability.gs). The link's key is the
// proof: 64 hex characters, one per listing and week, so no human check is needed.
const OWNER_AVAILABILITY = "dwellhunt-owner-availability";
const AVAILABILITY_SLOT = /^[0-6]-(0[89]|1[0-9])(00|30)$/;
// In-person visits: 1 hour, on the hour, 08:00 to 19:00 starts.
const VISIT_SLOT = /^[0-6]-(0[89]|1[0-9])00$/;
export function availabilityRequest(x: unknown) {
  const p = x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {};
  const op = String(p.op ?? "");
  if (!/^OL-\d{4}-\d{4}$/.test(String(p.reference ?? "")) || !/^\d{4}-\d{2}-\d{2}$/.test(String(p.week ?? "")) ||
      !/^[a-f0-9]{64}$/.test(String(p.key ?? "")) || !["get", "save", "same", "pause"].includes(op)) return null;
  const out: Record<string, unknown> = { reference: p.reference, week: p.week, key: p.key, op };
  if (op === "save") {
    if (!Array.isArray(p.slots) || p.slots.length > 7 * 24 || !p.slots.every(s => typeof s === "string" && AVAILABILITY_SLOT.test(s))) return null;
    out.slots = p.slots;
    const visits = p.visitSlots === undefined ? [] : p.visitSlots;
    if (!Array.isArray(visits) || visits.length > 7 * 12 || !visits.every(s => typeof s === "string" && VISIT_SLOT.test(s))) return null;
    out.visitSlots = visits;
  }
  return out;
}
/** Only these fields of an availability reply reach the browser. */
export function availabilitySafe(x: unknown) {
  const r = x && typeof x === "object" ? x as Record<string, unknown> : {};
  const safe = safeResponse(r) as Record<string, unknown>;
  if (r.ok !== true || safe.ok !== true) return safe;
  return { ...safe, title: cut(r.title, 160), week: /^\d{4}-\d{2}-\d{2}$/.test(String(r.week ?? "")) ? r.week : "",
    slots: Array.isArray(r.slots) ? r.slots.filter(s => typeof s === "string" && AVAILABILITY_SLOT.test(s)).slice(0, 7 * 24) : [],
    visitSlots: Array.isArray(r.visitSlots) ? r.visitSlots.filter(s => typeof s === "string" && VISIT_SLOT.test(s)).slice(0, 7 * 12) : [],
    video: r.video === true, paused: r.paused === true, lastWeek: Number.isInteger(r.lastWeek) ? r.lastWeek : 0, editable: r.editable === true };
}
async function handleExperimentView(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  if (!request.headers.get("Origin")) return json({ ok: false, code: "ORIGIN_DENIED" }, 403, cors);
  const raw = await request.text();
  if (raw.length > 300) return json({ ok: false, code: "PAYLOAD_TOO_LARGE" }, 413, cors);
  let body: { key?: unknown; variant?: unknown } | null = null;
  try { body = JSON.parse(raw); } catch { /* refused below */ }
  if (!body || typeof body.key !== "string" || !EXPERIMENT_KEY.test(body.key) || (body.variant !== "A" && body.variant !== "B"))
    return json({ ok: false, code: "INVALID_REQUEST" }, 422, cors);
  if (!usesAppsScriptDirect(env, EXPERIMENT_VIEW)) return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  try {
    const safe = safeResponse(await callAppsScript("experiment_view", { key: body.key, variant: body.variant }, env));
    return json(safe, Number(safe.httpStatus), cors);
  } catch (error) {
    console.error("Apps Script gateway failed", { action: "experiment_view", reason: failureCode(error) });
    return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  }
}

async function handleOwnerAvailability(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";
  if (!contentType.startsWith("application/json") && !contentType.startsWith("text/plain")) return json({ ok: false, code: "JSON_REQUIRED" }, 415, cors);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ ok: false, code: "PAYLOAD_TOO_LARGE" }, 413, cors);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, code: "INVALID_JSON" }, 400, cors); }
  const payload = availabilityRequest(body);
  if (!payload) return json({ ok: false, code: "INVALID_REQUEST" }, 422, cors);
  if (!usesAppsScriptDirect(env, OWNER_AVAILABILITY)) return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  try {
    const safe = availabilitySafe(await callAppsScript("owner_availability", payload, env));
    return json(safe, Number(safe.httpStatus), cors);
  } catch (error) {
    console.error("Apps Script gateway failed", { action: "owner_availability", reason: failureCode(error) });
    return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  }
}

// The buyer's "cancel or choose another time" page (video-viewing.html, Apps Script ViewingReminders.gs). The request's
// manage key (64 hex characters, from the buyer's emails) is the proof, so no human check is needed.
const VIEWING_MANAGE = "dwellhunt-viewing-manage";
export function manageRequest(x: unknown) {
  const p = x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {};
  if (!/^VR-\d{4}-\d{4}$/.test(String(p.id ?? "")) || !/^[a-f0-9]{64}$/.test(String(p.key ?? "")) || !["get", "cancel", "feedback", "visit"].includes(String(p.op ?? ""))) return null;
  // Booking an in-person visit from the feedback page: only a well-formed UTC start time.
  if (p.op === "visit") return /^\d{4}-\d{2}-\d{2}T\d{2}:(00|30):00Z$/.test(String(p.slot ?? "")) ? { id: p.id, key: p.key, op: "visit", slot: p.slot } : null;
  if (p.op !== "feedback") return { id: p.id, key: p.key, op: p.op };
  // Feedback: satisfaction, the next step, two optional boxes, a short note, and "the call did not happen".
  const ticks = Array.isArray(p.ticks) ? p.ticks : [];
  if (ticks.length > 2 || !ticks.every(t => ["shown", "clear"].includes(t as string)) || (p.comment !== undefined && typeof p.comment !== "string")) return null;
  const satisfaction = ["great", "good", "poor"].includes(String(p.satisfaction)) ? p.satisfaction : "";
  const next = ["visit", "thinking", "no"].includes(String(p.next)) ? p.next : "";
  return { id: p.id, key: p.key, op: "feedback", satisfaction, next, ticks, comment: cut(p.comment, 500), missed: p.missed === true };
}
export function manageSafe(x: unknown) {
  const r = x && typeof x === "object" ? x as Record<string, unknown> : {};
  const safe = safeResponse(r) as Record<string, unknown>;
  if (r.ok !== true || safe.ok !== true) return safe;
  return { ...safe, title: cut(r.title, 160), reference: /^OL-\d{4}-\d{4}$/.test(String(r.reference ?? "")) ? r.reference : "",
    slot: /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/.test(String(r.slot ?? "")) ? r.slot : "", zone: cut(r.zone, 60),
    meet: /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/.test(String(r.meet ?? "")) ? r.meet : "", canCancel: r.canCancel === true,
    canFeedback: r.canFeedback === true, feedbackDone: r.feedbackDone === true,
    // In-person visits: the kind, and the address and directions the owner sent (already cleaned of phone numbers and emails).
    kind: r.kind === "visit" ? "visit" : "video", address: r.kind === "visit" ? cut(r.address, 600) : "",
    // After a video call: the owner's free in-person times for this buyer only, and the visit they booked.
    canBookVisit: r.canBookVisit === true, feedbackNext: ["visit", "thinking", "no"].includes(String(r.feedbackNext)) ? r.feedbackNext : "",
    visitSlots: r.canBookVisit === true && Array.isArray(r.visitSlots) ? r.visitSlots.filter(s => typeof s === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:(00|30):00Z$/.test(s)).slice(0, 200) : [],
    visitBooked: /^VR-\d{4}-\d{4}$/.test(String(r.visitBooked ?? "")) ? r.visitBooked : "", visitId: /^VR-\d{4}-\d{4}$/.test(String(r.visitId ?? "")) ? r.visitId : "" };
}
async function handleViewingManage(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 4096) return json({ ok: false, code: "PAYLOAD_TOO_LARGE" }, 413, cors);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, code: "INVALID_JSON" }, 400, cors); }
  const payload = manageRequest(body);
  if (!payload) return json({ ok: false, code: "INVALID_REQUEST" }, 422, cors);
  if (!usesAppsScriptDirect(env, VIEWING_MANAGE)) return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  try {
    const safe = manageSafe(await callAppsScript("viewing_manage", payload, env));
    return json(safe, Number(safe.httpStatus), cors);
  } catch (error) {
    console.error("Apps Script gateway failed", { action: "viewing_manage", reason: failureCode(error) });
    return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  }
}

// The buyer's answer about a viewing an agent confirmed (agent-viewing.html, Apps Script AgentViewings.gs): the key from the
// buyer's email is the proof, so no human check is needed. Opening the page only reads ("get").
const AGENT_VIEWING = "dwellhunt-agent-viewing";
export function agentViewingRequest(x: unknown) {
  const p = x && typeof x === "object" && !Array.isArray(x) ? x as Record<string, unknown> : {};
  return typeof p.id === "string" && /^lead[a-f0-9]{16}$/.test(p.id) && typeof p.key === "string" && /^[a-f0-9]{64}$/.test(p.key) &&
    typeof p.op === "string" && ["get", "yes", "no", "change"].includes(p.op) ? { id: p.id, key: p.key, op: p.op } : null;
}
export function agentViewingSafe(x: unknown) {
  const r = x && typeof x === "object" ? x as Record<string, unknown> : {};
  const safe = safeResponse(r) as Record<string, unknown>;
  if (r.ok !== true || safe.ok !== true) return safe;
  const start = Date.parse(String(r.start ?? ""));
  return { ...safe, status: ["confirmed", "cancelled", "past"].includes(String(r.status)) ? r.status : "cancelled", title: cut(r.title, 160), agent: cut(r.agent, 120),
    reference: /^OL-\d{4}-\d{4}$/.test(String(r.reference ?? "")) ? r.reference : "", start: Number.isFinite(start) ? new Date(start).toISOString() : "",
    kind: r.kind === "visit" ? "visit" : "video", answer: ["yes", "no", "change"].includes(String(r.answer)) ? r.answer : "" };
}
async function handleAgentViewing(request: Request, env: Env, cors: HeadersInit): Promise<Response> {
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 1024) return json({ ok: false, code: "PAYLOAD_TOO_LARGE" }, 413, cors);
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, code: "INVALID_JSON" }, 400, cors); }
  const payload = agentViewingRequest(body);
  if (!payload) return json({ ok: false, code: "INVALID_REQUEST" }, 422, cors);
  if (!usesAppsScriptDirect(env, AGENT_VIEWING)) return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  try {
    const safe = agentViewingSafe(await callAppsScript("agent_viewing", payload, env));
    return json(safe, Number(safe.httpStatus), cors);
  } catch (error) {
    console.error("Apps Script gateway failed", { action: "agent_viewing", reason: failureCode(error) });
    return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
  }
}

// WhatsApp Cloud API webhook for DwellHunt's public number (Apps Script WhatsApp.gs). Meta calls it without an Origin.
export const WHATSAPP_PATH = "/api/dwellhunt/whatsapp";

async function hmacHex(key: string, body: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(body)))].map(b => b.toString(16).padStart(2, "0")).join("");
}

/** Only the fields Apps Script needs: new messages, and delivery failures. Read receipts and other statuses are dropped. */
export function whatsappEvents(body: unknown) {
  const out = { phoneNumberId: "", messages: [] as Record<string, string>[], failures: [] as Record<string, string>[] };
  const b = body && typeof body === "object" ? body as Record<string, any> : {};
  if (b.object !== "whatsapp_business_account" || !Array.isArray(b.entry)) return out;
  for (const entry of b.entry.slice(0, 10)) for (const change of Array.isArray(entry?.changes) ? entry.changes.slice(0, 10) : []) {
    const v = change?.field === "messages" && change.value && typeof change.value === "object" ? change.value : null;
    if (!v) continue;
    out.phoneNumberId ||= cut(v.metadata?.phone_number_id, 40);
    const names: Record<string, string> = {};
    for (const c of Array.isArray(v.contacts) ? v.contacts : []) names[cut(c?.wa_id, 20)] = cut(c?.profile?.name, 60);
    for (const m of Array.isArray(v.messages) ? v.messages.slice(0, 20) : []) {
      const type = cut(m?.type, 20), media = m && typeof m[type] === "object" ? m[type] : {};
      out.messages.push({ id: cut(m?.id, 200), from: cut(m?.from, 20), type, name: names[cut(m?.from, 20)] ?? "",
        text: cut(type === "text" ? m.text?.body : type === "button" ? m.button?.text
          : type === "interactive" ? (m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title)
          : type === "location" ? [m.location?.name, m.location?.address, m.location?.latitude, m.location?.longitude].filter(x => x != null && x !== "").join(", ") : "", 3000),
        caption: cut(media?.caption, 1000), mediaId: ["image", "document", "audio", "video", "sticker"].includes(type) ? cut(media?.id, 100) : "",
        filename: cut(media?.filename, 120) });
    }
    for (const s of Array.isArray(v.statuses) ? v.statuses.slice(0, 20) : [])
      if (s?.status === "failed") out.failures.push({ recipient: cut(s.recipient_id, 20), code: cut(s.errors?.[0]?.code, 12), title: cut(s.errors?.[0]?.title, 200) });
  }
  return out;
}

async function handleWhatsApp(request: Request, env: Env): Promise<Response> {
  if (request.method === "GET") {
    // Meta's one-time check when the callback URL is saved.
    // Stray spaces or line breaks from pasting or piping the secret are ignored.
    const q = new URL(request.url).searchParams;
    const sent = (q.get("hub.verify_token") ?? "").trim(), expected = env.WHATSAPP_VERIFY_TOKEN?.trim();
    if (q.get("hub.mode") === "subscribe" && sameSecret(sent, expected))
      return new Response(cut(q.get("hub.challenge"), 200), { status: 200, headers: { "Content-Type": "text/plain" } });
    // Lengths only, never the values, so a mismatch can be diagnosed.
    console.warn("WhatsApp webhook check refused", { mode: cut(q.get("hub.mode"), 20), sentLength: sent.length,
      savedLength: expected?.length ?? 0, savedRawLength: env.WHATSAPP_VERIFY_TOKEN?.length ?? 0 });
    return json({ ok: false, code: "UNAUTHORIZED" }, 403);
  }
  if (request.method !== "POST") return json({ ok: false, code: "METHOD_NOT_ALLOWED" }, 405);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES) return json({ ok: false, code: "PAYLOAD_TOO_LARGE" }, 413);
  const signature = request.headers.get("x-hub-signature-256") ?? "";
  const appSecret = env.WHATSAPP_APP_SECRET?.trim();
  if (!appSecret || !sameSecret(signature, "sha256=" + await hmacHex(appSecret, raw))) {
    // Lengths only: a Meta app secret is 32 characters.
    console.warn("WhatsApp signature refused", { signed: signature.startsWith("sha256="), savedLength: appSecret?.length ?? 0,
      savedRawLength: env.WHATSAPP_APP_SECRET?.length ?? 0 });
    return json({ ok: false, code: "UNAUTHORIZED" }, 401);
  }
  let body: unknown;
  try { body = JSON.parse(raw); } catch { return json({ ok: false, code: "INVALID_JSON" }, 400); }
  const events = whatsappEvents(body);
  // Read receipts and "delivered" notices need no work; answer them without calling Apps Script.
  if (!events.messages.length && !events.failures.length) return json({ ok: true }, 200);
  if (env.VIEWING_BACKEND !== "apps-script") return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503);
  try {
    const result = await callAppsScript("whatsapp_inbound", events, env);
    if (result.ok !== true) console.warn("WhatsApp update not handled", { code: String(result.code ?? "").slice(0, 40) });
    // Fixed result codes and counts only, never message contents.
    else console.log("WhatsApp update handled", { status: String(result.status ?? "").slice(0, 40), processed: Number(result.processed ?? 0),
      messages: events.messages.length, failures: events.failures.length });
    return json({ ok: result.ok === true }, 200);
  } catch (error) {
    // Meta retries non-2xx replies, and Apps Script skips message IDs it has already logged.
    console.error("Apps Script gateway failed", { action: "whatsapp_inbound", reason: failureCode(error) });
    return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503);
  }
}

export function maintenanceTasksAt(scheduledTime: number): string[] {
  const tasks = ["dwellhunt-viewing-reminders-recovery"];
  if (Math.floor(scheduledTime / 60_000) % 5 === 0)
    tasks.push("dwellhunt-viewing-completion-followup");
  return tasks;
}

async function enqueueMaintenance(scheduledTime: number, env: Env) {
  for (const taskId of maintenanceTasksAt(scheduledTime)) {
    const response = await fetch(`https://api.trigger.dev/api/v1/tasks/${taskId}/trigger`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.TRIGGER_SECRET_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ payload: {}, options: {
        idempotencyKey: `${env.AUTOMATION_ENVIRONMENT}-cron:${taskId}:${Math.floor(scheduledTime / 60_000)}`,
        ttl: "2m",
      } }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) throw new Error(`Viewing automation enqueue failed (${response.status})`);
  }
}

export default {
  scheduled(event: { scheduledTime: number }, env: Env, ctx: { waitUntil(promise: Promise<unknown>): void }) {
    const validTarget = (env.AUTOMATION_ENVIRONMENT === "development" && env.WEBSITE_ORIGIN === "https://development.dwellhunt-viewing-dev.pages.dev") ||
      (env.AUTOMATION_ENVIRONMENT === "production" && env.WEBSITE_ORIGIN === "https://mfds824.github.io");
    if (env.AUTOMATION_ENABLED !== "true" || !validTarget) return;
    ctx.waitUntil(env.VIEWING_BACKEND === "apps-script"
      ? runMaintenanceDirect(event.scheduledTime, env)
      : enqueueMaintenance(event.scheduledTime, env));
  },
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin");
    const path = new URL(request.url).pathname;
    if (path === WHATSAPP_PATH) return handleWhatsApp(request, env);
    const taskId = ROUTES[path];
    const githubTest = env.AUTOMATION_ENVIRONMENT === "development" &&
      env.VIEWING_TEST_ORIGIN === "https://mfds824.github.io" && origin === env.VIEWING_TEST_ORIGIN &&
      ["dwellhunt-viewing-booking", "dwellhunt-viewing-buyer-actions", OWNER_AVAILABILITY, VIEWING_MANAGE].includes(taskId);
    const cors: HeadersInit = { Vary: "Origin" };
    if (origin && origin !== env.WEBSITE_ORIGIN && !githubTest) return json({ ok: false, code: "ORIGIN_DENIED" }, 403);
    if (origin && (origin === env.WEBSITE_ORIGIN || githubTest)) {
      Object.assign(cors, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": taskId === OWNER_PUBLIC || taskId === OWNER_SLOTS || taskId in AGENT_PUBLIC_TASKS ? "GET, OPTIONS" : "POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
      });
    }

    if (!taskId) return json({ ok: false, code: "NOT_FOUND" }, 404, cors);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (taskId in AGENT_PUBLIC_TASKS) {
      if (request.method !== "GET") return json({ ok: false, code: "METHOD_NOT_ALLOWED" }, 405, cors);
      const id = new URL(request.url).searchParams.get("id") || "";
      if (taskId === "dwellhunt-agent-public" && !/^AG-\d{4}-\d{4}$/.test(id)) return json({ ok: false, code: "NOT_FOUND" }, 404, cors);
      if (!usesAppsScriptDirect(env, taskId)) return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
      try {
        const result = await callAppsScript(GATEWAY_ACTIONS[taskId], taskId === "dwellhunt-agent-public" ? { id } : {}, env);
        if (result.ok !== true) return json({ ok: false, code: String(result.code || "NOT_FOUND").slice(0, 40) }, Number(result.httpStatus) || 404, cors);
        const body = taskId === "dwellhunt-agent-public" ? { ok: true, agent: publicAgentSafe(result.agent) }
          : { ok: true, agents: Array.isArray(result.agents) ? result.agents.slice(0, 200).map(publicAgentSafe) : [] };
        return json(body, 200, { ...cors, "Cache-Control": "public, max-age=60" });
      } catch (error) {
        console.error("Apps Script gateway failed", { action: GATEWAY_ACTIONS[taskId], reason: failureCode(error) });
        return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
      }
    }
    if (taskId === OWNER_SLOTS) {
      // Read-only: the free video viewing times of one owner listing, as UTC start times.
      if (request.method !== "GET") return json({ ok: false, code: "METHOD_NOT_ALLOWED" }, 405, cors);
      const reference = new URL(request.url).searchParams.get("ref") || "";
      if (!/^OL-\d{4}-\d{4}$/.test(reference)) return json({ ok: false, code: "NOT_FOUND" }, 404, cors);
      if (!usesAppsScriptDirect(env, taskId)) return json({ ok: true, slots: [] }, 200, cors);
      try {
        const result = await callAppsScript(GATEWAY_ACTIONS[taskId], { reference }, env);
        const times = (list: unknown) => result.ok === true && Array.isArray(list)
          ? list.filter(v => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:(00|30):00Z$/.test(v)).slice(0, 400) : [];
        return json({ ok: true, slots: times(result.slots), visitSlots: times(result.visitSlots) }, 200, { ...cors, "Cache-Control": "public, max-age=60" });
      } catch (error) {
        console.error("Apps Script gateway failed", { action: GATEWAY_ACTIONS[taskId], reason: failureCode(error) });
        return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
      }
    }
    if (taskId === OWNER_PUBLIC) {
      // Read-only feed of verified owner listings. Only listing fields leave the gateway; a short cache absorbs traffic.
      if (request.method !== "GET") return json({ ok: false, code: "METHOD_NOT_ALLOWED" }, 405, cors);
      if (!usesAppsScriptDirect(env, taskId)) return json({ ok: true, listings: [] }, 200, cors);
      try {
        const result = await callAppsScript(GATEWAY_ACTIONS[taskId], {}, env);
        const listings = result.ok === true && Array.isArray(result.listings) ? result.listings.slice(0, 200) : null;
        if (!listings) throw new GatewayFailure("GATEWAY_INVALID_RESPONSE");
        const test = result.experiment as { key?: unknown; split?: unknown } | undefined;
        const experiment = test && typeof test.key === "string" && EXPERIMENT_KEY.test(test.key) && Number(test.split) > 0 && Number(test.split) < 100
          ? { experiment: { key: test.key, split: Number(test.split) } } : {};
        return json({ ok: true, listings, ...experiment }, 200, { ...cors, "Cache-Control": "public, max-age=120" });
      } catch (error) {
        console.error("Apps Script gateway failed", { action: GATEWAY_ACTIONS[taskId], reason: failureCode(error) });
        return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
      }
    }
    if (request.method !== "POST") return json({ ok: false, code: "METHOD_NOT_ALLOWED" }, 405, cors);
    if (taskId === EXPERIMENT_VIEW) return handleExperimentView(request, env, cors);
    if (taskId === OWNER_AVAILABILITY) return handleOwnerAvailability(request, env, cors);
    if (taskId === VIEWING_MANAGE) return handleViewingManage(request, env, cors);
    if (taskId === AGENT_VIEWING) return handleAgentViewing(request, env, cors);
    if(env.AUTOMATION_ENVIRONMENT === "production" && env.PUBLIC_BOOKINGS_ENABLED !== "true" &&
      ["dwellhunt-viewing-booking","dwellhunt-viewing-buyer-actions"].includes(taskId))
      return json({ok:false,code:"BOOKINGS_NOT_OPEN"},503,cors);
    if (taskId === "dwellhunt-viewing-agent-approval" &&
        !sameSecret(request.headers.get("x-telegram-bot-api-secret-token"), env.TELEGRAM_WEBHOOK_SECRET))
      return json({ ok: false, code: "UNAUTHORIZED" }, 401, cors);
    if (taskId in BOT_TASKS && !sameSecret(request.headers.get("x-telegram-bot-api-secret-token"), await botWebhookSecret(env.TELEGRAM_WEBHOOK_SECRET, BOT_TASKS[taskId].bot)))
      return json({ ok: false, code: "UNAUTHORIZED" }, 401, cors);
    const contentType = request.headers.get("Content-Type")?.toLowerCase() ?? "";
    // The staging booking UI sends text/plain JSON to avoid an unnecessary CORS preflight.
    if (!contentType.startsWith("application/json") && !contentType.startsWith("text/plain"))
      return json({ ok: false, code: "JSON_REQUIRED" }, 415, cors);

    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > MAX_BODY_BYTES)
      return json({ ok: false, code: "PAYLOAD_TOO_LARGE" }, 413, cors);
    let payload: unknown;
    try { payload = JSON.parse(raw); } catch { return json({ ok: false, code: "INVALID_JSON" }, 400, cors); }
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      return json({ ok: false, code: "INVALID_PAYLOAD" }, 400, cors);

    const data = payload as Record<string, unknown>;
    if (AGENT_SESSION_TASKS.has(taskId) && !(typeof data.session === "string" && /^[a-f0-9]{64}$/.test(data.session)))
      return json({ ok: false, code: "SIGNED_OUT" }, 401, cors);
    if (taskId !== "dwellhunt-viewing-agent-approval" && !(taskId in BOT_TASKS) && !["dwellhunt-agent-verify", "dwellhunt-agent-me", "dwellhunt-agent-signout",
      "dwellhunt-agent-profile", "dwellhunt-agent-post", "dwellhunt-agent-post-delete", "dwellhunt-agent-telegram", "dwellhunt-agent-password", "dwellhunt-agent-listing-check", "dwellhunt-agent-listing-edit", "dwellhunt-agent-leads", "dwellhunt-agent-lead-update", "dwellhunt-agent-times"].includes(taskId)) {
      const turnstileToken = data.turnstile_token ?? data.turnstileToken ?? data["cf-turnstile-response"];
      if (taskId === "dwellhunt-viewing-booking" || taskId === "dwellhunt-viewing-buyer-actions") {
        // Apps Script is the sole Siteverify verifier for bookings and management actions. Forward the fresh token
        // through the authenticated Trigger.dev -> Apps Script gateway without consuming it here.
        if (typeof turnstileToken !== "string" || !turnstileToken || turnstileToken.length > 2048)
          return json({ ok: false, code: "HUMAN_VERIFICATION_REQUIRED" }, 403, cors);
        delete data.turnstileToken;
        delete data["cf-turnstile-response"];
        data.turnstile_token = turnstileToken;
      } else {
      let expectedHostname: string;
      try { expectedHostname = new URL(env.WEBSITE_ORIGIN).hostname; } catch {
        console.error("Turnstile configuration invalid", { reason: "invalid_website_origin" });
        return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
      }
      const expectedAction = taskId === "dwellhunt-new-lead" ? "lead" : taskId === OWNER_LISTING ? "owner_listing" : taskId === VIEWING_REQUEST ? "viewing_request"
        : taskId === LISTING_REPORT ? "listing_report" : AGENT_TURNSTILE_ACTIONS[taskId];
      const check = await verifyTurnstile(turnstileToken, env.TURNSTILE_SECRET_KEY, expectedHostname, expectedAction);
      if (!check.ok) {
        console.warn("Turnstile verification rejected", {
          reason: check.reason,
          httpStatus: check.httpStatus,
          errorCodes: check.errorCodes,
          hostname: check.hostname,
          action: check.action,
        });
        return json({ ok: false, code: "HUMAN_VERIFICATION_REQUIRED" }, 403, cors);
      }
      delete data.turnstileToken;
      delete data.turnstile_token;
      delete data["cf-turnstile-response"];
      }
    }
    if (taskId === "dwellhunt-new-lead" || taskId === OWNER_LISTING || taskId === LISTING_REPORT || taskId === VIEWING_REQUEST || taskId === "dwellhunt-agent-signup" || taskId === "dwellhunt-agent-listing") {
      // Hidden "website" honeypot field: a filled value means a bot. Reply as if accepted and enqueue nothing.
      if (typeof data.website === "string" && data.website.trim()) return json({ ok: true }, 200, cors);
      delete data.website;
    }
    if ((taskId === OWNER_LISTING || taskId === LISTING_REPORT || taskId === VIEWING_REQUEST || taskId in AGENT_TASKS || taskId in BOT_TASKS) && !usesAppsScriptDirect(env, taskId))
      return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
    if (taskId in BOT_TASKS) {
      // Telegram retries any non-2xx reply, so only a gateway outage (worth a retry) is not answered with 200.
      try {
        const result = await callAppsScript("telegram_bot", { bot: BOT_TASKS[taskId].bot, update: data }, env);
        const safe = safeResponse(result);
        // Only the bot and the gateway's fixed result code are logged, never the update itself.
        if (safe.ok !== true) console.warn("Telegram bot update not handled", { bot: BOT_TASKS[taskId].bot, code: String(safe.code ?? "") });
        return json({ ok: safe.ok === true }, 200, cors);
      } catch (error) {
        console.error("Apps Script gateway failed", { action: "telegram_bot", reason: failureCode(error) });
        return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
      }
    }
    // Google sign-in, and the optional Google-proven email on an application. Only the proven address goes on.
    if (taskId === "dwellhunt-agent-google" || (taskId === "dwellhunt-agent-signup" && data.googleCredential !== undefined)) {
      const clientId = env.GOOGLE_CLIENT_ID ?? "", signingIn = taskId === "dwellhunt-agent-google";
      if (!clientId) return json({ ok: false, code: "GOOGLE_UNAVAILABLE" }, 503, cors);
      let proven: Awaited<ReturnType<typeof verifyGoogleToken>>;
      try { proven = await verifyGoogleToken(signingIn ? data.credential : data.googleCredential, clientId); }
      catch { return json({ ok: false, code: "GOOGLE_UNAVAILABLE" }, 503, cors); }
      // A sign-in token must be fresh; an application form may take a while to fill in.
      if (!proven || (signingIn && !(proven.issuedAt > Date.now() - 600_000))) return json({ ok: false, code: "GOOGLE_FAILED" }, 401, cors);
      if (signingIn) {
        if (!proven.authoritative) return json({ ok: false, code: "GOOGLE_EMAIL_CODE" }, 403, cors);
        const keep = { email: proven.email, remember: data.remember === true };
        for (const key of Object.keys(data)) delete data[key];
        Object.assign(data, keep);
      } else { data.email = proven.email; delete data.googleCredential; }
    }
    if (taskId === "dwellhunt-agent-login" || taskId === "dwellhunt-agent-password") {
      const pepper = env.AGENT_PASSWORD_PEPPER ?? "", key = data.passwordKey, email = cut(data.email, 254).trim().toLowerCase();
      if (pepper.length < 32) return json({ ok: false, code: "PASSWORD_UNAVAILABLE" }, 503, cors);
      if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key)) return json({ ok: false, code: "INVALID_LOGIN" }, 401, cors);
      const keep: Record<string, unknown> = { email, verifier: await passwordVerifier(key, email, pepper) };
      if (taskId === "dwellhunt-agent-password") keep.session = data.session; else keep.remember = data.remember === true;
      // Only these fields go on: the password key, and any verifier sent by the browser, are dropped here.
      for (const key of Object.keys(data)) delete data[key];
      Object.assign(data, keep);
    }
    if (taskId === LISTING_REPORT) {
      for (const key of Object.keys(data)) if (!["reference", "reason", "note"].includes(key)) delete data[key];
      if (typeof data.reference !== "string" || !/^OL-\d{4}-\d{4}$/.test(data.reference)) return json({ ok: false, code: "INVALID_REQUEST" }, 422, cors);
    }
    if (taskId === "dwellhunt-new-lead" &&
        !(typeof data.email === "string" && data.email.trim()) &&
        !(typeof data.phone === "string" && data.phone.trim()))
      return json({ ok: false, code: "CONTACT_REQUIRED" }, 400, cors);

    if (usesAppsScriptDirect(env, taskId)) {
      try {
        const result = await callAppsScript(GATEWAY_ACTIONS[taskId], data, env);
        const safe = taskId in AGENT_TASKS ? agentSafeResponse(result) : safeResponse(result);
        return json(safe, Number(safe.httpStatus), cors);
      } catch (error) {
        console.error("Apps Script gateway failed", { action: GATEWAY_ACTIONS[taskId], reason: failureCode(error) });
        return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
      }
    }

    try {
      const output = await triggerAndWait(taskId, data, await idempotencyKey(taskId, data), env.TRIGGER_SECRET_KEY);
      if (taskId === "dwellhunt-new-lead") {
        const result = output && typeof output === "object" ? output as Record<string, unknown> : {};
        return json({ ok: true, duplicate: result.duplicate, priority: result.priority }, 200, cors);
      }
      const safe = safeResponse(output);
      return json(safe, Number(safe.httpStatus), cors);
    } catch {
      // Do not reveal secret values, request contents, or upstream internals to callers.
      return json({ ok: false, code: "SERVICE_UNAVAILABLE" }, 503, cors);
    }
  },
};
