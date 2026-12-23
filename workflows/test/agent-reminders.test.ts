import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = ['Code.gs', 'Leads.gs', 'OwnerTelegram.gs', 'Agents.gs', 'AgentLeads.gs', 'AgentViewings.gs', 'AgentTelegram.gs', 'AgentReminders.gs']
  .map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const MINE = 'AG-2611-0001', OTHER = 'AG-2611-0002', CHAT = '6660001', CHAT2 = '6660002';

/** at = the time in Sri Lanka. */
function harness(at = '2026-12-19T09:00:00+05:30') {
  const clock = { now: Date.parse(at) }, store: Record<string, string> = { AGENT_BOT_TOKEN: 'x', LIVE_TELEGRAM_ID: '1' };
  class FakeDate extends Date { constructor(...a: any[]) { super(...(a.length ? a : [clock.now]) as [any]); } static now() { return clock.now; } }
  const sheets: Record<string, any[][]> = {}, sent: any[] = [], acks: string[] = [], edits: any[] = [];
  const c: any = { Date: FakeDate, PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store[k] ?? null,
    setProperty: (k: string, v: string) => { store[k] = v; }, deleteProperty: (k: string) => { delete store[k]; } }) },
    Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 10) } };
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
  c.log = () => {};
  c.tg = (method: string, data: any) => { if (method === 'sendMessage') sent.push(data); else if (method === 'answerCallbackQuery') acks.push(data.text); else edits.push(data); return {}; };
  c.dhLeadSheet_ = () => c.sheet('Leads', c.DH_LEAD_COLUMNS);
  c.dhOwnerSheet_ = () => null; c.dhOwnerCol_ = (n: string) => ['Agent ID', 'Reference', 'Title'].indexOf(n);
  c.dhOwnerRows_ = () => [[MINE, 'OL-2611-0001', 'My flat'], [OTHER, 'OL-2611-0002', 'Their flat']];
  const row = (cols: string[], v: any) => cols.map(k => v[k] ?? '');
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), ...[MINE, OTHER].map(id => row(c.DH_AGENT_COLUMNS, { 'Agent ID': id, Status: 'approved', Name: id }))];
  sheets.DwellHunt_Agent_Telegram = [c.DH_AGENT_TG_COLUMNS.slice(), ...[[MINE, CHAT], [OTHER, CHAT2]].map(([id, chat]) => row(c.DH_AGENT_TG_COLUMNS, { 'Agent ID': id, 'Chat ID': chat, Status: 'connected' }))];
  sheets.Leads = [c.DH_LEAD_COLUMNS.slice()];
  const add = (id: string, v: any = {}) => sheets.Leads.push(row(c.DH_LEAD_COLUMNS, { 'Lead ID': id, 'Property ID': 'OL-2611-0001', Date: '2026-12-18T05:00:00.000Z',
    'Customer Name': 'Buyer ' + id, Phone: "'0771234567", 'Lead Status': 'new', 'Ai lead priority': 'WARM', 'Alert Key': 'k' + id, ...v }));
  const lead = (id: string, name: string) => sheets.Leads.find(r => r[1] === id)![c.DH_LEAD_COLUMNS.indexOf(name)];
  const press = (data: string, chat = CHAT) => c.dhBotUpdate_({ bot: 'agent', update: { callback_query: { id: 'q', data, from: { id: Number(chat) }, message: { message_id: 5, chat: { id: Number(chat) } } } } });
  const type = (text: string, chat = CHAT) => c.dhBotUpdate_({ bot: 'agent', update: { message: { text, chat: { id: Number(chat), type: 'private' }, from: { id: Number(chat) } } } });
  const labels = () => edits.at(-1).reply_markup.inline_keyboard.flat().map((b: any) => b.text);
  const find = (re: RegExp) => edits.at(-1).reply_markup.inline_keyboard.flat().find((b: any) => re.test(b.text))?.callback_data;
  const followUp = (id: string) => (sheets.DwellHunt_Agent_Lead_Notes || []).find(r => r[0] === id)?.[3] ?? '';
  return { c, clock, store, sheets, sent, acks, edits, add, lead, press, type, labels, find, followUp };
}

