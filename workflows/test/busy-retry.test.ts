import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { callAppsScript, BUSY_RETRY_DELAYS_MS } from '../cloudflare/worker';

const env = { APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/dummy/exec', APPS_SCRIPT_AUTH_BODY_JSON: '{"gatewaySecret":"dummy"}', AUTOMATION_ENVIRONMENT: 'production' } as any;
const BUSY = { ok: false, httpStatus: 503, code: 'BUSY_RETRY' };

async function run(action: string, replies: unknown[]) {
  const original = globalThis.fetch, delays = [...BUSY_RETRY_DELAYS_MS];
  BUSY_RETRY_DELAYS_MS.splice(0, BUSY_RETRY_DELAYS_MS.length, 1, 1);
  let calls = 0;
  globalThis.fetch = (async () => Response.json(replies[Math.min(calls++, replies.length - 1)])) as typeof fetch;
  try { return { result: await callAppsScript(action, {}, env), calls }; }
  finally { globalThis.fetch = original; BUSY_RETRY_DELAYS_MS.splice(0, BUSY_RETRY_DELAYS_MS.length, ...delays); }
}

test('a busy reply to a person is asked again, up to two more times', async () => {
  const recovered = await run('lead', [BUSY, { ok: true, httpStatus: 200 }]);
  assert.equal(recovered.calls, 2); assert.equal(recovered.result.ok, true);
  const still = await run('lead', [BUSY]);
  assert.equal(still.calls, 3); assert.equal(still.result.code, 'BUSY_RETRY');
});

test('timed sweeps and other failures are not repeated', async () => {
  assert.equal((await run('lead_digest', [BUSY])).calls, 1);
  assert.equal((await run('lead', [{ ok: false, httpStatus: 422, code: 'INVALID_REQUEST' }])).calls, 1);
});

test('Apps Script lets people wait for the lock and timed sweeps give way', () => {
  const c: any = {};
  runInNewContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), c);
  for (const action of ['lead', 'viewing_request', 'owner_listing', 'agent_signup', 'agent_lead_update']) assert.equal(c.dhLockWaitMs_(action), 20000, action);
  for (const action of ['reminders', 'followup', 'lead_digest', 'viewing_requests_tick']) assert.equal(c.dhLockWaitMs_(action), 1500, action);
});
