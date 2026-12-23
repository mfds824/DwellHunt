import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = ['Code.gs', 'Leads.gs', 'OwnerTelegram.gs', 'Agents.gs', 'AgentLeads.gs', 'AgentViewings.gs', 'AgentTelegram.gs', 'AgentReminders.gs', 'AgentNudges.gs', 'Experiments.gs']
  .map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const MINE = 'AG-2611-0001', OTHER = 'AG-2611-0002', CHAT = '6660001', CHAT2 = '6660002';

/** at = the time in Sri Lanka. */
function harness(at = '2026-12-28T10:00:00+05:30') {
  const clock = { now: Date.parse(at) }, store: Record<string, string> = { AGENT_BOT_TOKEN: 'x', LIVE_TELEGRAM_ID: '1', LIVE_AGENT_NUDGES: 'on 2026-12-28' };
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
  const add = (id: string, v: any = {}) => sheets.Leads.push(row(c.DH_LEAD_COLUMNS, { 'Lead ID': id, 'Property ID': 'OL-2611-0001', Date: '2026-12-28T04:30:00.000Z',
    'Customer Name': 'Buyer ' + id, Phone: "'0771234567", 'Lead Status': 'new', 'Ai lead priority': 'WARM', 'Alert Key': 'k' + id, ...v }));
  const lead = (id: string, name: string) => sheets.Leads.find(r => r[1] === id)![c.DH_LEAD_COLUMNS.indexOf(name)];
  const press = (data: string, chat = CHAT) => c.dhBotUpdate_({ bot: 'agent', update: { callback_query: { id: 'q', data, from: { id: Number(chat) }, message: { message_id: 5, chat: { id: Number(chat) } } } } });
  const type = (text: string, chat = CHAT) => c.dhBotUpdate_({ bot: 'agent', update: { message: { text, chat: { id: Number(chat), type: 'private' }, from: { id: Number(chat) } } } });
  const labels = () => edits.at(-1).reply_markup.inline_keyboard.flat().map((b: any) => b.text);
  const find = (re: RegExp) => edits.at(-1).reply_markup.inline_keyboard.flat().find((b: any) => re.test(b.text))?.callback_data;
  const followUp = (id: string) => (sheets.DwellHunt_Agent_Lead_Notes || []).find(r => r[0] === id)?.[3] ?? '';
  const run = (t: string) => { clock.now = Date.parse(t + ':00+05:30'); const n = sent.length; c.dhAgentNudges_('LIVE_'); return sent.slice(n); };
  return { at: run, c, clock, store, sheets, sent, acks, edits, add, lead, press, type, labels, find, followUp };
}

const D = '2026-12-28T', D2 = '2026-12-29T', D3 = '2026-12-30T';

test('2-1-1: four reminders over three days, each once, with the ready WhatsApp message', () => {
  const h = harness(); h.add('lead1', { Phone: '0771234567' });
  assert.equal(h.at(D + '10:10').length, 0);
  const [one] = h.at(D + '10:16');
  assert.equal(one.chat_id, CHAT); assert.match(one.text, /Buyer lead1 has waited 16 minutes[\s\S]*My flat/);
  const url = one.reply_markup.inline_keyboard[0][0].url;
  assert.equal(decodeURIComponent(url.split('?text=')[1]), 'Hello Buyer, this is AG-2611-0001. Thank you for asking about "My flat" on DwellHunt. When would you like to see it? You can reply here or call me.');
  assert.equal(h.at(D + '10:21').length, 0, 'not twice');
  assert.match(h.at(D + '12:02')[0].text, /has waited 2 hours[\s\S]*Last reminder for today/);
  assert.equal(h.at(D + '18:00').length, 0);
  assert.equal(h.at(D2 + '10:00').length, 0);
  assert.match(h.at(D2 + '14:01')[0].text, /still has no reply/);
  assert.match(h.at(D3 + '17:01')[0].text, /This is the last reminder[\s\S]*Not interested/);
  assert.equal(h.at('2026-12-31T14:01').length, 0); assert.equal(h.sent.length, 4);
});

test('nothing between 8 pm and 8 am, and a missed reminder is not sent late', () => {
  const h = harness(); h.add('lead1', { Date: '2026-12-28T14:20:00.000Z' }); // 7:50 pm
  for (const t of ['20:06', '21:51']) assert.equal(h.at(D + t).length, 0);
  assert.equal(h.at(D2 + '08:05').length, 0); assert.equal(h.at(D2 + '14:05').length, 1);
});

test('any stage, a chosen reminder day, "No reminder" and /nudges off stop them; No answer keeps day 2 and 3', () => {
  for (const op of ['c', 'n', 'v', 'd']) { const h = harness(); h.add('lead1'); h.at(D + '10:16'); h.press('G|lead1|klead1|' + op); assert.equal(h.at(D + '12:05').length + h.at(D2 + '14:05').length, 0, op); }
  const h = harness(); h.add('lead1'); h.at(D + '10:16'); h.press('G|lead1|klead1|x');
  assert.equal(h.at(D + '12:05').length, 0, 'just tried'); assert.match(h.at(D2 + '14:05')[0].text, /Try Buyer lead1 again/);
  h.press('G|lead1|klead1|t0'); assert.equal(h.at(D3 + '17:05').length, 0, 'No reminder');
  const k = harness(); k.add('lead1'); k.at(D + '10:16'); k.press('G|lead1|klead1|x'); k.press('G|lead1|klead1|t3'); assert.equal(k.at(D2 + '14:05').length, 0, 'own day');
  const o = harness(); o.add('lead1'); o.type('/nudges off'); assert.match(o.sent.at(-1).text, /are off/); assert.equal(o.at(D + '10:16').length, 0);
  o.type('/nudges on'); assert.equal(o.at(D + '10:21').length, 1);
});

