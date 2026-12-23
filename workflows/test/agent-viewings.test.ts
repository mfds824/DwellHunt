import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import worker, { agentSafeResponse, agentViewingRequest, agentViewingSafe } from '../cloudflare/worker';

const source = ['Code.gs', 'Agents.gs', 'AgentProfiles.gs', 'Leads.gs', 'AgentLeads.gs', 'OwnerTelegram.gs', 'AgentTelegram.gs', 'AgentReminders.gs', 'AgentTimes.gs', 'AgentViewings.gs']
  .map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const MINE = 'AG-2611-0001', OTHER = 'AG-2611-0002', CHAT = '6660001', CHAT2 = '6660002', FLAT = 'OL-2611-0001', HOUSE = 'OL-2611-0003', THEIRS = 'OL-2611-0002';
const plain = (x: unknown) => JSON.parse(JSON.stringify(x));

/** Monday 21 December 2026, 9 am in Sri Lanka. Buyers ask for Saturday the 26th at 10 am unless told otherwise. */
function setup(at = '2026-12-21T09:00:00+05:30') {
  const clock = { now: Date.parse(at) }, store: Record<string, string> = { AGENT_BOT_TOKEN: 'x', LIVE_TELEGRAM_ID: '1', WEBSITE_URL: 'https://site.test/DwellHunt/', LIVE_WEBSITE_URL: 'https://site.test/DwellHunt/' };
  class FakeDate extends Date { constructor(...a: any[]) { super(...(a.length ? a : [clock.now]) as [any]); } static now() { return clock.now; } }
  const sheets: Record<string, any[][]> = {}, sent: any[] = [], acks: string[] = [], edits: any[] = [], mails: any[] = [], broken = new Set<string>();
  const sl = (d: Date, f: string) => { const t = new Date(d.getTime() + 330 * 60000); return f === 'H' ? String(t.getUTCHours()) : f === 'u' ? String(t.getUTCDay() || 7) : t.toISOString().slice(0, 10); };
  const c: any = { Date: FakeDate, MailApp: { sendEmail: (m: any) => { if (broken.has(m.to)) throw Error('mail'); mails.push(m); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store[k] ?? null, setProperty: (k: string, v: string) => { store[k] = v; }, deleteProperty: (k: string) => { delete store[k]; } }) },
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
    tg: (method: string, data: any) => { if (method === 'sendMessage') sent.push(data); else if (method === 'answerCallbackQuery') acks.push(data.text); else edits.push(data); return {}; },
    dhLeadSheet_: () => c.sheet('Leads', c.DH_LEAD_COLUMNS), dhOwnerSheet_: () => null, dhOwnerCol_: (n: string) => ['Agent ID', 'Reference', 'Title', 'City', 'Status', 'Listed By'].indexOf(n),
    dhOwnerRows_: () => [[MINE, FLAT, 'My flat', 'Nugegoda', 'published', 'agent'], [MINE, HOUSE, 'My house', 'Malabe', 'published', 'agent'], [OTHER, THEIRS, 'Their flat', 'Galle', 'published', 'agent']] });
  const row = (cols: string[], v: any) => cols.map(k => v[k] ?? '');
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), ...[MINE, OTHER].map(id => row(c.DH_AGENT_COLUMNS, { 'Agent ID': id, Status: 'approved', Name: id === MINE ? 'Kasun Perera' : 'Other Agent', Email: id + '@x.test', Phone: '+94770000001' }))];
  sheets.DwellHunt_Agent_Telegram = [c.DH_AGENT_TG_COLUMNS.slice(), ...[[MINE, CHAT], [OTHER, CHAT2]].map(([id, chat]) => row(c.DH_AGENT_TG_COLUMNS, { 'Agent ID': id, 'Chat ID': chat, Status: 'connected' }))];
  const hours = [0, 1, 1, 1, 1, 1, 1].map(on => ({ on: !!on, from: 540, to: 1020 }));
  sheets.DwellHunt_Agent_Times = [c.DH_AGENT_TIMES_COLUMNS.slice(), ...[MINE, OTHER].map(id => [id, JSON.stringify({ share: true, hours, kinds: { video: true, visit: true }, busy: [], plan: null, gap: 60, notice: 3, cap: 5 }), ''])];
  const ask = (name: string, v: any = {}) => {
    clock.now += 60000;
    c.dhLead_({ customer_name: name, email: name.toLowerCase().replace(/ /g, '.') + '@buyer.test', phone: '', enquiry_type: 'schedule_tour', property: 'Home', property_id: FLAT,
      preferred_date: '2026-12-26', preferred_time: '10:00', message: 'Hello from ' + name, consent: true, ...v });
    return sheets.Leads.at(-1)![1] as string;
  };
  const leadOf = (id: string) => sheets.Leads.find(r => r[1] === id)!, lead = (id: string, k: string) => leadOf(id)[c.DH_LEAD_COLUMNS.indexOf(k)];
  const press = (id: string, op: string, chat = CHAT) => c.dhBotUpdate_({ bot: 'agent', update: { callback_query: { id: 'q', data: `G|${id}|${lead(id, 'Alert Key')}|${op}`, from: { id: Number(chat) }, message: { message_id: 5, chat: { id: Number(chat) } } } } });
  const toAgent = () => sent.filter(m => String(m.chat_id) === CHAT), labels = (m: any) => m.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
  const free = (ref = FLAT) => plain(c.dhAgentSlotsPublic_(ref)), link = (m: any) => /id=(\w+)&k=([a-f0-9]{64})/.exec(m.body)!;
  const session = c.dhAgentStartSession_({ s: c.sheet('DwellHunt_Agents', c.DH_AGENT_COLUMNS), row: 2 }, { id: MINE }, 'code', true).session;
  const dash = (id: string) => plain(agentSafeResponse({ ok: true, ...c.dhAgentLeads_({ session }) })).leads.find((l: any) => l.id === id);
  return { c, clock, store, sheets, sent, acks, edits, mails, broken, ask, lead, press, toAgent, labels, free, link, session, dash };
}
const TEN = '2026-12-26T04:30:00Z'; // 10 am in Sri Lanka

