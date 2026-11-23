import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import worker from '../cloudflare/worker';

const read = (f: string) => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8');
const source = ['Code.gs', 'Agents.gs'].map(read).join('\n');
const EMAIL = 'kamal@agency.example.test', GOOD = 'a'.repeat(64), BAD = 'b'.repeat(64);

function setup(status = 'approved') {
  const mail: any[] = [], sheets: Record<string, any[][]> = {};
  let clock = Date.parse('2026-11-24T06:00:00Z');
  class Clock extends Date { constructor(...a: any[]) { if (a.length) super(...(a as [any])); else super(clock); } static now() { return clock; } }
  const c: any = { Date: Clock, PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    MailApp: { sendEmail: (m: any) => { mail.push(m); } },
    Utilities: { getUuid: () => randomUUID(), DigestAlgorithm: { SHA_256: 's' },
      computeDigest: (_: string, s: string) => [...createHash('sha256').update(s).digest()].map(b => (b > 127 ? b - 256 : b)) } };
  runInNewContext(source, c);
  c.sheet = (name: string, cols: string[]) => {
    const rows = sheets[name] ||= [cols.slice()];
    return { getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push(r.slice()); },
      getRange: (row: number, col: number, nr = 1, nc = 1) => ({
        getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(col - 1, col - 1 + nc).map(v => String(v ?? ''))),
        setValue: (v: any) => { rows[row - 1][col - 1] = v; } }) };
  };
  c.log = () => {}; c.DH_VIEWING_CONTEXT_ = 'production';
  const row = c.DH_AGENT_COLUMNS.map((k: string) => ({ 'Agent ID': 'AG-2611-0001', Status: status, Name: 'Kamal', Agency: 'Lanka', Email: EMAIL, Phone: '+94771234567' } as any)[k] ?? '');
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), row];
  const byCode = (remember = true) => { c.dhAgentCode_({ email: EMAIL });
    return c.dhAgentVerify_({ email: EMAIL, code: /is:\s+(\d{6})/.exec(mail.at(-1).body)![1], remember }); };
  return { c, mail, sheets, row, byCode, skip: (min: number) => { clock += min * 60000; }, now: () => clock };
}
const login = (h: ReturnType<typeof setup>, verifier: string, remember = true) => h.c.dhAgentLogin_({ email: EMAIL, verifier, remember });

test('an agent creates a password after an email code and then signs in with it', () => {
  const h = setup();
  assert.throws(() => login(h, GOOD), /INVALID_LOGIN/, 'no password yet');
  const first = h.byCode();
  assert.equal(first.passwordSet, false);
  h.c.dhAgentPasswordSet_({ session: first.session, email: EMAIL, verifier: GOOD });
  assert.match(h.mail.at(-1).subject, /password was added/);
  assert.ok(!JSON.stringify(h.sheets.DwellHunt_Agent_Auth).includes(GOOD), 'the verifier itself is never stored');
  const r = login(h, GOOD);
  assert.equal(r.status, 'signed_in'); assert.equal(r.passwordSet, true);
  assert.equal(h.c.dhAgentSession_(r.session).agent.id, 'AG-2611-0001');
  assert.equal(h.c.dhAgentSession_(first.session).agent.id, 'AG-2611-0001', 'the device that set it stays signed in');
});