test('No answer asks for a reminder day, saves it and keeps the note', () => {
  const h = harness(); h.add('L1');
  h.c.dhAgentNoteSave_(MINE, 'L1', { note: 'Likes the balcony' });
  assert.equal(h.press('G|L1|kL1|x').status, 'agent_lead_no_answer');
  assert.deepEqual([...h.labels()], ['💬 Reply on WhatsApp', '💾 No answer', '⏰ Tomorrow', '⏰ In 3 days', '⏰ Next week', 'No reminder', '↩️ Undo']);
  assert.equal(h.edits.at(-1).reply_markup.inline_keyboard[0][0].url.split('?')[0], 'https://wa.me/94771234567');
  assert.equal(h.press(h.find(/In 3 days/)).status, 'agent_reminder_set');
  assert.equal(h.followUp('L1'), '2026-12-22');
  assert.equal(h.sheets.DwellHunt_Agent_Lead_Notes[1][2], 'Likes the balcony');
  assert.ok(h.labels().includes('💾 No answer · ⏰ 22 Dec')); assert.ok(h.labels().includes('⏰ Change reminder'));
  h.press('G|L1|kL1|r'); h.press(h.find(/No reminder/));
  assert.equal(h.followUp('L1'), '');
});

test('late evening in Sri Lanka still counts tomorrow from the Sri Lankan day', () => {
  const h = harness('2026-12-19T00:30:00+05:30'); h.add('L1');
  h.press('G|L1|kL1|c'); h.press('G|L1|kL1|t1');
  assert.equal(h.followUp('L1'), '2026-12-20');
});

test('Undo reverses a wrong tap, including Deal, and an old Undo cannot change a lead that moved on', () => {
  const h = harness(); h.add('L1');
  h.press('G|L1|kL1|c'); const oldUndo = h.find(/Undo/);
  h.press('G|L1|kL1|d');
  assert.equal(h.lead('L1', 'Outcome'), 'deal');
  assert.equal(h.find(/Tomorrow/), undefined, 'a closed lead is not asked for a reminder');
  const undoDeal = h.find(/Undo/);
  assert.equal(h.press(oldUndo).ignored, true); assert.equal(h.lead('L1', 'Lead Status'), 'deal');
  h.press(undoDeal);
  assert.equal(h.lead('L1', 'Lead Status'), 'contacted'); assert.equal(h.lead('L1', 'Outcome'), ''); assert.equal(h.lead('L1', 'Outcome At'), '');
  h.press(oldUndo);
  assert.equal(h.lead('L1', 'Lead Status'), 'new'); assert.equal(h.lead('L1', 'Status Updated At'), '');
  h.press('G|L1|kL1|v'); h.press('G|L1|kL1|n'); h.press(h.find(/Undo/));
  assert.equal(h.lead('L1', 'Outcome'), 'viewing done', 'the earlier outcome comes back');
});

test('a button from an older message cannot move a lead backwards', () => {
  const h = harness(); h.add('L1');
  h.press('G|L1|kL1|d');
  assert.equal(h.press('G|L1|kL1|c').ignored, true);
  assert.equal(h.lead('L1', 'Lead Status'), 'deal'); assert.match(h.acks.at(-1)!, /already "deal"/);
});

test('another agent cannot open, remind, undo or list a lead that is not theirs', () => {
  const h = harness(); h.add('L1');
  for (const op of ['o', 't1', 'r', 'x', 'uwc']) assert.throws(() => h.press('G|L1|kL1|' + op, CHAT2), /UNAUTHORIZED/);
  assert.throws(() => h.press('G|L1|wrong|o'), /UNAUTHORIZED/);
  assert.throws(() => h.press('G|all', '999'), /UNAUTHORIZED/);
  h.type('/leads', CHAT2);
  assert.match(h.sent.at(-1).text, /no open leads/);
});