test('10 buyers for one time: the agent sees them best first, confirms one, and the other 9 are offered other free times', () => {
  const h = setup(), extra = [{}, { phone: '+94771000002' }, {}, {}, { phone: '+94771000005', timeline: 'now' }, {}, {}, {}, {}, {}];
  const ids = extra.map((x, i) => h.ask('Buyer ' + (i + 1), x));
  const last = h.toAgent().at(-1);
  assert.match(last.text, /👥 <b>10 people asked for Sat 26 Dec, 10:00 am<\/b>\n1\. 🔥 Buyer 5\n2\. 🔥 Buyer 2\n3\. \S+ Buyer 1\n4\. \S+ Buyer 3/, 'the score first, then who asked first');
  assert.doesNotMatch(h.toAgent()[0].text, /people asked/, 'the first buyer is alone');
  assert.ok(h.labels(last).includes('✅ Confirm Sat 26 Dec, 10:00 am')); assert.ok(h.labels(last).includes('👥 See all 10 for this time'));
  assert.ok(h.free().visitSlots.includes(TEN), 'open until the agent confirms');
  assert.deepEqual([4, 1, 0, 2].map(i => h.dash(ids[i]).time.place), [1, 2, 3, 4], 'the dashboard shows the same order');
  h.mails.length = 0; h.sent.length = 0;

  assert.equal(h.press(ids[4], 'b').status, 'agent_time_asked');
  assert.equal(h.mails.length, 0, 'one tap sends nothing'); assert.deepEqual([...h.labels(h.edits.at(-1))], ['💬 Reply on WhatsApp', '✅ Yes, confirm and send emails', 'Back']);
  assert.equal(h.press(ids[4], 'by').status, 'agent_time_confirmed');
  assert.equal(h.lead(ids[4], 'Lead Status'), 'viewing booked'); assert.equal(h.mails.length, 10);
  const [yes, ...others] = h.mails;
  assert.equal(yes.to, 'buyer.5@buyer.test'); assert.match(yes.body, /Kasun Perera has confirmed your visit\.\n\nHome: My flat\nTime: Sat 26 Dec, 10:00 am \(Sri Lanka time\)\nAgent: Kasun Perera/);
  assert.match(yes.body, /Best regards,\nThe DwellHunt team$/); assert.match(yes.htmlBody, /Best regards,<br>/); assert.match(others[0].body, /Kind regards,\nThe DwellHunt team$/);
  assert.equal(new Set(others.map(m => m.to)).size, 9);
  for (const m of others) {
    assert.match(m.body, /Sat 26 Dec, 10:00 am is no longer free[\s\S]*- Sat 26 Dec, 9:00 am\n- Sat 26 Dec, 11:00 am\n- Sat 26 Dec, 12:00 pm/);
    assert.doesNotMatch(m.body + m.subject, /others|people|waiting|Buyer 5|94771/i, 'no pressure and nobody else’s details');
  }
  assert.match(h.toAgent().at(-1).text, /9 other buyers were offered your other free times/);
  for (const ref of [FLAT, HOUSE]) { assert.ok(!h.free(ref).visitSlots.includes(TEN)); assert.ok(!h.free(ref).slots.includes(TEN)); }
  assert.ok(h.free().visitSlots.includes('2026-12-26T03:30:00Z') && h.free().visitSlots.includes('2026-12-26T05:30:00Z'), 'the hours next to it stay');
  assert.ok(h.free(THEIRS).visitSlots.includes(TEN), 'another agent is not affected');

  assert.equal(h.press(ids[4], 'by').ignored, true); assert.equal(h.press(ids[0], 'by').ignored, true);
  assert.match(h.acks.at(-1)!, /already confirmed someone/); assert.equal(h.mails.length, 10, 'no second set of emails');
  h.ask('Late Buyer');
  assert.match(h.toAgent().at(-1).text, /You already confirmed someone for this time/); assert.ok(!h.labels(h.toAgent().at(-1)).some((x: string) => /Confirm/.test(x)));
});

