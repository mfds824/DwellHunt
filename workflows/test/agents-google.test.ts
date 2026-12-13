import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import worker from '../cloudflare/worker';

const EMAIL = 'kamal@gmail.com', CLIENT = '123-abc.apps.googleusercontent.com';
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'k1' };
const b64 = (v: unknown) => Buffer.from(JSON.stringify(v)).toString('base64url');
function idToken(claims: Record<string, unknown> = {}, key = privateKey) {
  const at = Math.floor(Date.now() / 1000);
  const head = b64({ alg: 'RS256', kid: 'k1' }) + '.' + b64({ iss: 'https://accounts.google.com', aud: CLIENT, iat: at, exp: at + 3600,
    email: EMAIL, email_verified: true, ...claims });
  return head + '.' + sign('RSA-SHA256', Buffer.from(head), key).toString('base64url');
}

const env = { WEBSITE_ORIGIN: 'https://site.example.test', TURNSTILE_SECRET_KEY: 'dummy-turnstile-secret', GOOGLE_CLIENT_ID: CLIENT,
  VIEWING_BACKEND: 'apps-script', APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/dummy/exec', APPS_SCRIPT_AUTH_BODY_JSON: '{"gatewaySecret":"dummy"}',
  AUTOMATION_ENVIRONMENT: 'production' } as any;
const post = (path: string, body: unknown) => new Request('https://api.example.test/api/dwellhunt/agents/' + path, {
  method: 'POST', headers: { Origin: env.WEBSITE_ORIGIN, 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });
function stub(action: string, reply: unknown) {
  const sent: any[] = [];
  globalThis.fetch = (async (input: any, init: any) => {
    const url = String(input);
    if (url.includes('siteverify')) return Response.json({ success: true, hostname: 'site.example.test', action });
    if (url.includes('oauth2/v3/certs')) return Response.json({ keys: [jwk] });
    sent.push(JSON.parse(String(init.body)));
    return Response.json(reply);
  }) as typeof fetch;
  return sent;
}
const run = async (body: unknown, e = env) => { const r = await worker.fetch(post('google', body), e); return { status: r.status, body: await r.json() as any }; };

test('Worker: a good Google token sends on only the proven email, after the human check', async () => {
  const original = globalThis.fetch;
  try {
    const sent = stub('agent_signin', { ok: true, httpStatus: 200, status: 'signed_in', session: 'c'.repeat(64), agent: { id: 'AG-1' } });
    const r = await run({ turnstile_token: 't', credential: idToken(), remember: true, email: 'attacker@example.test' });
    assert.equal(r.status, 200); assert.equal(r.body.session, 'c'.repeat(64));
    assert.equal(sent[0].action, 'agent_google');
    assert.deepEqual(sent[0].payload, { email: EMAIL, remember: true });
    assert.equal((await run({ credential: idToken() })).status, 403, 'no human check, no sign-in');
  } finally { globalThis.fetch = original; }
});

test('Worker: forged, foreign, expired, stale or unverified tokens are refused, as are mailboxes Google does not run', async () => {
  const original = globalThis.fetch;
  try {
    const sent = stub('agent_signin', { ok: true, httpStatus: 200 });
    const other = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, at = Math.floor(Date.now() / 1000);
    for (const credential of [idToken({}, other), idToken({ aud: 'someone-else' }), idToken({ iss: 'https://evil.example' }), idToken({ exp: at - 10 }),
      idToken({ iat: at - 900 }), idToken({ email_verified: false }), 'not.a.token', undefined])
      assert.equal((await run({ turnstile_token: 't', credential })).body.code, 'GOOGLE_FAILED');
    assert.equal((await run({ turnstile_token: 't', credential: idToken({ email: 'k@agency.example.test' }) })).body.code, 'GOOGLE_EMAIL_CODE');
    assert.equal((await run({ turnstile_token: 't', credential: idToken() }, { ...env, GOOGLE_CLIENT_ID: undefined })).body.code, 'GOOGLE_UNAVAILABLE');
    assert.equal(sent.length, 0, 'nothing refused reaches Apps Script');
    await run({ turnstile_token: 't', credential: idToken({ email: 'k@agency.example.test', hd: 'agency.example.test' }) });
    assert.equal(sent[0].payload.email, 'k@agency.example.test', 'a Google Workspace address is accepted');
  } finally { globalThis.fetch = original; }
});

test('Worker: an application made with Google uses the proven email, not the typed one', async () => {
  const original = globalThis.fetch;
  try {
    const sent = stub('agent_signup', { ok: true, httpStatus: 200, status: 'pending' });
    const r = await worker.fetch(post('signup', { turnstile_token: 't', name: 'Kamal', email: 'someone@else.test', googleCredential: idToken({ iat: Math.floor(Date.now() / 1000) - 1200 }) }), env);
    assert.equal(r.status, 200);
    assert.equal(sent[0].payload.email, EMAIL); assert.equal('googleCredential' in sent[0].payload, false);
  } finally { globalThis.fetch = original; }
});

function backend(status: string) {
  const sheets: Record<string, any[][]> = {};
  const c: any = { PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    Utilities: { getUuid: () => randomUUID(), DigestAlgorithm: { SHA_256: 's' },
      computeDigest: (_: string, s: string) => [...createHash('sha256').update(s).digest()].map(b => (b > 127 ? b - 256 : b)) } };
  runInNewContext(['Code.gs', 'Agents.gs'].map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n'), c);
  c.sheet = (name: string, cols: string[]) => {
    const rows = sheets[name] ||= [cols.slice()];
    return { getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push(r.slice()); },
      getRange: (row: number, col: number, nr = 1, nc = 1) => ({
        getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(col - 1, col - 1 + nc).map(v => String(v ?? ''))),
        setValue: (v: any) => { rows[row - 1][col - 1] = v; } }) };
  };
  c.log = () => {}; c.DH_VIEWING_CONTEXT_ = 'production';
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), c.DH_AGENT_COLUMNS.map((k: string) => ({ 'Agent ID': 'AG-2611-0001', Status: status, Name: 'Kamal', Agency: 'Lanka', Email: EMAIL } as any)[k] ?? '')];
  return c;
}

test('Apps Script: only an approved or waiting agent gets a Google session, and it cannot set a password', () => {
  const c = backend('approved');
  const r = c.dhAgentGoogle_({ email: EMAIL.toUpperCase(), remember: true });
  assert.equal(r.status, 'signed_in');
  assert.equal(c.dhAgentSession_(r.session).agent.id, 'AG-2611-0001');
  assert.throws(() => c.dhAgentPasswordSet_({ session: r.session, email: EMAIL, verifier: 'a'.repeat(64) }), /CODE_REQUIRED/);
  assert.throws(() => c.dhAgentGoogle_({ email: 'nobody@gmail.com' }), /GOOGLE_NOT_APPROVED/);
  for (const status of ['suspended', 'rejected'])
    assert.throws(() => backend(status).dhAgentGoogle_({ email: EMAIL }), /GOOGLE_NOT_APPROVED/);
});