test('a password needs a fresh code session: password, old, legacy or other-email sessions are refused', () => {
  const h = setup();
  const s = h.byCode();
  assert.throws(() => h.c.dhAgentPasswordSet_({ session: s.session, email: 'x@y.test', verifier: GOOD }), /INVALID_REQUEST/);
  assert.throws(() => h.c.dhAgentPasswordSet_({ session: s.session, email: EMAIL, verifier: 'short' }), /INVALID_REQUEST/);
  h.c.dhAgentPasswordSet_({ session: s.session, email: EMAIL, verifier: GOOD });
  const p = login(h, GOOD);
  assert.throws(() => h.c.dhAgentPasswordSet_({ session: p.session, email: EMAIL, verifier: BAD }), /CODE_REQUIRED/);
  h.skip(16);
  assert.throws(() => h.c.dhAgentPasswordSet_({ session: s.session, email: EMAIL, verifier: BAD }), /CODE_REQUIRED/);
  const legacy = h.byCode();
  h.sheets.DwellHunt_Agent_Auth.at(-1)![5] = 0;
  assert.throws(() => h.c.dhAgentPasswordSet_({ session: legacy.session, email: EMAIL, verifier: BAD }), /CODE_REQUIRED/);
  assert.throws(() => h.c.dhAgentPasswordSet_({ session: 'f'.repeat(64), email: EMAIL, verifier: BAD }), /SIGNED_OUT/);
});

test('five wrong tries pause the password for 15 minutes with the same reply, and email codes still work', () => {
  const h = setup();
  h.c.dhAgentPasswordSet_({ session: h.byCode().session, email: EMAIL, verifier: GOOD });
  for (let i = 0; i < 4; i++) assert.throws(() => login(h, BAD), /INVALID_LOGIN/);
  assert.equal(login(h, GOOD).status, 'signed_in', 'a good sign-in clears the count');
  for (let i = 0; i < 5; i++) assert.throws(() => login(h, BAD), /INVALID_LOGIN/);
  assert.throws(() => login(h, GOOD), /INVALID_LOGIN/, 'paused');
  assert.equal(h.byCode().status, 'signed_in');
  h.skip(16);
  assert.equal(login(h, GOOD).status, 'signed_in');
});

test('changing the password ends the old one and other devices, and alerts the agent', () => {
  const h = setup();
  h.c.dhAgentPasswordSet_({ session: h.byCode().session, email: EMAIL, verifier: GOOD });
  const other = login(h, GOOD), here = h.byCode();
  h.c.dhAgentPasswordSet_({ session: here.session, email: EMAIL, verifier: BAD });
  assert.match(h.mail.at(-1).subject, /changed/);
  assert.throws(() => h.c.dhAgentSession_(other.session), /SIGNED_OUT/);
  assert.throws(() => login(h, GOOD), /INVALID_LOGIN/);
  assert.equal(login(h, BAD).status, 'signed_in');
});

test('suspended agents cannot use a password, unknown emails look the same, and an unkept sign-in is short', () => {
  const h = setup();
  h.c.dhAgentPasswordSet_({ session: h.byCode().session, email: EMAIL, verifier: GOOD });
  assert.equal(Date.parse(login(h, GOOD, false).expires) - h.now(), 12 * 3600000);
  assert.equal(Date.parse(login(h, GOOD).expires) - h.now(), 30 * 86400000);
  assert.equal(Date.parse(h.byCode(false).expires) - h.now(), 12 * 3600000);
  assert.throws(() => h.c.dhAgentLogin_({ email: 'nobody@example.test', verifier: GOOD }), /INVALID_LOGIN/);
  h.row[h.c.DH_AGENT_COLUMNS.indexOf('Status')] = 'suspended';
  assert.throws(() => login(h, GOOD), /INVALID_LOGIN/);
});

test('both actions are dispatched and allowed in Production', () => {
  const code = read('Code.gs');
  assert.match(code, /'agent_login','agent_password'/);
  assert.match(code, /=== 'agent_login'\) r = dhAgentLogin_/); assert.match(code, /=== 'agent_password'\) r = dhAgentPasswordSet_/);
});

const env: any = { TRIGGER_SECRET_KEY: 'd', WEBSITE_ORIGIN: 'https://development.dwellhunt-viewing-dev.pages.dev', TELEGRAM_WEBHOOK_SECRET: 'd', TURNSTILE_SECRET_KEY: 'd',
  AUTOMATION_ENABLED: 'true', AUTOMATION_ENVIRONMENT: 'development', VIEWING_BACKEND: 'apps-script', APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/dummy/exec',
  APPS_SCRIPT_AUTH_BODY_JSON: JSON.stringify({ gateway_secret: 'd' }), AGENT_PASSWORD_PEPPER: 'dummy-test-key-'.repeat(3) };
