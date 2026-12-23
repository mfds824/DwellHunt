import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { agentSafeResponse } from '../cloudflare/worker';

const EMAIL = 'kamal@gmail.com', ID = 'AG-2611-0001', KEY = 'k'.repeat(12);
const source = ['Code.gs', 'Agents.gs', 'AgentProfiles.gs', 'AgentTelegram.gs', 'AgentViewings.gs']
  .map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');

function setup(status = 'pending') {
  const mail: any[] = [], sheets: Record<string, any[][]> = {};
  const c: any = { PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => k === 'WEBSITE_URL' || k === 'LIVE_WEBSITE_URL' ? 'https://site.example.test/' : null }) },
    MailApp: { sendEmail: (m: any) => { mail.push(m); } },
    Utilities: { getUuid: () => randomUUID(), formatDate: () => '2611', DigestAlgorithm: { SHA_256: 's' },
      computeDigest: (_: string, s: string) => [...createHash('sha256').update(s).digest()].map(b => (b > 127 ? b - 256 : b)) } };
  runInNewContext(source, c);
  c.sheet = (name: string, cols: string[]) => {
    const rows = sheets[name] ||= [cols.slice()];
    return { getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push(r.slice()); },
      getRange: (row: number, col: number, nr = 1, nc = 1) => ({
        getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(col - 1, col - 1 + nc).map(v => String(v ?? ''))),
        setValue: (v: any) => { rows[row - 1][col - 1] = v; },
        setValues: (vs: any[][]) => { vs.forEach((r, i) => r.forEach((v, j) => { rows[row - 1 + i][col - 1 + j] = v; })); } }) };
  };
  c.log = () => {}; c.DH_VIEWING_CONTEXT_ = 'production';
  c.dhOwnerSheet_ = () => null; c.dhOwnerRows_ = () => []; c.dhOwnerCol_ = () => 0;
  c.dhOwnerSafeUrl_ = () => true; c.dhPublicText_ = (v: any, n: number) => String(v || '').slice(0, n);
  c.dhAddNewColumns_ = () => {}; c.dhOwnerListingsPublic_ = () => ({ listings: [] }); c.safeCell = (v: any) => v; c.dhLeadChat_ = () => '1'; c.tg = () => ({}); c.ack = () => {};
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), c.DH_AGENT_COLUMNS.map((k: string) =>
    ({ 'Agent ID': ID, Status: status, Name: 'Kamal', Agency: 'Lanka', Email: EMAIL, 'Review Key': KEY } as any)[k] ?? '')];
  const signIn = () => c.dhAgentGoogle_({ email: EMAIL });
  const admin = (op: string) => c.dhAgentAction_({ data: `A|${ID}|${KEY}|${op}`, message: { chat: { id: '1' }, message_id: 1 }, from: { id: '1' } });
  return { c, mail, sheets, signIn, admin };
}

test('a pending agent signs in by email code, Google or password and is told the account is waiting', () => {
  const h = setup();
  assert.equal(h.signIn().agent.status, 'pending');
  h.c.dhAgentCode_({ email: EMAIL });
  const s = h.c.dhAgentVerify_({ email: EMAIL, code: /is:\s+(\d{6})/.exec(h.mail.at(-1).body)![1] });
  assert.equal(s.agent.status, 'pending');
  h.c.dhAgentPasswordSet_({ session: s.session, email: EMAIL, verifier: 'a'.repeat(64) });
  assert.equal(h.c.dhAgentLogin_({ email: EMAIL, verifier: 'a'.repeat(64) }).status, 'signed_in');
});

test('a pending agent can see the dashboard, save a hidden profile and sign out; everything else is closed', () => {
  const h = setup(), { session } = h.signIn();
  assert.equal(h.c.dhAgentMe_({ session }).agent.status, 'pending');
  assert.equal(h.c.dhAgentProfileSave_({ session, bio: 'Hello' }).status, 'saved');
  assert.equal(h.c.dhAgentsPublic_().agents.length, 0, 'not in the public directory');
  assert.throws(() => h.c.dhAgentPublic_({ id: ID }), /NOT_FOUND/);
  for (const action of ['dhAgentListing_', 'dhAgentListingCheck_', 'dhAgentPost_', 'dhAgentPostDelete_', 'dhAgentTelegramLink_'])
    assert.throws(() => h.c[action]({ session, caption: 'x', reference: 'OL-2611-0001', postId: 'x' }), /SIGNED_OUT/, action);
  assert.equal(h.c.dhAgentSignOut_({ session }).status, 'signed_out');
  assert.throws(() => h.c.dhAgentMe_({ session }), /SIGNED_OUT/);
});

test('approval unlocks the same sign-in; rejection ends it and blocks new ones', () => {
  const h = setup(), { session } = h.signIn();
  h.admin('a');
  assert.equal(h.c.dhAgentSession_(session).agent.status, 'approved');

  const r = setup(), other = r.signIn().session;
  r.admin('r');
  assert.throws(() => r.c.dhAgentMe_({ session: other }), /SIGNED_OUT/);
  assert.throws(() => r.signIn(), /GOOGLE_NOT_APPROVED/);
  for (const status of ['rejected', 'suspended']) assert.throws(() => setup(status).signIn(), /GOOGLE_NOT_APPROVED/);
});

test('the application email offers early sign-in, and only known statuses reach the browser', () => {
  const h = setup();
  h.c.dhAgentSignup_({ name: 'Nimal', agency: 'Ceylon Homes', email: 'nimal@example.test', phone: '+94771234567', consent: true });
  assert.match(h.mail.at(-1).body, /#agents=signin/);
  const safe = (status: string) => (agentSafeResponse({ ok: true, httpStatus: 200, agent: { id: 'x', status } }) as any).agent.status;
  assert.equal(safe('pending'), 'pending');
  assert.equal(safe('suspended'), undefined);
});
