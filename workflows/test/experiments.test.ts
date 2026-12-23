import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import worker from '../cloudflare/worker';

const source = ['Code.gs', 'Leads.gs', 'Agents.gs', 'AgentLeads.gs', 'AgentViewings.gs', 'ViewingRequests.gs', 'Experiments.gs'].map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const site = (f: string) => new URL('../.wrangler/site-agents/' + f, import.meta.url);
const browser = () => import(site('experiments.js').href) as Promise<any>;
const DAY = 864e5, ON = 'view-question 2020-01-01 2099-01-01';
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

function setup(settings: Record<string, string> = {}) {
  const sheets: Record<string, any[][]> = {}, mail: any[] = [], telegram: any[] = [];
  let n = 0;
  const c: any = { PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => settings[k] ?? null, setProperty: () => {} }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) }, MailApp: { sendEmail: (m: any) => mail.push(m) },
    Utilities: { getUuid: () => `0000-0000-0000-${String(++n).padStart(8, '0')}`, formatDate: (d: Date, _z: string, f: string) => {
      const t = new Date(d.getTime() + 330 * 6e4); return f === 'yyyy-MM-dd' ? t.toISOString().slice(0, 10) : f === 'H' ? String(t.getUTCHours()) : f === 'u' ? String(t.getUTCDay() || 7) : 'date'; } } };
  runInNewContext(source, c);
  c.sheet = (name: string, cols: string[]) => {
    const rows = sheets[name] ||= [cols.slice()];
    return { getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push(r.slice()); },
      getRange: (row: number, col: number, nr = 1, nc = 1) => ({
        getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(col - 1, col - 1 + nc).map(v => String(v ?? ''))),
        setValue: (v: any) => { rows[row - 1][col - 1] = v; } }) };
  };
  Object.assign(settings, { LIVE_TELEGRAM_ID: '1', LIVE_SPREADSHEET_ID: 's', ...settings });
  c.log = () => {}; c.all = () => []; c.DH_VIEWING_CONTEXT_ = 'production'; c.tg = (_: string, d: any) => { telegram.push(d); return {}; };
  const col = (name: string) => c.DH_LEAD_COLUMNS.indexOf(name);
  const lead = (i: number) => Object.fromEntries(c.DH_LEAD_COLUMNS.map((k: string, j: number) => [k, sheets.DwellHunt_Leads[i + 1][j]]));
  const put = (i: number, name: string, v: string) => { sheets.DwellHunt_Leads[i + 1][col(name)] = v; };
  return { c, sheets, settings, mail, telegram, col, lead, put };
}
const enquiry = (i: number, more = {}) => ({ customer_name: 'Pretend ' + i, email: `p${i}@example.test`, property: 'Flat', property_id: 'OL-2612-0001', message: 'Is it free?', consent: true, ...more });
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
function memory(first: Record<string, string> = {}) {
  const m = new Map(Object.entries(first));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, String(v)); }, removeItem: (k: string) => { m.delete(k); }, map: m };
}