test('/leads puts viewings asked for today first, then due reminders, then new leads; closed, spam and erased stay out', () => {
  const h = harness();
  h.add('OLD', { Date: '2026-11-01T05:00:00.000Z', 'Ai lead priority': 'HOT' }); h.add('NEW'); h.add('DUE', { 'Lead Status': 'contacted' }); h.add('LATER', { 'Lead Status': 'contacted' });
  h.add('VIEW', { 'Preferred Date': '2026-12-19' }); h.add('WON', { 'Lead Status': 'deal' }); h.add('SPAM', { 'Lead Status': 'spam', 'Alert Key': '' });
  h.add('GONE', { 'Redacted At': 'x', 'Alert Key': '' }); h.add('THEIRS', { 'Property ID': 'OL-2611-0002' });
  h.c.dhAgentNoteSave_(MINE, 'DUE', { followUp: '2026-12-19' }); h.c.dhAgentNoteSave_(MINE, 'LATER', { followUp: '2026-12-25' });
  h.type('/leads');
  const m = h.sent.at(-1);
  assert.deepEqual([...m.reply_markup.inline_keyboard.flat()].map((b: any) => b.text), ['1. Buyer VIEW', '2. Buyer DUE', '3. Buyer NEW', '4. Buyer LATER', '5. Buyer OLD']);
  assert.match(m.text, /📅 <b>Buyer VIEW<\/b> · asked to view today[\s\S]*⏰ <b>Buyer DUE<\/b> · follow up today[\s\S]*waiting since yesterday[\s\S]*reminder 25 Dec/);
  h.press(m.reply_markup.inline_keyboard[0][1].callback_data);
  assert.match(h.sent.at(-1).text, /Buyer DUE[\s\S]*0771234567/);
});

test('new leads: HOT, WARM, then Later; the longest wait first; a Later lead past 2 days joins WARM but never passes HOT', () => {
  const h = harness(), at = (d: string) => ({ Date: '2026-12-' + d + 'T05:00:00.000Z' });
  h.add('COLDOLD', { ...at('10'), 'Ai lead priority': 'COLD' }); h.add('WARM1', at('17')); h.add('HOT1', { ...at('17'), 'Ai lead priority': 'HOT' });
  h.add('WARM2', at('18')); h.add('COLDNEW', { ...at('18'), 'Ai lead priority': 'COLD' }); h.add('HOT2', { ...at('18'), 'Ai lead priority': 'HOT' });
  h.type('/leads');
  assert.deepEqual([...h.sent.at(-1).reply_markup.inline_keyboard.flat()].map((b: any) => b.text.replace(/.*Buyer /, '')), ['HOT1', 'HOT2', 'COLDOLD', 'WARM1', 'WARM2', 'COLDNEW']);
});

test('the icon says what to do now: a low-score follow-up never shows blue, or sits above a HOT buyer asking for today', () => {
  const h = harness();
  h.add('DUE', { 'Lead Status': 'contacted', 'Ai lead priority': 'COLD' }); h.add('HOTNEW', { 'Ai lead priority': 'HOT' });
  h.add('HOTTODAY', { 'Ai lead priority': 'HOT', 'Preferred Date': '2026-12-19' }); h.add('DONE', { 'Lead Status': 'contacted', 'Ai lead priority': 'HOT' });
  h.add('WAITED', { Date: '2026-12-10T05:00:00.000Z', 'Ai lead priority': 'COLD' }); h.add('LATER', { 'Ai lead priority': 'COLD' });
  h.c.dhAgentNoteSave_(MINE, 'DUE', { followUp: '2026-12-19' });
  h.type('/leads');
  const lines = h.sent.at(-1).text.split('\n').filter((x: string) => /^\d/.test(x)).map((x: string) => x.replace(/<\/?b>/g, '').replace(/ · .*/, ''));
  assert.deepEqual([...lines], ['1. 🔥 Buyer HOTTODAY', '2. 🔥 Buyer HOTNEW', '3. ⏰ Buyer DUE', '4. 🟡 Buyer WAITED', '5. 🔵 Buyer LATER', '6. Buyer DONE']);
});

