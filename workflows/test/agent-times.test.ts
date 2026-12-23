import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import worker, { agentSafeResponse } from '../cloudflare/worker';

const source = ['Code.gs', 'Agents.gs', 'Leads.gs', 'AgentLeads.gs', 'AgentViewings.gs', 'AgentTimes.gs']
  .map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const site = (f: string) => new URL('../.wrangler/site-agents/' + f, import.meta.url);
const load = () => import(site('agent-times.js').href) as Promise<any>;
const MINE = 'AG-2611-0001', OTHER = 'AG-2611-0002';
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

function setup(status = 'approved') {
  const sheets: Record<string, any[][]> = {};
  const c: any = { PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) },
    Utilities: { getUuid: () => randomUUID(), DigestAlgorithm: { SHA_256: 's' },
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
  c.log = () => {}; c.DH_VIEWING_CONTEXT_ = 'production'; c.safeCell = (v: any) => v;
  c.dhLeadSheet_ = () => c.sheet('DwellHunt_Leads', c.DH_LEAD_COLUMNS);
  c.dhOwnerSheet_ = () => null; c.dhOwnerCol_ = (n: string) => ['Agent ID', 'Reference', 'Title', 'City', 'Status'].indexOf(n);
  c.dhOwnerRows_ = () => [[MINE, 'OL-1', 'Flat', 'Nugegoda', 'published'], [MINE, 'OL-2', 'House', 'Nugegoda', 'published'], [MINE, 'OL-3', 'Land', 'Malabe', 'published'],
    [MINE, 'OL-4', 'Old', 'Kandy', 'expired'], [OTHER, 'OL-5', 'Theirs', 'Galle', 'published']];
  const agent = (id: string) => c.DH_AGENT_COLUMNS.map((k: string) => ({ 'Agent ID': id, Status: status, Name: id, Email: id + '@x.test' } as any)[k] ?? '');
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), agent(MINE), agent(OTHER)];
  const lead = (ref: string, type: string, daysAgo: number) => c.DH_LEAD_COLUMNS.map((k: string) =>
    ({ 'Property ID': ref, Date: new Date(Date.now() - daysAgo * 864e5).toISOString(), 'Customer Name': 'Secret Buyer', 'Customer Type': type } as any)[k] ?? '');
  sheets.DwellHunt_Leads = [c.DH_LEAD_COLUMNS.slice(), lead('OL-1', 'schedule_tour', 2), lead('OL-2', 'video_viewing', 5), lead('OL-3', 'buyer', 1), lead('OL-1', 'schedule_tour', 40), lead('OL-5', 'schedule_tour', 1)];
  const session = (id: string) => c.dhAgentStartSession_({ s: c.sheet('DwellHunt_Agents', c.DH_AGENT_COLUMNS), row: id === MINE ? 2 : 3 }, { id }, 'code', true).session;
  return { c, sheets, session };
}

test('an agent saves times and gets the same ones back through the Worker; another agent never sees them', async () => {
  const { usualTimes, week } = await load(), h = setup(), session = h.session(MINE), days = week().days;
  const first = h.c.dhAgentTimes_({ session, op: 'get' });
  assert.equal(first.times, null);
  assert.deepEqual(plain(first.areas), [{ area: 'Nugegoda', listings: 2, asked: 2 }, { area: 'Malabe', listings: 1, asked: 0 }],
    'own live listings only; viewing requests of the last 4 weeks only');
  const times = { ...usualTimes(), gap: 90, share: true, busy: [`${days[2]}-540`], plan: [{ d: days[3], s: 600, k: 'visit' }] };
  assert.equal(h.c.dhAgentTimes_({ session, op: 'save', times }).status, 'saved');
  h.c.dhAgentTimes_({ session, op: 'save', times });
  assert.equal(h.sheets.DwellHunt_Agent_Times.length, 2, 'one row per agent');
  const back = plain(agentSafeResponse({ ok: true, ...h.c.dhAgentTimes_({ session, op: 'get' }) }));
  assert.deepEqual(back.times, plain(times));
  assert.equal(h.c.dhAgentTimes_({ session: h.session(OTHER), op: 'get' }).times, null);
  assert.doesNotMatch(JSON.stringify(back), /Secret Buyer/);
});