/* ---- Records ---- */
test('a video viewing of the same owner listing reaches the enquiry\'s result', () => {
  const h = setup();
  ['ann', 'ben', 'cat', 'dan'].forEach((who, i) => h.c.dhLead_(enquiry(i, { email: who + '@example.test', property_id: 'OL-2611-0005' })));
  const book = (email: string, ref: string, status: string) => h.sheets.DwellHunt_Viewing_Requests.push(h.c.DH_VR_COLUMNS.map((k: string) =>
    ({ Reference: ref, Email: email, Status: status, 'Created At': new Date().toISOString() } as any)[k] ?? ''));
  h.c.dhVrSheet_ = () => h.c.sheet('DwellHunt_Viewing_Requests', h.c.DH_VR_COLUMNS); h.c.dhVrSheet_();
  book('ann@example.test', 'OL-2611-0005', 'completed'); book('ben@example.test', 'OL-2611-0005', 'approved');
  book('cat@example.test', 'OL-2611-0005', 'requested'); book('dan@example.test', 'OL-2611-0007', 'completed');
  h.c.dhLeadOutcomes_();
  assert.deepEqual([0, 1, 2, 3].map(i => h.lead(i).Outcome), ['viewing done', 'viewing booked', '', ''], 'a request only, or another home, is not a result');
  assert.ok(h.lead(0)['Success At']); assert.equal(h.lead(1)['Success At'], '');
});
test('an answered enquiry closes after 28 days, and a later viewing still replaces that', () => {
  const h = setup();
  [0, 1, 2].forEach(i => h.c.dhLead_(enquiry(i)));
  h.put(0, 'Lead Status', 'contacted'); h.put(0, 'Date', ago(29)); h.put(1, 'Lead Status', 'contacted'); h.put(1, 'Date', ago(27)); h.put(2, 'Lead Status', 'no answer'); h.put(2, 'Date', ago(40));
  h.c.dhLeadOutcomes_();
  assert.deepEqual([0, 1, 2].map(i => h.lead(i).Outcome), ['no result', '', 'no result']);
  const s = h.c.dhLeadSheet_();
  h.c.dhLeadRecordStatus_(s, 0, h.c.dhLeadRows_(s)[0], 'v');
  assert.equal(h.lead(0).Outcome, 'viewing done');
  assert.equal(h.c.dhLeadSuccess_(h.c.dhLeadRows_(s)[0]), false, 'day 29 is outside the 28 days');
});
test('a deal long after the viewing does not turn an early success into a late one', () => {
  const h = setup(); h.c.dhLead_(enquiry(1)); h.put(0, 'Date', ago(60)); h.put(0, 'Lead Status', 'viewing done'); h.put(0, 'Success At', ago(50));
  const s = h.c.dhLeadSheet_(); h.c.dhLeadRecordStatus_(s, 0, h.c.dhLeadRows_(s)[0], 'd');
  assert.equal(h.lead(0).Outcome, 'deal'); assert.equal(h.c.dhLeadSuccess_(h.c.dhLeadRows_(s)[0]), true);
});
test('our own enquiries are marked by email, phone or test browser, scored as before, and left out of the report', () => {
  const h = setup({ TEST_CONTACTS: 'Me@Example.test, 077 123 4567' }), before = setup();
  const sent = [enquiry(1, { email: 'me@example.test' }), enquiry(2, { phone: '+94 77 123 4567' }), enquiry(3, { test: true }), enquiry(4)];
  sent.forEach(e => { h.c.dhLead_(e); before.c.dhLead_(e); });
  assert.deepEqual([0, 1, 2, 3].map(i => h.lead(i).Test), ['yes', 'yes', 'yes', '']);
  for (const k of ['Ai lead score', 'Ai lead priority', 'Ai lead reason']) assert.deepEqual([0, 1, 2, 3].map(i => h.lead(i)[k]), [0, 1, 2, 3].map(i => before.lead(i)[k]));
  assert.equal(h.mail.length, before.mail.length, 'a test still sends its alerts and emails');
  const text = h.c.dhLeadReportText_(h.c.dhLeadRows_(h.c.dhLeadSheet_()));
  assert.match(text, /This week: 1 leads/); assert.match(text, /3 test enquiries left out/);
  h.settings.REAL_LEADS_FROM = '2099-01-01';
  assert.match(h.c.dhLeadReportText_(h.c.dhLeadRows_(h.c.dhLeadSheet_())), /This week: 0 leads/, 'everything before the start date counts as a test');
});