test('buyers of two homes at one time are one choice; another day, another agent and a changed mind are left out', () => {
  const h = setup(), a = h.ask('Ann'), b = h.ask('Ben', { property_id: HOUSE, enquiry_type: 'video_viewing' });
  h.ask('Cat', { preferred_time: '14:00' }); h.ask('Dan', { property_id: THEIRS }); h.ask('Eve', { preferred_time: undefined });
  h.ask('Fay'); h.ask('Fay', { preferred_time: '15:00', message: 'Better at 3' }); h.ask('Ann', { message: 'Is there parking?' });
  assert.equal(h.dash(a).time.people, 2); h.press(a, 'g');
  assert.match(h.toAgent().at(-1).text, /2 people asked[\s\S]*Ann · My flat[\s\S]*Ben · My house|2 people asked[\s\S]*Ben · My house[\s\S]*Ann · My flat/);
  h.mails.length = 0; h.press(a, 'by');
  assert.deepEqual(h.mails.map(m => m.to), ['ann@buyer.test', 'ben@buyer.test']); assert.match(h.mails[1].body, /My house/);
  assert.throws(() => h.press(b, 'by', CHAT2), /UNAUTHORIZED_AGENT/, 'another agent cannot use the button');
});

test('the day before the buyer is asked once; yes, no and another time reach the agent, and the time opens again', () => {
  const h = setup(), a = h.ask('Ann'), b = h.ask('Ben'); h.press(a, 'by');
  const [, id, key] = h.link(h.mails.find(m => m.to === 'ann@buyer.test' && /Confirmed/.test(m.subject)));
  const go = (op: string, k = key) => h.c.dhAvAnswer_({ id, key: k, op });
  h.mails.length = 0;
  h.clock.now = Date.parse('2026-12-25T07:30:00+05:30'); assert.equal(h.c.dhAvTick_(), 0, 'too early in the morning');
  h.clock.now = Date.parse('2026-12-25T10:05:00+05:30'); assert.equal(h.c.dhAvTick_(), 1); assert.equal(h.c.dhAvTick_(), 0, 'once only');
  assert.equal(h.mails.length, 1); assert.match(h.mails[0].subject, /Can you still make it\? Sat 26 Dec, 10:00 am/); assert.match(h.mails[0].htmlBody, /<a href="[^"]+agent-viewing\.html#id=[^"]+"[^>]*>Answer now<\/a>/);
  assert.equal(go('get').answer, ''); assert.equal(h.lead(a, 'Lead Status'), 'viewing booked', 'opening the page changes nothing');
  assert.throws(() => go('yes', 'f'.repeat(64)), /LINK_INVALID/);
  go('yes'); go('yes'); assert.equal(h.toAgent().filter(m => /Ann is coming/.test(m.text)).length, 1);
  assert.equal(h.dash(a).time.answer, 'yes');
  assert.equal(go('no').status, 'cancelled');
  const told = h.toAgent().at(-1); assert.match(told.text, /Ann cannot come[\s\S]*1 other person asked for this time/);
  assert.equal(h.lead(a, 'Lead Status'), 'contacted'); assert.ok(h.free().visitSlots.includes(TEN), 'free again');
  assert.throws(() => go('yes'), /CANNOT_CHANGE/);
  h.press(a, 'g'); assert.deepEqual([...h.labels(h.toAgent().at(-1))], ['1. Ben']);
  assert.equal(h.press(a, 'by').ignored, true, 'the buyer who cancelled is not confirmed again');
  assert.equal(h.press(b, 'by').status, 'agent_time_confirmed', 'the next buyer gets the time');
});