test('wrong or old input is refused or dropped, and a waiting agent has no access', async () => {
  const { usualTimes, week } = await load(), h = setup(), session = h.session(MINE), day = week().days[1];
  const save = (change: object) => h.c.dhAgentTimes_({ session, op: 'save', times: { ...usualTimes(), ...change } }).times;
  assert.throws(() => save({ hours: [] }), /INVALID_REQUEST/);
  assert.throws(() => save({ kinds: { video: false, visit: false } }), /INVALID_REQUEST/);
  assert.throws(() => h.c.dhAgentTimes_({ session, op: 'save' }), /INVALID_REQUEST/);
  assert.throws(() => h.c.dhAgentTimes_({ session, op: 'other' }), /INVALID_REQUEST/);
  const t = plain(save({ busy: ['2020-01-01-540', `${day}-541`, `${day}-600`, `${day}-600`, '=1+1'], cap: 99, gap: 7, plan: [{ d: '2020-01-01', s: 540, k: 'visit', area: 'X' }], extra: 'x' }));
  assert.deepEqual(t.busy, [`${day}-600`]); assert.equal(t.cap, 5); assert.equal(t.gap, 60); assert.deepEqual(t.plan, []); assert.equal('extra' in t, false);
  const p = setup('pending');
  assert.throws(() => p.c.dhAgentTimes_({ session: p.session(MINE), op: 'get' }), /SIGNED_OUT/);
});

test('the fullest week an agent can save fits the gateway and one sheet cell', async () => {
  const { usualTimes } = await load(), h = setup(), busy: string[] = [];
  for (let d = 0; d <= 14; d++) for (let m = 420; m < 1260; m += 30) busy.push(`${h.c.dhAgentTimesDay_(d)}-${m}`);
  const times = h.c.dhAgentTimes_({ session: h.session(MINE), op: 'save', times: { ...usualTimes(), busy } }).times;
  assert.equal(times.busy.length, 420); assert.ok(JSON.stringify(times).length < 30000);
});

test('the agent sees the free parts of each day, in Sri Lanka time', async () => {
  const { freeDays, usualTimes } = await load(), now = Date.parse('2026-12-21T01:30:00Z'); // Monday 7:00 am in Sri Lanka
  const T = { ...usualTimes(), busy: ['2026-12-21-720', '2026-12-21-750'] }, days = freeDays(T, now);
  assert.deepEqual(days.slice(0, 2).map((x: any) => x.slice(1)), [['Mon 21 Dec', '10:00 am to 12:00 pm, 1:00 pm to 5:00 pm'], ['Tue 22 Dec', '9:00 am to 5:00 pm']], '3 hours\u2019 notice and the busy hour are left out');
  assert.ok(!days.some((x: any) => /Sun/.test(x[1])));
  assert.deepEqual(freeDays({ ...T, hours: T.hours.map((x: any) => ({ ...x, on: false })) }, now), []);
});

test('buyers see an agent\u2019s free start times on live listings only after the agent shares them, never why a time is busy', async () => {
  const { usualTimes, week } = await load(), h = setup(), session = h.session(MINE), days = week().days;
  const day = days.slice(2).find((d: string) => new Date(d + 'T00:00:00Z').getUTCDay() !== 0)!;
  const save = (x: any) => h.c.dhAgentTimes_({ session, op: 'save', times: { ...usualTimes(), ...x } }), get = (r: string) => plain(h.c.dhAgentSlotsPublic_(r));
  const at = (list: string[]) => list.filter(x => x.startsWith(day)).map(x => x.slice(11, 16)), none = { slots: [], visitSlots: [] };
  assert.deepEqual(get('OL-1'), none, 'nothing saved');
  save({}); assert.deepEqual(get('OL-1'), none, 'saved before sharing existed, or switched off: stays private');
  save({ share: true, busy: [`${day}-600`, `${day}-690`] }); // busy 10:00 and 11:30 am
  // 9:00 am to 5:00 pm in Sri Lanka is 03:30 to 11:30 UTC.
  assert.deepEqual(at(get('OL-1').slots), ['03:30', '05:30', '06:30', '07:30', '08:30', '09:30', '10:30']);
  assert.deepEqual(at(get('OL-1').visitSlots), ['03:30', '06:30', '07:30', '08:30', '09:30', '10:30'], 'a visit needs the whole hour');
  assert.deepEqual(get('OL-3'), get('OL-1'), 'the same times on every live listing of the agent');
  assert.deepEqual(get('OL-4'), none, 'not on an expired listing'); assert.deepEqual(get('OL-5'), none, 'not on another agent\u2019s listing');
  assert.equal(h.c.dhAgentSlotsPublic_('OL-9'), null, 'owners keep their own flow');
  for (const x of get('OL-1').slots) { assert.match(x, /^\d{4}-\d{2}-\d{2}T\d{2}:(00|30):00Z$/); assert.ok(Date.parse(x) >= Date.now() + 3 * 36e5 - 1000); }
  save({ share: true, kinds: { video: false, visit: true } }); assert.deepEqual(get('OL-1').slots, []); assert.ok(get('OL-1').visitSlots.length);
  save({ share: true, hours: usualTimes().hours.map((x: any) => ({ ...x, from: 1020, to: 1200 })) });
  assert.deepEqual(at(get('OL-1').visitSlots), ['11:30'], 'visits end by 6:00 pm'); assert.deepEqual(at(get('OL-1').slots), ['11:30', '12:30', '13:30']);
  h.sheets.DwellHunt_Agents[1][h.c.DH_AGENT_COLUMNS.indexOf('Status')] = 'suspended'; assert.deepEqual(get('OL-1'), none);
});