test('one-click setup: the contacts of old enquiries become test contacts, real ones never do', () => {
  const h = setup({ TEST_CONTACTS: 'me@example.test' }), logs: string[] = [];
  h.c.console = { log: (x: string) => logs.push(x) };
  h.c.PropertiesService = { getScriptProperties: () => ({ getProperty: (k: string) => h.settings[k] ?? null, setProperty: (k: string, v: string) => { h.settings[k] = v; } }) };
  h.c.dhLead_(enquiry(1, { phone: '077 123 4567' })); h.c.dhLead_(enquiry(1, { phone: '+94771234567', message: 'Another question' })); h.c.dhLead_(enquiry(2));
  [0, 1].forEach(i => h.put(i, 'Date', '2026-12-19T10:00:00.000Z')); h.put(2, 'Date', '2026-12-21T04:00:00.000Z');
  h.c.DH_VIEWING_CONTEXT_ = '';
  h.c.setupTestEnquiries();
  assert.equal(h.settings.REAL_LEADS_FROM, '2026-12-21'); assert.equal(h.settings.TEST_CONTACTS, 'me@example.test, p1@example.test, 94771234567');
  assert.match(logs[0], /2 old enquiries are left out.*3 test contacts saved/); assert.doesNotMatch(logs[0], /@|9477/);
  assert.equal(h.c.DH_VIEWING_CONTEXT_, '');
  h.c.setupTestEnquiries(); assert.equal(h.settings.TEST_CONTACTS, 'me@example.test, p1@example.test, 94771234567', 'running it twice changes nothing');
  h.c.DH_VIEWING_CONTEXT_ = 'production';
  h.c.dhLead_(enquiry(9, { phone: '0771234567' })); h.c.dhLead_(enquiry(10));
  assert.deepEqual([h.lead(3).Test, h.lead(4).Test], ['yes', '']);
});

test('one-click setup: a changed heading is named, never its content, and nothing is written', () => {
  const h = setup(), logs: string[] = [], set: string[] = [];
  h.c.console = { log: (x: string) => logs.push(x) };
  h.c.dhLead_(enquiry(1));
  h.c.PropertiesService = { getScriptProperties: () => ({ getProperty: (k: string) => h.settings[k] ?? null, setProperty: (k: string) => { set.push(k); } }) };
  const head = h.sheets.DwellHunt_Leads[0];
  h.c.SpreadsheetApp = { openById: () => ({ getSheetByName: () => ({ ...h.c.sheet('DwellHunt_Leads', []), getLastColumn: () => head.length }) }) };
  assert.equal(h.c.dhLeadWrongHeadings_().length, 0);
  head[0] = 'private@example.test'; head[h.col('Timeline')] = ''; const before = JSON.stringify(h.sheets);
  h.c.setupTestEnquiries();
  assert.match(logs[0], /^Stopped.*cell A1 should say Date; cell AE1 should say Timeline\.$/); assert.doesNotMatch(logs[0], /private/);
  assert.equal(JSON.stringify(h.sheets), before); assert.ok(!set.includes('TEST_CONTACTS'));
});

test('the leads page check names the sheet and heading at fault, and shows no content', () => {
  const h = setup(), logs: string[] = [];
  h.c.console = { log: (x: string) => logs.push(x) };
  h.c.dhLead_(enquiry(1)); h.c.dhAgentNoteSheet_();
  h.c.SpreadsheetApp = { openById: () => ({ getSheetByName: (name: string) => ({ ...h.c.sheet(name, []), getLastColumn: () => h.sheets[name][0].length }) }) };
  h.c.checkLeadsPage();
  assert.equal(logs[0], 'DwellHunt_Leads: OK, 1 rows\nDwellHunt_Agent_Lead_Notes: OK, 0 rows');
  h.sheets.DwellHunt_Agent_Lead_Notes[0][2] = 'a private note';
  h.c.checkLeadsPage();
  assert.match(logs[1], /Leads: OK, 1 rows\nDwellHunt_Agent_Lead_Notes: FIX ROW 1: cell C1 should say Note$/); assert.doesNotMatch(logs[1], /private/);
  h.c.dhAgentNoteSheet_ = () => { throw new Error('SCHEMA_x'); }; h.sheets.DwellHunt_Agent_Lead_Notes[0][2] = 'Note';
  h.c.checkLeadsPage(); assert.match(logs[2], /Notes: ERROR SCHEMA_x$/);
});

