import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { agentSafeResponse } from '../cloudflare/worker';

const site = new URL('../.wrangler/site-agents/', import.meta.url), read = (f: string) => readFileSync(new URL(f, site), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'dh-tz-'));
writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
for (const f of ['time-zones.js', 'agent-leads.js']) writeFileSync(join(dir, f), read(f).replace(/(from\s+['"]\.\/[\w-]+\.js)\?v=[^'"]+/g, '$1'));
const zones: any = await import(pathToFileURL(join(dir, 'time-zones.js')).href as string);
const web: any = await import(pathToFileURL(join(dir, 'agent-leads.js')).href as string);

const source = ['Code.gs', 'Agents.gs', 'AgentProfiles.gs', 'Leads.gs', 'AgentLeads.gs', 'OwnerTelegram.gs', 'AgentTelegram.gs', 'AgentReminders.gs', 'AgentTimes.gs', 'AgentViewings.gs']
  .map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const AGENT = 'AG-2611-0001', CHAT = '6660001', FLAT = 'OL-2611-0001';
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

/** Monday 21 December 2026, 9 am in Sri Lanka; the agent is free Monday to Saturday between the hours given. */
function setup({ from = 540, to = 1020, share = true } = {}) {
  const now = Date.parse('2026-12-21T09:00:00+05:30'), store: Record<string, string> = { AGENT_BOT_TOKEN: 'x', LIVE_TELEGRAM_ID: '1', WEBSITE_URL: 'https://site.test/', LIVE_WEBSITE_URL: 'https://site.test/' };
  class FakeDate extends Date { constructor(...a: any[]) { super(...(a.length ? a : [now]) as [any]); } static now() { return now; } }
  const sheets: Record<string, any[][]> = {}, sent: any[] = [], acks: string[] = [], mails: any[] = [];
  const sl = (d: Date, f: string) => { const t = new Date(d.getTime() + 330 * 60000); return f === 'H' ? String(t.getUTCHours()) : f === 'u' ? String(t.getUTCDay() || 7) : t.toISOString().slice(0, 10); };
  const c: any = { Date: FakeDate, MailApp: { sendEmail: (m: any) => { mails.push(m); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store[k] ?? null, setProperty: () => {}, deleteProperty: () => {} }) },
    Utilities: { getUuid: () => randomUUID(), formatDate: (d: Date, _z: string, f: string) => sl(d, f), DigestAlgorithm: { SHA_256: 's' },
      computeDigest: (_: string, s: string) => [...createHash('sha256').update(s).digest()].map(b => (b > 127 ? b - 256 : b)) } };
  runInNewContext(source, c);
  c.DH_VIEWING_CONTEXT_ = 'production';
  c.sheet = (name: string, cols: string[]) => {
    const rows = sheets[name] ||= [cols.slice()];
    return { getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push(r.slice()); },
      getRange: (row: number, col: number, nr = 1, nc = 1) => ({
        getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(col - 1, col - 1 + nc).map(v => String(v ?? ''))),
        setValue: (v: any) => { rows[row - 1][col - 1] = v; },
        setValues: (vs: any[][]) => { vs.forEach((r, i) => r.forEach((v, j) => { rows[row - 1 + i][col - 1 + j] = v; })); } }) };
  };
  Object.assign(c, { log: (_: string, code: string) => { store['log ' + code] = '1'; }, all: () => [], dhAddNewColumns_: () => {},
    tg: (m: string, d: any) => { if (m === 'sendMessage') sent.push(d); else if (m === 'answerCallbackQuery') acks.push(d.text); return {}; },
    dhLeadSheet_: () => c.sheet('Leads', c.DH_LEAD_COLUMNS), dhOwnerSheet_: () => null, dhOwnerCol_: (n: string) => ['Agent ID', 'Reference', 'Title', 'City', 'Status', 'Listed By'].indexOf(n),
    dhOwnerRows_: () => [[AGENT, FLAT, 'My flat', 'Nugegoda', 'published', 'agent']] });
  const row = (cols: string[], v: any) => cols.map(k => v[k] ?? '');
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), row(c.DH_AGENT_COLUMNS, { 'Agent ID': AGENT, Status: 'approved', Name: 'Test Agent', Email: 'agent@x.test', Phone: '+94770000001' })];
  sheets.DwellHunt_Agent_Telegram = [c.DH_AGENT_TG_COLUMNS.slice(), row(c.DH_AGENT_TG_COLUMNS, { 'Agent ID': AGENT, 'Chat ID': CHAT, Status: 'connected' })];
  const hours = [0, 1, 1, 1, 1, 1, 1].map(on => ({ on: !!on, from, to }));
  sheets.DwellHunt_Agent_Times = [c.DH_AGENT_TIMES_COLUMNS.slice(), [AGENT, JSON.stringify({ share, hours, kinds: { video: true, visit: true }, busy: [], plan: null, gap: 60, notice: 3, cap: 5 }), '']];
  const ask = (v: any = {}) => {
    const r = c.dhLead_({ customer_name: 'Buyer One', email: randomUUID().slice(0, 8) + '@buyer.test', phone: '+447700900123', enquiry_type: 'video_viewing', property: 'My flat', property_id: FLAT,
      preferred_date: '2026-12-26', preferred_time: '14:30', message: 'Hello', consent: true, ...v });
    assert.equal(r.status, 'received');
    return sheets.Leads.at(-1)![1] as string;
  };
  const field = (id: string, k: string) => sheets.Leads.find(r => r[1] === id)![c.DH_LEAD_COLUMNS.indexOf(k)];
  const press = (id: string, op: string) => c.dhBotUpdate_({ bot: 'agent', update: { callback_query: { id: 'q', data: `G|${id}|${field(id, 'Alert Key')}|${op}`, from: { id: Number(CHAT) }, message: { message_id: 5, chat: { id: Number(CHAT) } } } } });
  const session = c.dhAgentStartSession_({ s: c.sheet('DwellHunt_Agents', c.DH_AGENT_COLUMNS), row: 2 }, { id: AGENT }, 'code', true).session;
  const dash = () => plain(agentSafeResponse({ ok: true, ...c.dhAgentLeads_({ session }) }));
  return { c, now, store, sheets, sent, acks, mails, ask, field, press, dash, toAgent: () => sent.filter(m => String(m.chat_id) === CHAT) };
}
const labels = (m: any) => m.reply_markup.inline_keyboard.flat().map((b: any) => b.text);