test('a chosen time reaches the agent as a Sri Lanka day and time; a question or another day sends none', async () => {
  const { agentEnquiryPayload, questionOnly } = await import(site('owner-listings-feed.js').href) as any, h = setup();
  const l = { listedBy: 'agent', title: 'T', reference: 'OL-1', location: {} }, f = { name: 'A', email: 'a@x.test', phone: '', phoneCode: '+94', message: 'Hi', view: true, viewing: 'in-person', date: '', slot: '2026-12-21T19:30:00Z' };
  const p = agentEnquiryPayload(l, f);
  assert.deepEqual([p.enquiry_type, p.preferred_date, p.preferred_time], ['schedule_tour', '2026-12-22', '01:00'], 'the Sri Lanka day, not the UTC day');
  assert.equal(agentEnquiryPayload(l, { ...f, slot: '', date: '2026-12-25' }).preferred_time, undefined);
  assert.deepEqual([questionOnly(f)].map(x => { const q = agentEnquiryPayload(l, x); return [q.enquiry_type, q.preferred_date, q.preferred_time]; })[0], ['general', '', undefined]);
  assert.equal(agentEnquiryPayload({ ...l, listedBy: 'owner' }, f).preferred_time, undefined);
  const time = (t: any, d = '2026-12-22') => h.c.dhLeadTime_({ preferred_time: t, preferred_date: d });
  assert.deepEqual([time('09:00'), time('12:30'), time('14:00'), time('00:30'), time('14:15'), time('24:00'), time('=1'), time('09:00', '')], ['9:00 am', '12:30 pm', '2:00 pm', '12:30 am', '', '', '', '']);
  const safe = agentSafeResponse({ ok: true, leads: [{ id: 'L1', preferredTime: '2:00 pm' }] }) as any; assert.equal(safe.leads[0].preferredTime, '2:00 pm');
});

test('the dashboard shows the times to approved agents only and loads them when the Times tab opens', () => {
  const portal = readFileSync(site('agent-portal.js'), 'utf8'), js = readFileSync(site('agent-times.js'), 'utf8');
  assert.match(portal, /!pending && tab === 'times' && h\(AgentTimes, \{ session \}\)/);
  assert.match(js, /React\.useEffect\(\(\) => \{ load\(\); \}, \[\]\);/);
  assert.doesNotMatch(js, /dh-at-head/, 'the times open straight away, with no Open or Close bar');
  assert.match(js, /Buyers then see your free times on your listings/);
});

test('agents answer one question at a time in three steps, and nothing is suggested for them', async () => {
  const { STEPS, daywise, usualTimes } = await load(), js = readFileSync(site('agent-times.js'), 'utf8');
  assert.deepEqual([...STEPS], ['days', 'kinds', 'busy']); assert.equal(daywise, undefined);
  assert.match(js, /useState\(first \? 'start' : 'home'\)/);
  assert.match(js, /usualTimes\(\)\), plan: null \}/, 'times suggested by the first version are dropped');
  assert.equal(new Set(usualTimes().hours.filter((x: any) => x.on).map((x: any) => x.from + '-' + x.to)).size, 1, 'one pair of hours to start with');
});

test('the Worker lets a signed-in agent load and save times without a human check, and refuses everyone else', async t => {
  const { usualTimes } = await load(), h = setup(), session = h.session(MINE), sent: any[] = [];
  const env = { WEBSITE_ORIGIN: 'https://site.example.test', VIEWING_BACKEND: 'apps-script', AUTOMATION_ENVIRONMENT: 'production',
    APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/dummy/exec', APPS_SCRIPT_AUTH_BODY_JSON: '{"gatewaySecret":"dummy"}' } as any;
  t.mock.method(globalThis, 'fetch', async (_: any, init: any) => {
    const p = JSON.parse(init.body); sent.push(p.action);
    return Response.json({ ok: true, ...h.c.dhAgentTimes_(p.payload) });
  });
  const post = (body: unknown) => worker.fetch(new Request('https://api.example.test/api/dwellhunt/agents/times',
    { method: 'POST', headers: { Origin: env.WEBSITE_ORIGIN, 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }), env);
  for (const bad of [{ op: 'get' }, { op: 'get', session: 'x' }]) assert.equal((await post(bad)).status, 401);
  assert.deepEqual(sent, [], 'nothing reaches Apps Script without a session');
  const times = { ...usualTimes(), gap: 90 }, saved = await post({ session, op: 'save', times });
  assert.equal(saved.status, 200); assert.equal((await saved.json() as any).status, 'saved');
  const got = await (await post({ session, op: 'get' })).json() as any;
  assert.deepEqual(got.times, plain(times)); assert.equal(got.areas.length, 2);
  assert.deepEqual(sent, ['agent_times', 'agent_times']);
});