test('a long list says where to start and Show more pages through every lead once', () => {
  const h = harness('2026-12-19T08:31:00+05:30');
  for (let i = 0; i < 27; i++) h.add('L' + i);
  h.c.dhAgentMorning_('LIVE_');
  assert.match(h.sent.at(-1).text, /Your day<\/b> · start with these 8/); assert.doesNotMatch(h.sent.at(-1).text, /27 people/);
  const seen: string[] = [];
  for (let page = 0; page < 5; page++) {
    const buttons = h.sent.at(-1).reply_markup.inline_keyboard.flat();
    seen.push(...buttons.filter((b: any) => /^\d/.test(b.text)).map((b: any) => b.text));
    const more = buttons.find((b: any) => /Show more/.test(b.text));
    if (!more) break;
    h.press(more.callback_data);
  }
  assert.equal(seen.length, 27); assert.equal(new Set(seen).size, 27); assert.equal(seen.at(-1), '27. Buyer L26');
  h.press('G|all|900'); assert.match(h.sent.at(-1).text, /\n1\. /, 'a page past the end starts again');
});

test('the reason line follows the day, and an overseas number shows the code and time, not a nationality', () => {
  const h = harness(); h.c.Utilities.formatDate = (d: Date, zone: string, f: string) => f === 'h:mm a' ? '3:30 am@' + zone : d.toISOString().slice(0, 10);
  h.add('L1', { 'Customer Type': 'schedule_tour', 'Preferred Date': '2026-12-20', Timeline: 'now', Phone: "'+447700900123" });
  h.press('G|L1|kL1|o');
  assert.match(h.sent.at(-1).text, /✅ Wants to view tomorrow · Hoping to find a place within a month · Gave phone/);
  assert.match(h.sent.at(-1).text, /🌍 Overseas number \(\+44\) · 3:30 am@Europe\/London there now/);
  h.clock.now += 86400000; h.press('G|L1|kL1|o'); assert.match(h.sent.at(-1).text, /Wants to view today/);
  assert.equal(h.c.dhLeadOverseas_('0771234567'), ''); assert.equal(h.c.dhLeadOverseas_('+94 77 123 4567'), '');
  assert.equal(h.c.dhLeadOverseas_('+61 412 345 678'), 'Overseas number (+61)', 'several time zones, so no time');
});

test('the agreed sample leads get the agreed labels', () => {
  const { c } = harness(), buyer = { message: 'Is parking included?', email: 'a@b.test', phone: '0771234567', enquiryType: 'general', preferredDate: '', timeline: '' };
  const score = (lead: any, signals: any = {}) => { const r = c.dhLeadScore_({ ...buyer, ...lead }, { template: false, daysAhead: null, hasBooking: false, earlierGood: false, ...signals }); return r.score + ' ' + r.priority; };
  assert.equal(score({ enquiryType: 'schedule_tour' }, { template: true, daysAhead: 1 }), '55 HOT');
  assert.equal(score({ enquiryType: 'schedule_tour', phone: '+447700900123' }, { daysAhead: 10 }), '65 HOT');
  assert.equal(score({ timeline: 'now' }), '30 WARM'); assert.equal(score({ timeline: '1-3' }), '25 WARM'); assert.equal(score({ timeline: 'later' }), '20 WARM', 'no points lost for saying so'); assert.equal(score({}), '20 WARM');
  assert.equal(score({ message: 'Just looking for now' }), '20 WARM', 'honesty costs nothing');
  assert.equal(score({ enquiryType: 'schedule_tour', timeline: 'now' }, { template: true }), '50 WARM', 'no date chosen yet');
  assert.equal(score({ enquiryType: 'schedule_tour', message: 'Is this free? https://mfds824.github.io/DwellHunt/#owner-listing=OL-1' }, { daysAhead: 1 }), '65 HOT');
  assert.equal(score({ phone: '' }, { template: true, earlierGood: true }), '10 WARM');
  for (const text of ['හදිස්සියක් නැහැ', 'නිකන් බලනවා', 'hadissiyak na', 'nikan balanawa', 'அவசரம் இல்லை', 'சும்மா பார்க்கிறேன்', 'avasaram illai', 'labana awurudde'])
    assert.equal(c.dhLeadLowIntent_(text), true, text);
  for (const text of ['Can I see it urgently?', 'I want to view tomorrow', 'ඉක්මනින් බලන්න ඕන', 'nivasa balanna puluwanda', 'Is the balcony large?'])
    assert.equal(c.dhLeadLowIntent_(text), false, text);
});