test('the buyer time zone is saved with the enquiry, in the last column, and goes when the details are erased', () => {
  const h = setup(), id = h.ask({ time_zone: 'Europe/London' });
  assert.equal(h.field(id, 'Time Zone'), 'Europe/London');
  assert.equal(h.c.DH_LEAD_COLUMNS.at(-1), 'Time Zone');
  assert.ok(h.c.DH_LEAD_PERSONAL.includes('Time Zone'));
});

test('a made-up time zone is left out and never loses the enquiry', () => {
  for (const time_zone of ['Moon/Base', '=HYPERLINK("x")', '<b>', 'x'.repeat(500), 42, null, {}, undefined]) {
    const h = setup(), id = h.ask({ time_zone });
    assert.equal(h.field(id, 'Time Zone'), '');
  }
});

test('the agent sees both times in Telegram, the email and the dashboard', () => {
  const h = setup(), id = h.ask({ time_zone: 'Europe/London' });
  assert.match(h.toAgent().at(-1).text, /2:30 pm in Sri Lanka · 9:00 am in London/);
  assert.match(h.toAgent().at(-1).text, /🌍 London time · 3:30 am there now/);
  assert.match(h.mails.find(m => m.to === 'agent@x.test').body, /2:30 pm in Sri Lanka · 9:00 am in London/);
  const lead = h.dash().leads.find((l: any) => l.id === id);
  assert.equal(lead.zone, 'Europe/London');
  assert.equal(lead.time.theirs, '9:00 am in London');
});

test('a buyer in Sri Lanka, or an older lead with no time zone, looks as before', () => {
  for (const time_zone of ['Asia/Colombo', 'Asia/Kolkata', undefined]) {
    const h = setup(); h.ask({ phone: '+94771234567', time_zone });
    assert.doesNotMatch(h.toAgent().at(-1).text, /in Sri Lanka ·|🌍/);
    assert.equal(h.dash().leads[0].time.theirs, '');
  }
});

test('another day there is named, and summer time follows the date of the viewing', () => {
  for (const z of [zones.theirTime, setup().c.dhLeadTheirs_]) {
    assert.equal(z(Date.parse('2026-12-26T09:00:00+05:30'), 'America/New_York'), 'Fri 25 Dec, 10:30 pm in New York');
    assert.equal(z(Date.parse('2026-12-26T21:00:00+05:30'), 'Australia/Sydney'), 'Sun 27 Dec, 2:30 am in Sydney');
    assert.equal(z(Date.parse('2027-07-01T14:30:00+05:30'), 'Europe/London'), '10:00 am in London');
    assert.equal(z(Date.parse('2026-12-26T14:30:00+05:30'), 'Moon/Base'), '');
    assert.equal(z(NaN, 'Europe/London'), '');
  }
});