const post = (path: string, body: unknown) => new Request('https://api.example.test/api/dwellhunt/agents/' + path, { method: 'POST',
  headers: { Origin: env.WEBSITE_ORIGIN, 'Content-Type': 'text/plain' }, body: JSON.stringify(body) });

test('Worker: login needs the human check, forwards only a keyed verifier, and is off without the secret', async () => {
  const original = globalThis.fetch;
  const calls: any[] = []; let action = 'agent_signin';
  globalThis.fetch = async (input, init) => {
    if (String(input).includes('siteverify')) return Response.json({ success: true, hostname: 'development.dwellhunt-viewing-dev.pages.dev', action });
    calls.push(JSON.parse(String(init?.body)));
    return Response.json({ ok: true, httpStatus: 200, status: 'signed_in', session: 'c'.repeat(64), passwordSet: true, verifier: 'x' });
  };
  try {
    const body = { email: ' Kamal@Agency.example.test ', passwordKey: GOOD, verifier: BAD, remember: true, turnstile_token: 't' };
    const r = await worker.fetch(post('login', body), env);
    assert.equal(r.status, 200); const reply = await r.json() as any;
    assert.equal(reply.passwordSet, true); assert.equal('verifier' in reply, false);
    assert.equal(calls[0].action, 'agent_login');
    assert.deepEqual(Object.keys(calls[0].payload).sort(), ['email', 'remember', 'verifier']);
    assert.equal(calls[0].payload.email, EMAIL);
    assert.match(calls[0].payload.verifier, /^[a-f0-9]{64}$/); assert.ok(![GOOD, BAD].includes(calls[0].payload.verifier));
    const n = calls.length;
    assert.equal((await worker.fetch(post('login', { ...body, turnstile_token: undefined }), env)).status, 403);
    action = 'lead'; assert.equal((await worker.fetch(post('login', body), env)).status, 403); action = 'agent_signin';
    assert.equal((await worker.fetch(post('login', { ...body, passwordKey: 'plain password' }), env)).status, 401);
    assert.equal((await worker.fetch(post('login', body), { ...env, AGENT_PASSWORD_PEPPER: undefined })).status, 503);
    assert.equal((await worker.fetch(post('password', { email: EMAIL, passwordKey: GOOD }), env)).status, 401, 'setting needs a session');
    assert.equal(calls.length, n, 'none of these reached Apps Script');
    assert.equal((await worker.fetch(post('password', { session: 'c'.repeat(64), email: EMAIL, passwordKey: GOOD }), env)).status, 200);
    assert.deepEqual(Object.keys(calls.at(-1).payload).sort(), ['email', 'session', 'verifier']);
    assert.equal(calls.at(-1).payload.verifier, calls[0].payload.verifier, 'setting and signing in agree');
  } finally { globalThis.fetch = original; }
});

test('browser: weak passwords are refused and the key is stable for the same email in any case', async () => {
  const m: any = await import('data:text/javascript;base64,' + readFileSync(new URL('../.wrangler/site-agents/password-strength.js', import.meta.url)).toString('base64'));
  for (const p of ['short', 'password123', 'Passw0rd!!99', '1234567890', 'aaaaaaaaaaaa', 'DwellHunt2026!', 'kamal12345'])
    assert.notEqual(m.passwordProblem(p, EMAIL), '', p);
  assert.equal(m.passwordProblem('river mango 42 lamp', EMAIL), '');
  const key = await m.passwordKey('river mango 42 lamp', EMAIL);
  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(await m.passwordKey('river mango 42 lamp', ' KAMAL@agency.example.test '), key);
  assert.notEqual(await m.passwordKey('river mango 42 lamp', 'other@example.test'), key);
});