test('a viewing confirmed shortly before gets no extra question, and the agent hears about a cancellation by email without Telegram', () => {
  const h = setup('2026-12-25T15:00:00+05:30'), a = h.ask('Ann'); h.press(a, 'by'); h.mails.length = 0;
  h.clock.now += 3600000; assert.equal(h.c.dhAvTick_(), 0);
  h.sheets.DwellHunt_Agent_Telegram.length = 1;
  const r = h.sheets.DwellHunt_Agent_Viewings[1]; h.c.dhAvAnswer_({ id: a, key: r[6], op: 'change' });
  assert.equal(h.mails.length, 1); assert.equal(h.mails[0].to, MINE + '@x.test'); assert.match(h.mails[0].body, /Ann needs another time/);
});

test('the agent can cancel before the viewing, and is asked afterwards how it went; the four results stay separate', () => {
  const h = setup(), a = h.ask('Ann'), b = h.ask('Ben', { preferred_time: '12:00' }); h.press(a, 'by'); h.press(b, 'by');
  assert.ok(h.labels(h.edits.at(-1)).includes('❌ I can\'t make it')); assert.ok(!h.labels(h.edits.at(-1)).some((x: string) => /Viewing done/.test(x)), 'no result before the viewing');
  h.mails.length = 0; h.press(b, 'z'); assert.equal(h.mails.length, 0); assert.equal(h.press(b, 'zy').status, 'agent_time_cancelled');
  assert.equal(h.mails[0].subject, 'Cancelled: your viewing on Sat 26 Dec, 12:00 pm'); assert.match(h.mails[0].body, /Kind regards,\nThe DwellHunt team$/); assert.match(h.mails[0].htmlBody, /Kind regards,<br>/);
  assert.match(h.mails[0].body, /can no longer make this time, so your visit has been cancelled\.\n\nHome: My flat\nTime: Sat 26 Dec, 12:00 pm/);
  assert.doesNotMatch(h.mails[0].body, /- Sat 26 Dec, 12:00 pm/, 'never offers the time the agent just cancelled'); assert.match(h.mails[0].body, /- Sat 26 Dec, 11:00 am/);
  for (const ref of [FLAT, HOUSE]) assert.ok(![...h.free(ref).visitSlots, ...h.free(ref).slots].includes('2026-12-26T06:30:00Z'), 'nobody else is offered it');
  assert.deepEqual(plain(h.c.dhAgentTimes_({ session: h.session, op: 'get' })).times.busy, ['2026-12-26-720', '2026-12-26-750'], 'the agent sees it as busy and can free it');
  h.clock.now = Date.parse('2026-12-26T11:30:00+05:30'); assert.equal(h.c.dhAvTick_(), 0, 'not straight after');
  h.clock.now = Date.parse('2026-12-26T12:30:00+05:30'); h.sent.length = 0; assert.equal(h.c.dhAvTick_(), 1); assert.equal(h.c.dhAvTick_(), 0);
  assert.match(h.sent[0].text, /How did the viewing go\?[\s\S]*Ann/); assert.ok(h.labels(h.sent[0]).includes('🏠 Viewing done') && h.labels(h.sent[0]).includes('🚫 Did not come'));
  h.press(a, 'm'); assert.equal(h.lead(a, 'Outcome'), 'did not come'); assert.equal(h.lead(a, 'Success At'), '');
  h.press(a, 'ubm'); assert.equal(h.lead(a, 'Lead Status'), 'viewing booked');
  h.press(a, 'v'); h.press(a, 'p'); assert.equal(h.lead(a, 'Outcome'), 'offer made'); assert.ok(h.lead(a, 'Success At'));
  h.press(a, 'd'); assert.equal(h.lead(a, 'Outcome'), 'deal');
  assert.match(h.c.dhLeadReportText_([h.sheets.Leads.find(r => r[1] === b)!.map((v: any) => v)]), /Weekly lead report/);
});

