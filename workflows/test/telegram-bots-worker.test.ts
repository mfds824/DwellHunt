import { test } from "node:test";
import assert from "node:assert/strict";
import worker, { botWebhookSecret } from "../cloudflare/worker";

const env = {
  TRIGGER_SECRET_KEY: "dummy-trigger-secret", WEBSITE_ORIGIN: "https://development.dwellhunt-viewing-dev.pages.dev",
  TELEGRAM_WEBHOOK_SECRET: "dummy-telegram-secret", TURNSTILE_SECRET_KEY: "dummy-turnstile-secret",
  AUTOMATION_ENABLED: "true", AUTOMATION_ENVIRONMENT: "development", VIEWING_BACKEND: "apps-script",
  APPS_SCRIPT_EXEC_URL: "https://script.google.com/macros/s/dummy/exec",
  APPS_SCRIPT_AUTH_BODY_JSON: JSON.stringify({ gateway_secret: "dummy-gateway-secret" }),
};
// Each bot's secret is derived from the shared Telegram webhook secret.
const OWNER = (await botWebhookSecret(env.TELEGRAM_WEBHOOK_SECRET, "owner"))!, AGENT = (await botWebhookSecret(env.TELEGRAM_WEBHOOK_SECRET, "agent"))!;
const update = { update_id: 1, message: { message_id: 1, text: "/help", chat: { id: 5, type: "private" }, from: { id: 5 } } };
const hook = (path: string, secret: string | null, body: unknown = update) => new Request("https://api.example.test/api/dwellhunt/telegram/" + path, {
  method: "POST", headers: { "Content-Type": "application/json", ...(secret ? { "X-Telegram-Bot-Api-Secret-Token": secret } : {}) }, body: JSON.stringify(body) });

function stub(reply: unknown) {
  const calls: any[] = [];
  globalThis.fetch = async (_input, init) => { calls.push(JSON.parse(String(init?.body))); return Response.json(reply); };
  return calls;
}

test("each bot webhook needs its own secret, and the path alone names the bot", async () => {
  const original = globalThis.fetch;
  try {
    let calls = stub({ ok: true, httpStatus: 200, status: "owner_help" });
    for (const [path, secret] of [["owners", null], ["owners", AGENT], ["owners", "dummy-telegram-secret"], ["agents", OWNER]] as const)
      assert.equal((await worker.fetch(hook(path, secret), env)).status, 401, `${path} with the wrong secret`);
    assert.equal(calls.length, 0);
    const owner = await worker.fetch(hook("owners", OWNER, { ...update, bot: "agent" }), env);
    assert.equal(owner.status, 200);
    assert.equal(calls[0].action, "telegram_bot");
    assert.equal(calls[0].payload.bot, "owner", "a bot field inside the update is ignored");
    assert.equal(calls[0].payload.update.message.text, "/help");
    calls = stub({ ok: true, httpStatus: 200 });
    await worker.fetch(hook("agents", AGENT), env);
    assert.equal(calls[0].payload.bot, "agent");
    // Without the shared secret the bot webhooks are refused entirely.
    assert.equal((await worker.fetch(hook("agents", AGENT), { ...env, TELEGRAM_WEBHOOK_SECRET: undefined })).status, 401);
  } finally { globalThis.fetch = original; }
});

test("bot webhooks answer 200 for refused updates (no Telegram retry storm) but 503 when the gateway is down", async () => {
  const original = globalThis.fetch;
  try {
    stub({ ok: false, httpStatus: 403, code: "UNAUTHORIZED_AGENT" });
    const refused = await worker.fetch(hook("owners", OWNER), env);
    assert.equal(refused.status, 200);
    assert.deepEqual(await refused.json(), { ok: false });
    globalThis.fetch = async () => { throw new Error("down"); };
    assert.equal((await worker.fetch(hook("owners", OWNER), env)).status, 503);
  } finally { globalThis.fetch = original; }
});

test("the dashboard's Connect Telegram needs a session, no human check, and passes only a t.me link and two flags", async () => {
  const original = globalThis.fetch;
  try {
    const post = (body: unknown) => new Request("https://api.example.test/api/dwellhunt/agents/telegram", {
      method: "POST", headers: { Origin: env.WEBSITE_ORIGIN, "Content-Type": "text/plain" }, body: JSON.stringify(body) });
    let calls = stub({ ok: true, httpStatus: 200 });
    assert.equal((await worker.fetch(post({}), env)).status, 401, "signed out");
    assert.equal(calls.length, 0);
    calls = stub({ ok: true, httpStatus: 200, status: "link", link: "https://t.me/DwellHuntAgentsBot?start=gabc12345", secret: "x" });
    const ok = await worker.fetch(post({ session: "a".repeat(64) }), env);
    assert.deepEqual(await ok.json(), { ok: true, httpStatus: 200, status: "link", link: "https://t.me/DwellHuntAgentsBot?start=gabc12345" });
    assert.equal(calls[0].action, "agent_telegram");
    stub({ ok: true, httpStatus: 200, status: "link", link: "https://evil.example/?start=x" });
    assert.equal("link" in (await (await worker.fetch(post({ session: "a".repeat(64) }), env)).json() as object), false);
    stub({ ok: true, httpStatus: 200, status: "signed_in", telegram: { available: true, connected: "yes", chat: 5 } });
    const me = await worker.fetch(new Request("https://api.example.test/api/dwellhunt/agents/me", {
      method: "POST", headers: { Origin: env.WEBSITE_ORIGIN, "Content-Type": "text/plain" }, body: JSON.stringify({ session: "a".repeat(64) }) }), env);
    assert.deepEqual((await me.json() as any).telegram, { available: true, connected: false });
  } finally { globalThis.fetch = original; }
});