test('the heading fix restores A1 only, and refuses when anything else looks moved', () => {
  const h = setup(), logs: string[] = [];
  h.c.console = { log: (x: string) => logs.push(x) };
  h.c.dhLead_(enquiry(1)); h.c.dhAgentNoteSheet_();
  h.c.SpreadsheetApp = { flush: () => {}, openById: () => ({ getSheetByName: (name: string) => ({ ...h.c.sheet(name, []), getLastColumn: () => h.sheets[name][0].length }) }) };
  const rows = h.sheets.DwellHunt_Leads, good = JSON.stringify(rows);
  rows[0][0] = 'x'; h.c.fixLeadsDateHeading();
  assert.equal(JSON.stringify(rows), good); assert.match(logs[0], /^DwellHunt_Leads: OK, 1 rows/);
  rows[0][0] = 'x'; rows[0][1] = 'y'; let was = JSON.stringify(rows);
  h.c.fixLeadsDateHeading(); assert.match(logs[1], /^NOT FIXED/); assert.equal(JSON.stringify(rows), was);
  rows[0][1] = 'Lead ID'; rows[1][0] = 'LD-1'; was = JSON.stringify(rows);
  h.c.fixLeadsDateHeading(); assert.match(logs[2], /^NOT FIXED.*A2 does not hold a date/); assert.equal(JSON.stringify(rows), was);
});