test('the dashboard confirms the same way, says when an email failed, and shows the time as taken on the times page', () => {
  const h = setup(), a = h.ask('Ann'), b = h.ask('Ben'); h.broken.add('ann@buyer.test');
  assert.deepEqual(h.dash(a).time, { confirmed: false, ahead: false, taken: false, told: false, when: 'Sat 26 Dec, 10:00 am', people: 2, place: 1, answer: '', theirs: '', start: Date.parse(TEN) });
  const r = plain(agentSafeResponse({ ok: true, ...h.c.dhAgentLeadUpdate_({ session: h.session, leadId: a, op: 'by' }) }));
  assert.deepEqual([r.emailed, r.others, r.missed], [false, 1, 0]);
  assert.equal(h.dash(a).time.confirmed, true); assert.equal(h.dash(b).time.taken, true); assert.equal(h.dash(b).time.told, true);
  assert.throws(() => h.c.dhAgentLeadUpdate_({ session: h.session, leadId: b, op: 'by' }), /TIME_TAKEN/);
  assert.deepEqual(plain(agentSafeResponse({ ok: true, ...h.c.dhAgentTimes_({ session: h.session, op: 'get' }) })).booked, ['2026-12-26-600', '2026-12-26-630']);
  assert.equal(h.c.dhAgentLeadUpdate_({ session: h.session, leadId: a, op: 'zy' }).status, 'saved'); assert.equal(h.dash(a).time, undefined);
});

test('the morning list says today’s viewing and whether the buyer answered', () => {
  const h = setup(), a = h.ask('Ann'); h.press(a, 'by'); h.clock.now = Date.parse('2026-12-26T08:35:00+05:30');
  const why = () => plain(h.c.dhAgentOpenLeads_(MINE, h.c.dhLeadRows_(h.c.dhLeadSheet_()), []))[0].why;
  assert.equal(why(), 'viewing today, 10:00 am, they have not answered yet');
  h.c.dhAvAnswer_({ id: a, key: h.sheets.DwellHunt_Agent_Viewings[1][6], op: 'yes' }); assert.equal(why(), 'viewing today, 10:00 am, they are coming');
  h.clock.now = Date.parse('2026-12-26T13:00:00+05:30'); assert.equal(why(), 'how did the viewing go?');
});