test('Send 3 times: the bot and the dashboard offer the same times and the same words', () => {
  for (const [zone, type] of [['Europe/London', 'video_viewing'], ['Asia/Dubai', 'schedule_tour'], ['Australia/Sydney', 'general'], ['America/New_York', 'video_viewing'], ['Asia/Colombo', 'general'], [undefined, 'schedule_tour']] as const) {
    const h = setup({ from: 420, to: 1200 }), id = h.ask({ time_zone: zone, enquiry_type: type });
    h.press(id, 'q');
    const d = h.dash(), lead = d.leads[0], mine = web.threeForLead(lead, { name: 'Test Agent' }, d.free, h.now), button = h.toAgent().at(-1).reply_markup.inline_keyboard[0][0];
    assert.equal(mine.times.length, 3);
    assert.equal(button.url, mine.link, `${zone} ${type}`);
    for (const t of mine.times) {
      const at = zones.localTime(Date.parse(t), zone || 'Asia/Colombo');
      assert.ok(at.minutes >= 420 && at.minutes <= 1260, `${zone} ${at.time}`);
      assert.ok(Date.parse(t) > h.now);
      assert.ok((mine.kind === 'video' ? d.free.slots : d.free.visitSlots).includes(t));
    }
  }
});

test('the message gives the buyer their own time first, with Sri Lanka time beside it', () => {
  const text = zones.threeText({ name: 'Test Agent' }, 'Buyer One', 'My flat', 'Europe/London', { kind: 'video', times: ['2026-12-26T09:00:00Z', '2026-12-28T05:30:00Z'] });
  assert.equal(text, ['Hello Buyer, this is Test Agent.', 'I can show you "My flat" on a video call at one of these times:', '1. Sat 26 Dec, 9:00 am (2:30 pm in Sri Lanka)', '2. Mon 28 Dec, 5:30 am (11:00 am in Sri Lanka)',
    'Times are London time.', 'Which one suits you? I will confirm it with you.'].join('\n'));
});

test('with no free times, or only night times for the buyer, the agent is told what to do and nothing is sent', () => {
  const none = setup({ share: false }), a = none.ask({ time_zone: 'Europe/London' }); none.press(a, 'q');
  assert.match(none.toAgent().at(-1).text, /no free video call times to send/);
  assert.equal(none.toAgent().at(-1).reply_markup, undefined);
  const night = setup({ from: 540, to: 660 }), b = night.ask({ time_zone: 'America/Los_Angeles', phone: '+13105550123' }); night.press(b, 'q');
  // 9 to 11 am in Sri Lanka is 7:30 to 9:30 pm in Los Angeles, so those are fine; 1 to 3 pm there is not.
  assert.match(night.toAgent().at(-1).text, /free time/);
  const late = setup({ from: 780, to: 900 }), d = late.ask({ time_zone: 'America/Los_Angeles', phone: '+13105550123' }); late.press(d, 'q');
  assert.match(late.toAgent().at(-1).text, /at night in Los Angeles/);
});

test('Send 3 times is offered only where it helps', () => {
  const h = setup(), id = h.ask({ time_zone: 'Europe/London' });
  assert.ok(labels(h.toAgent().at(-1)).includes('🕒 Send 3 times'));
  const noPhone = setup(); noPhone.ask({ phone: '', time_zone: 'Europe/London' });
  assert.ok(!labels(noPhone.toAgent().at(-1)).includes('🕒 Send 3 times'));
  h.press(id, 'by');
  const lead = h.dash().leads[0];
  assert.equal(lead.time.confirmed, true);
  assert.equal(lead.time.theirs, '9:00 am in London');
  assert.equal(web.canSendTimes(lead, h.dash().free), false);
  const before = h.sent.length; h.press(id, 'q');
  assert.equal(h.sent.length, before);
  assert.equal(h.acks.at(-1), 'This buyer does not need new times now.');
});

test('the Worker passes on only real start times', () => {
  const safe = agentSafeResponse({ ok: true, httpStatus: 200, leads: [], free: { slots: ['2026-12-26T09:00:00Z', '<b>', 5], visitSlots: 'x', phone: '94770000000' } }) as any;
  assert.deepEqual(safe.free, { slots: ['2026-12-26T09:00:00Z'], visitSlots: [] });
});

test('the form sends the time zone for agents, the list has the usual places, and the privacy page says so', () => {
  const feed = read('owner-listings-feed.js');
  assert.match(feed, /agentListing && f\.zone \? \{ time_zone: f\.zone \}/);
  const [first] = zones.zoneChoices('Europe/London');
  assert.ok(first[1].some(([z]: string[]) => z === 'Asia/Dubai'));
  assert.equal(zones.zoneChoices('Africa/Nairobi')[0][1][0][0], 'Africa/Nairobi');
  assert.match(read('privacy.html'), /your time zone \(we read it from your device and you can change it on the form\)/);
});