test('off by default, only leads from the first day, only the agent who owns the lead', () => {
  for (const v of ['', 'yes', 'on', 'test 28-12-2026']) { const h = harness(); h.store.LIVE_AGENT_NUDGES = v; h.add('lead1'); assert.equal(h.at(D + '10:16').length, 0); assert.equal(h.sheets.DwellHunt_Agent_Nudges, undefined); }
  const h = harness(); h.store.LIVE_AGENT_NUDGES = 'on 2026-12-29'; h.add('lead1'); assert.equal(h.at(D + '10:16').length, 0);
  const k = harness(); k.add('lead1', { 'Property ID': 'OL-2611-0002' }); assert.deepEqual(k.at(D + '10:16').map((m: any) => m.chat_id), [CHAT2]);
  const g = harness(); g.add('lead1', { 'Redacted At': 'x' }); g.add('lead2', { 'Lead Status': 'spam' }); assert.equal(g.at(D + '10:16').length, 0);
});

test('several leads due together arrive as one message whose names open the lead', () => {
  const h = harness(); h.add('lead1'); h.add('lead2'); h.add('lead3', { 'Lead Status': 'contacted' });
  const out = h.at(D + '10:16'); assert.equal(out.length, 1); assert.match(out[0].text, /2 buyers are waiting/);
  assert.deepEqual([...out[0].reply_markup.inline_keyboard.flat()].map((b: any) => b.callback_data), ['G|lead1|klead1|o', 'G|lead2|klead2|o']);
});

test('split test: half get nothing extra, the version never changes, and our own tests always get reminders', () => {
  const h = harness(); h.store.LIVE_AGENT_NUDGES = 'test 2026-12-28';
  h.add('leada2'); h.add('leada3'); h.add('leada4', { Test: 'yes' }); h.at(D + '10:16');
  const v = () => [...h.sheets.DwellHunt_Agent_Nudges.slice(1)].map(r => r[0] + r[2]);
  assert.deepEqual(v(), ['leada2A', 'leada3B', 'leada4T']);
  assert.match(h.sent.at(-1).text, /^⏰ <b>2 buyers/); assert.doesNotMatch(h.sent.at(-1).text, /leada2/);
  h.store.LIVE_AGENT_NUDGES = 'on 2026-12-28'; h.at(D + '12:05'); assert.deepEqual(v(), ['leada2A', 'leada3B', 'leada4T']); assert.doesNotMatch(h.sent.at(-1).text, /leada2/);
});

test('the result: no winner until enough leads are 28 days old, one person counts once, tests are left out', () => {
  const run = (n: number, quickB: number, wonB = 20) => {
    const h = harness('2027-03-01T10:00:00+05:30'), rows: any[] = [], saved: any[] = [], c = h.c;
    const put = (id: string, version: string, i: number, quick: boolean, won: boolean, x: any = {}) => {
      const v: any = { 'Lead ID': id, Date: '2026-12-28T04:30:00.000Z', Email: id + '@example.test', 'Lead Status': 'contacted', 'Status Updated At': quick ? '2026-12-28T05:30:00.000Z' : '', 'Success At': won ? '2027-01-02T05:30:00.000Z' : '', ...x };
      rows.push([...c.DH_LEAD_COLUMNS].map((k: string) => v[k] ?? '')); saved.push([id, MINE, version, '0', '', '']); };
    for (let i = 0; i < n; i++) { put('a' + i, 'A', i, i % 100 < 50, i % 100 < 20); put('b' + i, 'B', i, i % 100 < quickB, i % 100 < wonB); }
    put('again', 'B', 0, true, true, { Email: 'b0@example.test' }); put('own', 'B', 0, true, true, { Test: 'yes' });
    return c.dhNudgeResult_(rows, saved, h.clock.now);
  };
  assert.equal(run(40, 90).verdict, 'early'); assert.equal(run(40, 90).B.all, 40);
  assert.equal(run(100, 80).need, 93);
  assert.equal(run(100, 80).verdict, 'better'); assert.equal(run(100, 52).verdict, 'same'); assert.equal(run(100, 20).verdict, 'worse');
  assert.equal(run(100, 80, 2).verdict, 'worse', 'faster marks but fewer viewings is not a win');
});

test('the ready message drops a past day, keeps a coming one, and is not used once they have spoken', () => {
  const h = harness(), text = (v: any) => { h.sheets.Leads.length = 1; h.add('l', v); return h.c.dhAgentWaText_({ id: MINE, name: 'Kasun', agency: 'Parakrama' }, h.c.dhLeadRows_(h.c.dhLeadSheet_())[0]); };
  assert.match(text({ 'Preferred Date': '2026-12-30', 'Preferred Time': '10:00 am' }), /this is Kasun from Parakrama[\s\S]*You asked for .*30.*10:00 am\. Does that still suit you/);
  assert.match(text({ 'Preferred Date': '2026-12-20' }), /When would you like to see it/);
  assert.match(text({ 'Customer Type': 'video_viewing' }), /show it to you on a video call/);
  assert.equal(text({ 'Lead Status': 'contacted' }), '');
});