test('every new button fits Telegram’s 64 bytes, and the key is never in the agent’s or the dashboard’s data', () => {
  const h = setup(), a = h.ask('Ann'); h.ask('Ben'); h.press(a, 'b'); h.press(a, 'by'); h.press(a, 'z');
  const key = h.sheets.DwellHunt_Agent_Viewings[1][6];
  for (const m of [...h.sent, ...h.edits]) for (const x of m.reply_markup?.inline_keyboard.flat() ?? []) if (x.callback_data) assert.ok(Buffer.byteLength(x.callback_data) <= 64, x.callback_data);
  assert.ok(!JSON.stringify([h.sent, h.edits, h.dash(a)]).includes(key));
});

test('the Worker passes on only a well-formed answer, needs our own site, and returns only viewing fields', async t => {
  const id = 'lead' + 'a'.repeat(16), key = 'b'.repeat(64);
  for (const bad of [null, {}, { id, key, op: 'delete' }, { id, key: 'x', op: 'yes' }, { id: 'VR-2611-0001', key, op: 'yes' }, { id: [id], key, op: 'yes' }]) assert.equal(agentViewingRequest(bad), null);
  assert.deepEqual(agentViewingRequest({ id, key, op: 'no', extra: 1 }), { id, key, op: 'no' });
  const safe = agentViewingSafe({ ok: true, httpStatus: 200, status: 'confirmed', title: 'T', reference: FLAT, start: TEN, kind: 'visit', answer: '', agent: 'K', phone: 'secret' });
  assert.equal((safe as any).start, '2026-12-26T04:30:00.000Z'); assert.ok(!JSON.stringify(safe).includes('secret'));
  const env: any = { WEBSITE_ORIGIN: 'https://site.test', VIEWING_BACKEND: 'apps-script', AUTOMATION_ENVIRONMENT: 'production', APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/x/exec', APPS_SCRIPT_AUTH_BODY_JSON: '{"gatewaySecret":"s"}' };
  const real = globalThis.fetch; let body: any; t.after(() => { globalThis.fetch = real; });
  globalThis.fetch = (async (_u: any, o: any) => { body = JSON.parse(o.body); return new Response(JSON.stringify({ ok: true, httpStatus: 200, status: 'cancelled', answer: 'no', start: TEN }), { headers: { 'Content-Type': 'application/json' } }); }) as any;
  const call = (o: any, origin = 'https://site.test') => worker.fetch(new Request('https://w.test/api/dwellhunt/agent-viewing', { method: 'POST', headers: { Origin: origin, 'Content-Type': 'text/plain' }, body: JSON.stringify(o) }), env);
  assert.equal((await call({ id, key, op: 'no' })).status, 200); assert.equal(body.action, 'agent_viewing'); assert.deepEqual(body.payload, { id, key, op: 'no' });
  assert.equal((await call({ id, key, op: 'x' })).status, 422); assert.equal((await call({ id, key, op: 'no' }, 'https://evil.test')).status, 403);
});

test('the dashboard gets every open lead, however old, and the newest 200 closed ones', () => {
  const h = setup(), first = h.ask('First Buyer', { preferred_date: '', preferred_time: '', enquiry_type: 'general' });
  const col = h.c.DH_LEAD_COLUMNS.indexOf('Lead Status');
  for (let i = 0; i < 230; i++) { const id = h.ask('Closed ' + i, { preferred_date: '', preferred_time: '', enquiry_type: 'general' }); h.sheets.Leads.find(r => r[1] === id)![col] = 'not interested'; }
  const leads = plain(h.c.dhAgentLeads_({ session: h.session })).leads;
  assert.ok(leads.some((l: any) => l.id === first), 'an open lead older than 200 closed ones is still sent');
  assert.equal(leads.filter((l: any) => l.status === 'not interested').length, 200);
});