/* ---- Who sees what ---- */
test('10,000 pretend visitors split 50/50, always see the same version, and tests do not follow each other', async () => {
  const { variantOf, createExperiments } = await browser();
  const t = { key: 'view-question', split: 50 }, other = { key: 'phone-wording', split: 50 };
  let b = 0, both = 0, changed = 0;
  for (let i = 0; i < 10000; i++) {
    const storage = memory(), visit = () => { const e = createExperiments({ storage: () => storage, send: () => {} }); e.set(t); return e.get('view-question').variant; };
    const first = visit(); if (visit() !== first || visit() !== first) changed++;
    const id = storage.getItem('dwellhunt_visitor');
    assert.equal(variantOf(id, t), first);
    if (first === 'B') { b++; if (variantOf(id, other) === 'B') both++; }
  }
  console.log(`   split: A ${10000 - b}, B ${b}; changed version: ${changed}; of B visitors, ${(both / b * 100).toFixed(1)}% are B in another test`);
  assert.equal(changed, 0); assert.ok(Math.abs(b - 5000) < 200); assert.ok(Math.abs(both / b - 0.5) < 0.035);
  const ids = Array.from({ length: 10000 }, (_, i) => i.toString(16).padStart(32, '0'));
  assert.ok(Math.abs(ids.filter(id => variantOf(id, { key: 'x', split: 20 }) === 'B').length - 2000) < 160, 'another split works too');
});
test('one visit is counted per visitor; our own browser and a browser without storage are not', async () => {
  const { createExperiments } = await browser(), t = { key: 'view-question', split: 50 }, sent: any[] = [];
  const make = (storage: any) => { const e = createExperiments({ storage: () => storage, send: (x: any) => sent.push(x) }); e.set(t); return e; };
  const s = memory(); make(s).seen(make(s).get('view-question')); make(s).seen(make(s).get('view-question'));
  assert.equal(sent.length, 1); assert.deepEqual(Object.keys(sent[0]).sort(), ['key', 'variant'], 'the visitor ID is never sent');
  const ours = make(memory()); ours.markTest('?dhtest=1'); assert.equal(ours.isTest(), true); ours.seen(ours.get('view-question')); assert.equal(sent.length, 1);
  ours.markTest('?dhtest=0'); assert.equal(ours.isTest(), false);
  const blocked = createExperiments({ storage: () => { throw new Error('blocked'); }, send: (x: any) => sent.push(x) }); blocked.set(t);
  assert.equal(blocked.get('view-question'), null); blocked.seen(null); assert.equal(sent.length, 1);
});
test('off switch: no test, paused, not started, ended or a typing mistake all give version A and record nothing', async () => {
  const { createExperiments } = await browser(), h = setup({ EXPERIMENT_ON: ON });
  const visitor = memory(), see = () => { const e = createExperiments({ storage: () => visitor, send: () => {} }); e.set(plain(h.c.dhExperimentNow_())); return e.get('view-question'); };
  assert.ok(see()); assert.deepEqual(plain(h.c.dhExperimentNow_()), { key: 'view-question', split: 50 });
  for (const off of ['', ON + ' paused', 'view-question 2098-01-01 2099-01-01', 'view-question 2019-01-01 2019-02-01', 'view-questoin 2020-01-01 2099-01-01', 'on']) {
    h.settings.EXPERIMENT_ON = off;
    assert.equal(see(), null, off); assert.equal(h.c.dhExperimentTag_({ key: 'view-question', variant: 'B' }), '', off);
    assert.equal(h.c.dhExperimentView_({ key: 'view-question', variant: 'B' }).status, 'ignored', off);
  }
  const fresh = memory(), e = createExperiments({ storage: () => fresh, send: () => {} }); e.set(null); e.get('view-question');
  assert.equal(fresh.map.size, 0, 'no visitor ID is made while nothing runs');
});
test('the version is saved with the enquiry without changing its score; made-up versions are not', () => {
  const on = setup({ EXPERIMENT_ON: ON }), off = setup(), says = (variant: any, key = 'view-question') => ({ experiment: { key, variant } });
  const sent = [enquiry(1, says('A')), enquiry(2, says('B')), enquiry(3, says('C')), enquiry(4, says('B', 'other')), enquiry(5), enquiry(6, { experiment: '=1+1' })];
  sent.forEach(e => { on.c.dhLead_(e); off.c.dhLead_(e); });
  assert.deepEqual(sent.map((_, i) => on.lead(i).Experiment), ['view-question:A', 'view-question:B', '', '', '', '']);
  assert.deepEqual(sent.map((_, i) => on.lead(i)['Ai lead score']), sent.map((_, i) => off.lead(i)['Ai lead score']));
  assert.ok(sent.every((_, i) => off.lead(i).Experiment === ''));
});
test('the Worker passes on only the test\'s name and version, and only from our website', async () => {
  const calls: any[] = [], real = globalThis.fetch;
  globalThis.fetch = (async (_: any, init: any) => { calls.push(JSON.parse(init.body)); return Response.json({ ok: true, httpStatus: 200, status: 'counted', listings: [], experiment: { key: 'view-question', split: 50, secret: 'x' } }); }) as any;
  try {
    const env: any = { WEBSITE_ORIGIN: 'https://mfds824.github.io', AUTOMATION_ENABLED: 'true', AUTOMATION_ENVIRONMENT: 'production', VIEWING_BACKEND: 'apps-script',
      APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/x/exec', APPS_SCRIPT_AUTH_BODY_JSON: '{"gatewaySecret":"pretend"}' };
    const post = (body: unknown, origin: string | null = env.WEBSITE_ORIGIN) => worker.fetch(new Request('https://api.test/api/dwellhunt/experiment-view',
      { method: 'POST', headers: { 'Content-Type': 'text/plain', ...(origin ? { Origin: origin } : {}) }, body: JSON.stringify(body) }), env);
    assert.equal((await post({ key: 'view-question', variant: 'B', visitor: 'abc' })).status, 200);
    assert.deepEqual(calls[0].payload, { key: 'view-question', variant: 'B' }); assert.equal(calls[0].action, 'experiment_view');
    assert.equal((await post({ key: 'view-question', variant: 'Z' })).status, 422);
    assert.equal((await post({ key: 'view-question', variant: 'B' }, null)).status, 403);
    assert.equal((await post({ key: 'view-question', variant: 'B' }, 'https://other.test')).status, 403);
    assert.equal(calls.length, 1);
    const feed = await (await worker.fetch(new Request('https://api.test/api/dwellhunt/owner-listings/public', { headers: { Origin: env.WEBSITE_ORIGIN } }), env)).json() as any;
    assert.deepEqual(feed.experiment, { key: 'view-question', split: 50 });
  } finally { globalThis.fetch = real; }
});

/* ---- Is the report right? Pretend results where the answer is known ---- */
let seed = 20261220;
const random = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const h0 = setup(), width = h0.c.DH_LEAD_COLUMNS.length;
type Plan = { visitors: number; enquire?: [number, number]; view: [number, number]; days?: number; start?: number; lose?: number };
/** Pretend visitors over some weeks. Returns the sheet rows and daily counts the report would read. */
function pretend({ visitors, enquire = [0.1, 0.1], view, days = 60, start = 100, lose = 0 }: Plan) {
  const rows: string[][] = [], counts: Record<string, number> = {}, from = Date.now() - start * DAY;
  for (let i = 0; i < visitors; i++) {
    const v = random() < 0.5 ? 0 : 1, at = from + (i / visitors) * days * DAY, day = new Date(at + 330 * 6e4).toISOString().slice(0, 10);
    if (!(v && random() < lose)) counts[day + (v ? 'B' : 'A')] = (counts[day + (v ? 'B' : 'A')] || 0) + 1;
    if (random() >= enquire[v]) continue;
    const r = new Array(width).fill(''), set = (k: string, x: string) => { r[h0.col(k)] = x; };
    set('Date', new Date(at).toISOString()); set('Email', `v${i}@example.test`); set('Lead Status', 'contacted'); set('Experiment', 'view-question:' + 'AB'[v]);
    if (random() < view[v]) set('Success At', new Date(at + random() * 27 * DAY).toISOString());
    rows.push(r);
  }
  return { rows, views: Object.entries(counts).map(([k, n]) => ({ day: k.slice(0, 10), key: 'view-question', variant: k.slice(10), visitors: n })) };
}
const judge = (p: { rows: string[][]; views: any[] }, at = Date.now()) => h0.c.dhExperimentResult_('view-question', p.rows, p.views, at);
const tally = (runs: number, plan: Plan) => { const out: Record<string, number> = {}; for (let i = 0; i < runs; i++) { const v = judge(pretend(plan)).verdict; out[v] = (out[v] || 0) + 1; } return out; };

test('the sums match known values', () => {
  const { dhExpCompare_, dhExpSize_, dhExpP_ } = h0.c;
  assert.equal(dhExpSize_(0.2, 0.3), 294); assert.equal(dhExpSize_(0.2, 0.4), 82);
  assert.ok(Math.abs(dhExpP_(1.959964) - 0.05) < 1e-6); assert.ok(Math.abs(dhExpP_(2.575829) - 0.01) < 1e-6);
  const r = dhExpCompare_(20, 100, 35, 100);
  assert.ok(Math.abs(r.z - 2.3755) < 0.001 && Math.abs(r.p - 0.01753) < 1e-4 && Math.abs(r.low - 0.0280) < 0.001 && Math.abs(r.high - 0.2720) < 0.001);
  assert.equal(dhExpCompare_(0, 0, 1, 5), null); assert.equal(dhExpCompare_(0, 5, 0, 5).p, dhExpP_(0));
});
// SPLIT_RUNS=1000 repeats the full check; every normal test run uses fewer to stay quick.
const RUNS = Number(process.env.SPLIT_RUNS) || 200;
test('A and B the same: about 95 in 100 reports see no difference', () => {
  const t = tally(RUNS, { visitors: 7000, view: [0.2, 0.2] });
  console.log('   A = B, ' + RUNS + ' pretend tests:', JSON.stringify(t));
  const wrong = RUNS - (t.same || 0); assert.ok(wrong <= RUNS * 0.05 + 4 * Math.sqrt(RUNS * 0.0475), 'found a difference ' + wrong + ' times');
});
test('B really better (20% to 30%): the report usually finds it; B really worse is never shipped', () => {
  const better = tally(RUNS, { visitors: 7000, view: [0.2, 0.3] }), worse = tally(RUNS, { visitors: 7000, view: [0.3, 0.2] });
  console.log('   B better, ' + RUNS + ' pretend tests:', JSON.stringify(better), '\n   B worse,  ' + RUNS + ' pretend tests:', JSON.stringify(worse));
  assert.ok((better.ship || 0) / RUNS > 0.66); assert.equal(better.keep || 0, 0); assert.equal(worse.ship || 0, 0); assert.ok((worse.keep || 0) / RUNS > 0.66);
});
test('too few enquiries, or ones too new to judge, never name a winner however often someone looks', () => {
  const few = tally(300, { visitors: 1500, view: [0.1, 0.6] });
  console.log('   too few enquiries, 300 pretend tests:', JSON.stringify(few));
  // The uneven-split warning has a 1 in 1,000 chance of a false alarm; it names no winner.
  assert.equal((few.early || 0) + (few.uneven || 0), 300); assert.ok((few.uneven || 0) <= 3);
  assert.equal(judge(pretend({ visitors: 9000, view: [0.1, 0.6], days: 20, start: 21 })).verdict, 'early', 'enough enquiries, but not 28 days old');
  const p = pretend({ visitors: 9000, view: [0.2, 0.3], days: 60, start: 200 }), seen = new Set<string>(), sums = new Set<string>(), from = Date.now() - 200 * DAY;
  for (let d = 1; d <= 200; d++) { const at = from + d * DAY, r = judge({ rows: p.rows.filter(x => Date.parse(x[0]) <= at), views: p.views }, at); if (r.verdict !== 'early') { seen.add(r.verdict); sums.add(r.main.p); } }
  assert.equal(seen.size, 1, 'looking every day gives one answer'); assert.equal(sums.size, 1);
});
test('warnings: an uneven split, fewer people enquiring, and our own or repeated enquiries', () => {
  assert.equal(judge(pretend({ visitors: 7000, view: [0.2, 0.3], lose: 0.3 })).verdict, 'uneven');
  const harm = tally(50, { visitors: 16000, enquire: [0.16, 0.05], view: [0.2, 0.5] });
  assert.ok((harm.harm || 0) >= 45, JSON.stringify(harm));
  const p = pretend({ visitors: 3000, view: [0.2, 0.2] }), base = judge(p), twice = judge({ rows: [...p.rows, ...p.rows.map(r => r.slice())], views: p.views });
  assert.equal(twice.A.enquiries + twice.B.enquiries, base.A.enquiries + base.B.enquiries, 'one person counts once');
  const ours = p.rows.map(r => { const x = r.slice(); x[h0.col('Test')] = 'yes'; return x; });
  assert.equal(judge({ rows: ours, views: p.views }).A.enquiries, 0);
});
test('from visit to report: counts, enquiries and the Monday message agree', async () => {
  const { createExperiments } = await browser(), h = setup({ EXPERIMENT_ON: ON }), seen = { A: 0, B: 0 } as any, asked = { A: 0, B: 0 } as any;
  for (let i = 0; i < 300; i++) {
    const storage = memory(), e = createExperiments({ storage: () => storage, send: (x: any) => h.c.dhExperimentView_(x) });
    e.set(plain(h.c.dhExperimentNow_())); const mine = e.get('view-question'); e.seen(mine); e.seen(mine); seen[mine.variant]++;
    if (i % 5 === 0) { h.c.dhLead_(enquiry(i, { experiment: mine })); asked[mine.variant]++; }
  }
  const [text] = h.c.dhExperimentReports_();
  console.log(text.replace(/<\/?b>/g, '').split('\n').map((l: string) => '   | ' + l).join('\n'));
  assert.match(text, new RegExp(`Visitors: ${seen.A}\\n[^]*Visitors: ${seen.B}\\n`)); assert.match(text, new RegExp(`\\(${asked.A} of ${seen.A}\\)[^]*\\(${asked.B} of ${seen.B}\\)`));
  assert.match(text, /Too early to decide/); assert.ok(text.length < 4000);
});