test('the morning list goes once, in the morning, only to agents with something to do', () => {
  const h = harness('2026-12-19T08:25:00+05:30');
  h.add('NEW', { 'Customer Name': '<b>Eve</b>' }); h.add('OLD', { Date: '2026-11-01T05:00:00.000Z' }); h.add('LATER', { 'Lead Status': 'contacted' });
  h.c.dhAgentNoteSave_(MINE, 'LATER', { followUp: '2026-12-20' });
  assert.equal(h.c.dhAgentMorning_('LIVE_'), 0, 'too early');
  h.clock.now += 10 * 60000;
  assert.equal(h.c.dhAgentMorning_('LIVE_'), 1); assert.equal(h.c.dhAgentMorning_('LIVE_'), 0, 'once a day');
  assert.equal(h.sent.length, 1); assert.equal(h.sent[0].chat_id, CHAT);
  assert.match(h.sent[0].text, /Your day<\/b> · 1 person/); assert.ok(!h.sent[0].text.includes('<b>Eve</b>'), 'names are escaped');
  assert.ok(h.sent[0].reply_markup.inline_keyboard.flat().some((b: any) => b.callback_data === 'G|all'));
  h.press('G|all'); assert.match(h.sent.at(-1).text, /Your open leads<\/b> · 3/);
  h.clock.now += 86400000;
  h.c.dhAgentMorning_('LIVE_'); assert.match(h.sent.at(-1).text, /2 people[\s\S]*follow up today/);
});

test('no morning list in the afternoon, or after /morning off', () => {
  const late = harness('2026-12-19T14:00:00+05:30'); late.add('L1');
  assert.equal(late.c.dhAgentMorning_('LIVE_'), 0);
  const h = harness(); h.add('L1');
  assert.equal(h.type('/morning off').status, 'agent_morning_off');
  const before = h.sent.length; assert.equal(h.c.dhAgentMorning_('LIVE_'), 0); assert.equal(h.sent.length, before);
  assert.equal(h.type('/morning on').status, 'agent_morning_on');
});

test('every button fits Telegram\'s 64-byte limit, and a lead without a phone has no WhatsApp button', () => {
  const h = harness(), id = 'lead' + 'a'.repeat(16), key = 'b'.repeat(12);
  for (const status of ['new', 'no answer', 'contacted', 'viewing done', 'deal', 'not interested']) for (const ask of [true, false])
    for (const b of h.c.dhAgentLeadButtons_(id, key, status, { ask, undo: 'new', followUp: '2026-12-20' }).inline_keyboard.flat()) {
      assert.ok(Buffer.byteLength(b.callback_data) <= 64); assert.equal(b.url, undefined);
    }
});

test('a HOT lead with no reply for over 2 weeks loses its fire in /leads and says how old it is', () => {
  const h = harness();
  h.add('OLD', { Date: '2026-11-01T05:00:00.000Z', 'Ai lead priority': 'HOT' }); h.add('NEW', { 'Ai lead priority': 'HOT' });
  h.type('/leads');
  const text = h.sent.at(-1).text;
  assert.match(text, /🔥 <b>Buyer NEW<\/b> · new, waiting since yesterday/);
  assert.match(text, /⌛ <b>Buyer OLD<\/b> · over 2 weeks old, no reply yet \(since 1 Nov\)/);
  assert.doesNotMatch(text, /🔥 <b>Buyer OLD/);
});
