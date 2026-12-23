import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const read = (f: string) => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8');
const source = ['Code.gs', 'Leads.gs', 'OwnerListings.gs', 'OwnerTelegram.gs', 'Agents.gs', 'AgentTelegram.gs', 'AgentViewings.gs', 'OwnerAvailability.gs', 'ViewingRequests.gs', 'ViewingApproval.gs', 'ViewingConfirm.gs', 'ViewingReminders.gs', 'ViewingFeedback.gs', 'AdminListings.gs'].map(read).join('\n');
const ADMIN = '8394706632', OWNER = '5550001', AGENT = '6660001', STRANGER = '7770002';
const BOT_NAMES: Record<string, string> = { '100001:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'DwellHuntViewingStagingBot', '100002:OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO': 'DwellHuntOwnersBot', '100003:GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG': 'DwellHuntAgentsBot' };
const TOKEN_BOT: Record<string, string> = { '100001:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA': 'admin', '100002:OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO': 'owner', '100003:GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG': 'agent' };

function fakeSheet() {
  const rows: any[][] = [];
  return {
    rows, getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push([...r]); },
    getRange: (row: number, column: number, nr = 1, nc = 1) => ({
      getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(column - 1, column - 1 + nc).map(v => String(v ?? ''))),
      setValue: (v: any) => { rows[row - 1][column - 1] = v; },
    }),
  };
}

/** Production context with the real tg() guard. Every Telegram call records which bot's token sent it. */
function harness(tokens: { owner?: boolean; agent?: boolean } = { owner: true, agent: true }) {
  const store: Record<string, string> = { LIVE_TELEGRAM_ID: ADMIN, LIVE_WEBSITE_URL: 'https://site.example.test/', TELEGRAM_BOT_TOKEN: '100001:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    LIVE_SPREADSHEET_ID: 'test-sheet' };
  if (tokens.owner) store.OWNER_BOT_TOKEN = '100002:OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO';
  if (tokens.agent) store.AGENT_BOT_TOKEN = '100003:GGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGGG';
  const sent: { bot: string; method: string; data: any }[] = [], mail: any[] = [], logs: string[] = [];
  const sheets: Record<string, any> = {};
  let uuid = 0;
  const context: any = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store[k] ?? null, setProperty: (k: string, v: string) => { store[k] = v; },
      deleteProperty: (k: string) => { delete store[k]; } }) },
    MailApp: { sendEmail: (m: any) => { mail.push(m); } },
    Utilities: { formatDate: (d: Date, _tz: string, f: string) => f === 'yyMM' ? '2611' : f === 'H' ? '10' : d.toISOString().slice(0, 10),
      getUuid: () => { uuid++; return `${String(uuid).padStart(8, '0')}-1111-2222-3333-444455556666`; },
      DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_a: string, s: string) => [...createHash('sha256').update(String(s)).digest()].map(b => b > 127 ? b - 256 : b) },
    UrlFetchApp: { fetch: (url: string, opts: any) => {
      const m = /^https:\/\/api\.telegram\.org\/bot([\w:-]+)\/(\w+)$/.exec(url)!;
      assert.ok(m && TOKEN_BOT[m[1]], 'a known bot token');
      sent.push({ bot: TOKEN_BOT[m[1]], method: m[2], data: JSON.parse(opts.payload) });
      const result = m[2] === 'getMe' ? { username: BOT_NAMES[m[1]] } : m[2] === 'getWebhookInfo' ? { url: 'https://w.example.test', pending_update_count: 0 } : {};
      return { getContentText: () => JSON.stringify({ ok: true, result }) };
    } },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) },
  };
  runInNewContext(source, context);
  context.sheet = (name: string, cols: string[]) => { const s = sheets[name] ||= fakeSheet(); if (!s.rows.length) s.rows.push(cols); return s; };
  context.log = (_id: string, code: string) => logs.push(code);
  context.all = () => [];
  context.DH_VIEWING_CONTEXT_ = 'production';
  const messages = (chat: string, bot?: string) => sent.filter(x => x.method === 'sendMessage' && x.data.chat_id === chat && (!bot || x.bot === bot)).map(x => x.data);
  return { c: context, sent, mail, logs, sheets, store, messages };
}

const photo = { url: 'https://res.cloudinary.com/demo/image/upload/p1.jpg' };
const submission = (role = 'owner') => ({ selection: { listingRole: role, listingPurpose: 'rent', propertyCategory: 'apartment' },
  owner: { name: 'Nimal Perera', email: 'nimal@example.test', phone: '+94771234567', preferredContact: 'whatsapp' },
  privateLocation: { district: 'Colombo', city: 'Colombo 05', street: '12 Private Lane', building: '', unit: '' },
  publicListing: { title: '2-Bedroom Apartment for Rent in Colombo 05', purpose: 'rent', category: 'apartment', price: 150000, currency: 'LKR',
    billingPeriod: 'month', location: { district: 'Colombo', city: 'Colombo 05' }, photos: [photo], contact: { via: 'DwellHunt', displayName: 'Private owner' } },
  confirmations: { authorized: true, accurate: true, photoPermission: true }, consent: true, draftId: 'draft-' + role });
const msg = (chat: string, text: string) => ({ message: { message_id: 1, text, chat: { id: Number(chat), type: 'private' }, from: { id: Number(chat), first_name: 'Nimal', is_bot: false } } });
const press = (chat: string, data: string) => ({ callback_query: { id: 'cb', data, from: { id: Number(chat) }, message: { message_id: 9, text: 'original message', chat: { id: Number(chat) } } } });
const bot = (h: any, which: string, update: any) => h.c.dhBotUpdate_({ bot: which, update });

function publish(h: any, payload: any, agent?: any) {
  const { reference } = agent ? h.c.dhAgentListing_({ ...payload, session: agent.session }) : h.c.dhOwnerListing_(payload);
  const rows = h.sheets.DwellHunt_Owner_Listings.rows, cols = h.c.DH_OWNER_COLUMNS;
  const key = rows.find((r: any[]) => r[cols.indexOf('Reference')] === reference)[cols.indexOf('Review Key')];
  h.c.agentAction(press(ADMIN, `O|${reference}|${key}|p`));
  return { reference, key };
}
function approvedAgent(h: any) {
  h.c.dhAgentSignup_({ name: 'Kamal Silva', agency: 'Lanka Homes', email: 'kamal@agency.test', phone: '+94770000009', consent: true });
  const rows = h.sheets.DwellHunt_Agents.rows, cols = h.c.DH_AGENT_COLUMNS, row = rows[1];
  const id = row[cols.indexOf('Agent ID')];
  h.c.agentAction(press(ADMIN, `A|${id}|${row[cols.indexOf('Review Key')]}|a`));
  h.c.dhAgentCode_({ email: 'kamal@agency.test' });
  const code = /code: (\d{6})/.exec(h.mail.at(-1).subject)![1];
  const { session } = h.c.dhAgentVerify_({ email: 'kamal@agency.test', code });
  return { id, session };
}

// Sri Lanka is UTC+05:30. Sunday 29 Nov 2026 18:05 SL = 12:35 UTC; Monday 30 Nov 2026 12:35 SL = 07:05 UTC.
const SUN_1805 = Date.UTC(2026, 10, 29, 12, 35), SUN_1700 = Date.UTC(2026, 10, 29, 11, 30), MON_1235 = Date.UTC(2026, 10, 30, 7, 5);
const WED = Date.UTC(2026, 10, 25, 6, 0); // Wednesday 25 Nov 11:30 SL
function at(h: any, ms: number) {
  h.c.__now = ms;
  // Both Date.now() and new Date() follow the test clock inside the script.
  runInNewContext(`if (!globalThis.__RealDate) { const R = Date; globalThis.__RealDate = R;
    globalThis.Date = class extends R { constructor(...a) { if (a.length) super(...a); else super(globalThis.__now); } static now() { return globalThis.__now; } }; }`, h.c);
}
/** A live owner listing that offers video viewings, its owner connected on the Owners bot. */
let drafts = 0;
function videoListing(h: any, video = true) {
  const s = submission(); (s.publicListing as any).videoViewing = video; s.draftId = 'draft-' + (++drafts);
  const { reference } = publish(h, s);
  const code = /https:\/\/t\.me\/DwellHuntOwnersBot\?start=([A-Za-z0-9_-]+)/.exec(h.mail.at(-1).body)![1];
  bot(h, 'owner', msg(OWNER, '/start ' + code));
  return reference;
}
const link = (m: any) => /\?r=(OL-\d{4}-\d{4})&w=(\d{4}-\d{2}-\d{2})&k=([a-f0-9]{64})/.exec(m.reply_markup.inline_keyboard[0][0].web_app.url)!;
const buttons = (m: any) => m.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
const lastOwner = (h: any) => h.messages(OWNER, 'owner').at(-1);

test('availability stays off in Production until OWNER_AVAILABILITY_LIVE is on', () => {
  const h = harness(); at(h, SUN_1805);
  const ref = videoListing(h);
  assert.equal(h.c.dhAvailTick_().status, 'availability_off');
  h.c.dhAdminCommand_('/times ' + ref);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /switched off in Production/);
  bot(h, 'owner', msg(OWNER, '/times'));
  assert.match(lastOwner(h).text, /not open yet/);
  assert.equal(h.sheets.DwellHunt_Owner_Availability, undefined, 'nothing written');
});

test('Sunday from 18:00 each video-viewing owner gets one link for next week; Monday 12:30 one reminder if they did nothing', () => {
  const h = harness(); h.store.OWNER_AVAILABILITY_LIVE = 'on';
  const ref = videoListing(h);
  at(h, SUN_1700);
  assert.equal(h.c.dhAvailTick_().processed, 0, 'not before 18:00');
  at(h, SUN_1805);
  const before = h.messages(OWNER, 'owner').length;
  assert.equal(h.c.dhAvailTick_().processed, 1);
  assert.equal(h.c.dhAvailTick_().processed, 0, 'only once');
  assert.equal(h.messages(OWNER, 'owner').length, before + 1);
  const invite = lastOwner(h);
  assert.match(invite.text, /Viewing times for next week[\s\S]*Mon 30 Nov to Sun 6 Dec[\s\S]*30-minute video calls, and 1-hour in-person visits for buyers who ask to visit after their video call[\s\S]*you approve every request/);
  const [, r, w] = link(invite);
  assert.deepEqual([r, w], [ref, '2026-11-30']);
  assert.match(invite.reply_markup.inline_keyboard[0][0].web_app.url, /^https:\/\/site\.example\.test\/owner-availability\.html\?r=/, 'opens as a Telegram Mini App');
  assert.deepEqual(buttons(invite), ['🗓 Choose my times', '⏸ Pause this week'], 'no "same as last week" without last week');
  at(h, MON_1235);
  assert.equal(h.c.dhAvailTick_().processed, 1);
  assert.match(lastOwner(h).text, /Reminder: choose your viewing times[\s\S]*Until you choose, buyers cannot book/);
  assert.equal(h.c.dhAvailTick_().processed, 0, 'one reminder only');
});

test('the slot page reads and saves with the link key; bad keys and bad slots are refused', () => {
  const h = harness(); h.store.OWNER_AVAILABILITY_LIVE = 'on'; at(h, SUN_1805);
  const ref = videoListing(h);
  h.c.dhAvailTick_();
  const [, , week, key] = link(lastOwner(h));
  const got = h.c.dhAvailPage_({ reference: ref, week, key, op: 'get' });
  assert.deepEqual([got.ok, got.status, [...got.slots], got.editable, got.lastWeek], [true, 'invited', [], true, 0]);
  assert.throws(() => h.c.dhAvailPage_({ reference: ref, week, key: 'b'.repeat(64), op: 'get' }), /LINK_INVALID/);
  assert.throws(() => h.c.dhAvailPage_({ reference: ref, week: '2026-12-07', key, op: 'get' }), /LINK_INVALID/, 'a key works for its own week only');
  const saved = h.c.dhAvailPage_({ reference: ref, week, key, op: 'save', slots: ['1-1000', '0-0900', '0-0930', '0-0900', '7-0900', '2-2000', '3-0745'] });
  assert.deepEqual([...saved.slots], ['0-0900', '0-0930', '1-1000'], 'sorted, unique, inside 08:00-20:00 on days 0-6');
  assert.match(lastOwner(h).text, /Saved: 3 times \(Mon 2, Tue 1\) for Mon 30 Nov to Sun 6 Dec/);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Owner viewing times<\/b> · OL-\d{4}-\d{4} · Mon 30 Nov to Sun 6 Dec\n✅ 3 times/);
  assert.deepEqual([...h.c.dhAvailPage_({ reference: ref, week, key, op: 'get' }).slots], ['0-0900', '0-0930', '1-1000']);
  // Saved owners get no Monday reminder.
  at(h, MON_1235);
  assert.equal(h.c.dhAvailTick_().processed, 0);
  const paused = h.c.dhAvailPage_({ reference: ref, week, key, op: 'pause' });
  assert.deepEqual([paused.paused, [...paused.slots]], [true, []]);
  assert.throws(() => h.c.dhAvailPage_({ reference: ref, week, key, op: 'same' }), /NO_LAST_WEEK/);
});

test('"Same as last week" and "Pause this week" buttons work only in the owner\'s own chat', () => {
  const h = harness(); h.store.OWNER_AVAILABILITY_LIVE = 'on'; at(h, WED);
  const ref = videoListing(h);
  // Wednesday: /times on the Owners bot sends this week's link.
  assert.equal(bot(h, 'owner', msg(OWNER, '/times')).status, 'availability_link_sent');
  const [, , week, key] = link(lastOwner(h));
  assert.equal(week, '2026-11-23');
  assert.match(lastOwner(h).text, /for this week/);
  h.c.dhAvailPage_({ reference: ref, week, key, op: 'save', slots: ['4-1400', '5-1000'] });
  // Sunday: the link for next week offers "Same as last week".
  at(h, SUN_1805); h.c.dhAvailTick_();
  const invite = lastOwner(h);
  assert.deepEqual(buttons(invite), ['🗓 Choose my times', '🔁 Same as last week', '⏸ Pause this week']);
  const same = invite.reply_markup.inline_keyboard[1][0].callback_data;
  assert.equal(same, `A|${ref}|2026-11-30|s`);
  assert.throws(() => bot(h, 'owner', press(STRANGER, same)), /UNAUTHORIZED/);
  assert.throws(() => h.c.agentAction(press(OWNER, same)), /UNAUTHORIZED/, 'not through the admin bot');
  assert.equal(bot(h, 'owner', press(OWNER, same)).status, 'availability_same');
  assert.match(lastOwner(h).text, /Same as last week: 2 times \(Fri 1, Sat 1\)/);
  const edited = h.sent.filter((x: any) => x.method === 'editMessageReplyMarkup').at(-1)!;
  assert.equal(edited.bot, 'owner');
  assert.deepEqual(edited.data.reply_markup.inline_keyboard.flat().map((b: any) => b.text), ['🗓 Change my times']);
  const [, , nextWeek, nextKey] = link(invite);
  assert.deepEqual([...h.c.dhAvailPage_({ reference: ref, week: nextWeek, key: nextKey, op: 'get' }).slots], ['4-1400', '5-1000']);
  assert.equal(bot(h, 'owner', press(OWNER, `A|${ref}|2026-11-30|p`)).status, 'availability_paused');
  assert.equal(h.c.dhAvailPage_({ reference: ref, week: nextWeek, key: nextKey, op: 'get' }).paused, true);
  // A past week cannot be changed.
  at(h, Date.UTC(2026, 11, 8, 6, 0));
  assert.throws(() => h.c.dhAvailPage_({ reference: ref, week: nextWeek, key: nextKey, op: 'pause' }), /WEEK_PASSED/);
  assert.equal(h.c.dhAvailPage_({ reference: ref, week: nextWeek, key: nextKey, op: 'get' }).editable, false);
});

test('the admin /times command checks the listing and can send next week\'s link', () => {
  const h = harness(); h.store.OWNER_AVAILABILITY_LIVE = 'on'; at(h, WED);
  h.c.dhAdminCommand_('/times OL-2611-0999');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /cannot take viewing times: it must be a live owner listing that offers video viewings/);
  // A listing published before video viewings were for every owner (no flag stored) takes viewing times too.
  const older = videoListing(h, false);
  assert.equal(h.c.dhAdminCommand_('/times ' + older + ' next').status, 'admin_availability_sent');
  const ref = videoListing(h);
  assert.equal(h.c.dhAdminCommand_('/times ' + ref + ' next').status, 'admin_availability_sent');
  assert.equal(link(lastOwner(h))[2], '2026-11-30');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Sent OL-\d{4}-\d{4} the viewing-times link for Mon 30 Nov to Sun 6 Dec/);
  assert.match(h.c.DH_ADMIN_HELP_, /\/times OL-2611-0001/);
});

test('"Plan next week": an old link has the bot send the owner the right week, and never opens that week itself', () => {
  const h = harness(); h.store.OWNER_AVAILABILITY_LIVE = 'on'; at(h, WED);
  const ref = videoListing(h), other = videoListing(h);
  h.c.dhAvailSend_(h.c.dhAvailListing_(other), '2026-11-23', 'manual');
  const otherKey = link(lastOwner(h))[3];
  h.c.dhAvailSend_(h.c.dhAvailListing_(ref), '2026-11-23', 'manual');
  const [, , oldWeek, oldKey] = link(lastOwner(h)), next = '2026-11-30';
  const ask = (extra: any = {}) => h.c.dhAvailPage_({ reference: ref, week: next, key: oldKey, op: 'get', ...extra });
  assert.equal(h.c.dhAvailFinished_(oldWeek), false);
  assert.throws(() => ask(), /LINK_INVALID/, 'not while this week is still being planned');
  at(h, SUN_1700);
  assert.equal(h.c.dhAvailFinished_(oldWeek), true); assert.equal(h.c.dhAvailFinished_(next), false);
  const before = h.messages(OWNER, 'owner').length, reply = ask();
  assert.deepEqual(JSON.parse(JSON.stringify(reply)), { httpStatus: 200, ok: true, status: 'link_sent' }, 'no key, times or title in the reply');
  assert.equal(h.messages(OWNER, 'owner').length, before + 1);
  assert.match(lastOwner(h).text, /Viewing times for next week/);
  const [, r, w, newKey] = link(lastOwner(h));
  assert.deepEqual([r, w], [ref, next]); assert.notEqual(newKey, oldKey);
  assert.throws(() => ask({ key: otherKey }), /LINK_INVALID/, "another listing's key");
  assert.throws(() => ask({ key: 'b'.repeat(64) }), /LINK_INVALID/);
  assert.throws(() => ask({ week: '2026-12-07' }), /LINK_INVALID/, 'only the week being planned');
  for (const op of ['save', 'same', 'pause']) assert.throws(() => ask({ op, slots: ['0-0900'] }), /LINK_INVALID/, op + ' with an old key');
  assert.equal(ask({ key: newKey }).week, next, 'the new link works as usual');
  // The old message's "Same as last week" button no longer saves times nobody can book.
  assert.equal(bot(h, 'owner', press(OWNER, `A|${ref}|${oldWeek}|s`)).ignored, true);
});

// --- Stage 2: buyer video viewing requests ---
/** Wednesday 25 Nov 11:30 SL: an owner with free times on Wednesday 12:00 (too soon), Thursday 09:00 and Friday 14:00 SL. */
function withTimes(h: any) {
  h.store.OWNER_AVAILABILITY_LIVE = 'on'; at(h, WED);
  // Google Meet API stand-in: h.meetOk = false makes it fail.
  const real = h.c.UrlFetchApp.fetch; h.meetCalls = 0; h.meetOk = true;
  h.c.ScriptApp = { getOAuthToken: () => 'dummy-oauth' };
  h.c.UrlFetchApp = { fetch: (url: string, opts: any) => url === 'https://meet.googleapis.com/v2/spaces'
    ? (h.meetCalls++, { getResponseCode: () => h.meetOk ? 200 : 503, getContentText: () => JSON.stringify({ name: 'spaces/x', meetingUri: 'https://meet.google.com/abc-defg-hij' }) })
    : real(url, opts) };
  const ref = videoListing(h);
  bot(h, 'owner', msg(OWNER, '/times'));
  const [, , week, key] = link(lastOwner(h));
  h.c.dhAvailPage_({ reference: ref, week, key, op: 'save', slots: ['2-1200', '3-0900', '4-1400'] });
  return ref;
}
const request = (ref: string, extra: Record<string, any> = {}) => ({ reference: ref, slot: '2026-11-26T03:30:00Z', name: 'Nuwan Fernando', email: 'Nuwan@Example.test',
  whatsapp: '+971 50 123 4567', timezone: 'Asia/Dubai', answers: { timeline: '1-3', occupants: 'family', budget: 'yes' },
  message: 'Is the road wide enough for a van?', rules: true, consent: true, ...extra });

test('free times are the saved ones at least 12 hours away, as UTC; nothing while the feature is off', () => {
  const h = harness();
  const ref = withTimes(h);
  assert.deepEqual([...h.c.dhVrSlotsPublic_({ reference: ref }).slots], ['2026-11-26T03:30:00Z', '2026-11-27T08:30:00Z']);
  assert.throws(() => h.c.dhVrSlotsPublic_({ reference: 'x' }), /INVALID_REQUEST/);
  delete h.store.OWNER_AVAILABILITY_LIVE;
  assert.deepEqual([...h.c.dhVrSlotsPublic_({ reference: ref }).slots], []);
  assert.throws(() => h.c.dhViewingRequest_(request(ref)), /NOT_OPEN/);
});

test('a video viewing request is saved, the buyer is emailed, and the team sees the answers', () => {
  const h = harness();
  const ref = withTimes(h);
  const r = h.c.dhViewingRequest_(request(ref));
  assert.deepEqual([r.ok, r.status, r.booking_id], [true, 'requested', 'VR-2611-0001']);
  const cols = h.c.DH_VR_COLUMNS, row = h.sheets.DwellHunt_Viewing_Requests.rows[1];
  const get = (k: string) => String(row[cols.indexOf(k)]).replace(/^'/, '');
  assert.deepEqual([get('Reference'), get('Slot UTC'), get('Slot Sri Lanka'), get('Email'), get('WhatsApp'), get('Time Zone'), get('Status')],
    [ref, '2026-11-26T03:30:00Z', 'Thu 26 Nov, 09:00 Sri Lanka time', 'nuwan@example.test', '+971501234567', 'Asia/Dubai', 'requested']);
  assert.deepEqual(JSON.parse(get('Answers')), { timeline: '1-3', budget: 'yes', occupants: 'family' });
  assert.match(get('Manage Key'), /^[a-f0-9]{64}$/);
  const mail = h.mail.at(-1);
  assert.equal(mail.to, 'nuwan@example.test');
  assert.match(mail.body, /Requested time: .* your time \(Thu 26 Nov, 09:00 in Sri Lanka\)[\s\S]*answer within 12 hours[\s\S]*Do not record the call[\s\S]*never asks for an advance/);
  assert.match(mail.body, /Cancel or choose another time here: https:\/\/site\.example\.test\/video-viewing\.html#id=VR-2611-0001&k=[a-f0-9]{64}$/m);
  const alert = h.messages(ADMIN, 'admin').at(-1).text;
  assert.match(alert, /Video viewing request<\/b> · VR-2611-0001[\s\S]*Thu 26 Nov, 09:00 Sri Lanka time · buyer in Asia\/Dubai/);
  assert.match(alert, /In 1-3 months\n• A family\n• Price fits the budget/);
  assert.match(alert, /Is the road wide enough for a van\?/);
});

test('requests are checked: answers, rules, free time, one per home, three open at most', () => {
  const h = harness();
  const ref = withTimes(h);
  const fields = (p: any) => { try { h.c.dhViewingRequest_(p); return null; } catch (e: any) { return [e.message, e.fields && Object.keys(e.fields).sort()]; } };
  assert.deepEqual(fields(request(ref, { rules: false, consent: false, whatsapp: '123', answers: { timeline: 'soon' } })),
    ['INVALID_REQUEST', ['budget', 'consent', 'rules', 'timeline', 'whatsapp']]);
  assert.deepEqual(fields(request(ref, { answers: { timeline: 'now', budget: 'yes' } })), ['INVALID_REQUEST', ['occupants']], 'rentals ask who will live there');
  assert.deepEqual(fields(request(ref, { slot: '2026-11-25T06:30:00Z' })), ['SLOT_TAKEN', undefined], 'Wednesday 12:00 is under 12 hours away');
  h.c.dhViewingRequest_(request(ref));
  assert.deepEqual(fields(request(ref, { slot: '2026-11-27T08:30:00Z' })), ['ALREADY_REQUESTED', undefined]);
  // Another buyer may ask for the same time until the owner approves one.
  assert.equal(h.c.dhViewingRequest_(request(ref, { email: 'ravi@example.test' })).booking_id, 'VR-2611-0002');
  const s = h.sheets.DwellHunt_Viewing_Requests, cols = h.c.DH_VR_COLUMNS;
  s.rows[1][cols.indexOf('Status')] = 'approved';
  assert.deepEqual([...h.c.dhVrSlotsPublic_({ reference: ref }).slots], ['2026-11-27T08:30:00Z'], 'an approved time is no longer offered');
});

// --- Stage 3: score and owner approval ---
const ownerAsk = (h: any) => h.messages(OWNER, 'owner').filter((m: any) => /Video viewing request<\/b>/.test(m.text));
const pressOwner = (h: any, m: any, n: number) => bot(h, 'owner', press(OWNER, m.reply_markup.inline_keyboard[0][n].callback_data));

test('the score is a label with reasons, never a bare number, and it only adds up the answers', () => {
  const h = harness();
  const strong = h.c.dhVrScore_({ timeline: 'now', payment: 'cash', budget: 'yes' }, 'We are ready to move next month.');
  assert.deepEqual([strong.score, strong.label], [100, 'Strong buyer']);
  assert.deepEqual([...strong.reasons], ['Within a month', 'Cash / own funds', 'Price fits the budget']);
  assert.deepEqual([h.c.dhVrScore_({ timeline: '3-6', occupants: 'single', budget: 'close' }, '').label,
    h.c.dhVrScore_({ timeline: 'later', occupants: 'sharing', budget: 'no' }, '').label], ['Good buyer', 'Early stage']);
});

test('the owner is asked on the Owners bot with the first name, place, label and an answer-by time, never phone or email', () => {
  const h = harness();
  const ref = withTimes(h);
  h.c.dhViewingRequest_(request(ref));
  const ask = ownerAsk(h).at(-1);
  assert.match(ask.text, /Thu 26 Nov, 09:00 Sri Lanka time[\s\S]*👤 Nuwan, from Dubai[\s\S]*Strong buyer<\/b> \(DwellHunt check: 87\/100\)[\s\S]*• In 1-3 months/);
  assert.match(ask.text, /answer by <b>Wed 25 Nov, 23:30 Sri Lanka time<\/b>/, '12 hours after Wednesday 11:30');
  assert.doesNotMatch(ask.text, /Fernando|example\.test|971|123 4567/);
  assert.deepEqual(ask.reply_markup.inline_keyboard[0].map((b: any) => b.callback_data), ['R|VR-2611-0001|a', 'R|VR-2611-0001|d']);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Strong buyer · 87\/100[\s\S]*must answer by Wed 25 Nov, 23:30/);
  assert.throws(() => bot(h, 'owner', press(STRANGER, 'R|VR-2611-0001|a')), /UNAUTHORIZED/);
  assert.throws(() => h.c.agentAction(press(OWNER, 'R|VR-2611-0001|a')), /UNAUTHORIZED/, 'not through the admin bot');
});

test('two buyers for one time are ranked; accepting one books it and kindly offers the other buyer other times', () => {
  const h = harness();
  const ref = withTimes(h);
  h.c.dhViewingRequest_(request(ref, { message: '', answers: { timeline: 'later', occupants: 'sharing', budget: 'close' } }));
  h.c.dhViewingRequest_(request(ref, { name: 'Ravi', email: 'ravi@example.test' }));
  const [first, second] = ownerAsk(h).slice(-2);
  assert.match(second.text, /👥 2 people asked for this time\. This one is #1/);
  assert.equal(pressOwner(h, first, 0).status, 'vr_accepted', 'the owner may still choose the lower score');
  const rows = h.sheets.DwellHunt_Viewing_Requests.rows, cols = h.c.DH_VR_COLUMNS, status = (n: number) => rows[n][cols.indexOf('Status')];
  assert.deepEqual([status(1), status(2)], ['approved', 'declined']);
  assert.match(rows[2][cols.indexOf('Decision')], /^taken /);
  const toRavi = h.mail.filter((m: any) => m.to === 'ravi@example.test').at(-1);
  assert.match(toRavi.body, /booked by someone else[\s\S]*free at these times:\n- [\s\S]*#owner-listing=OL-/);
  const toNuwan = h.mail.filter((m: any) => m.to === 'nuwan@example.test').at(-1);
  assert.match(toNuwan.subject, /Confirmed: video viewing/);
  assert.ok(h.messages(OWNER, 'owner').some((m: any) => /Accepted: <b>Thu 26 Nov, 09:00 Sri Lanka time<\/b> with Nuwan/.test(m.text)));
  assert.deepEqual([...h.c.dhVrSlotsPublic_({ reference: ref }).slots], ['2026-11-27T08:30:00Z'], 'the accepted time is gone');
  assert.equal(pressOwner(h, second, 0).ignored, true, 'the closed request cannot be accepted any more');
  assert.equal(pressOwner(h, first, 1).ignored, true);
});

test('turning a time down closes the request and offers the buyer the owner\'s other times', () => {
  const h = harness();
  const ref = withTimes(h);
  h.c.dhViewingRequest_(request(ref));
  assert.equal(pressOwner(h, ownerAsk(h).at(-1), 1).status, 'vr_declined');
  assert.match(lastOwner(h).text, /offer Nuwan your other times/);
  const mail = h.mail.at(-1);
  assert.match(mail.body, /The owner cannot do that time\.[\s\S]*free at these times:\n- /);
  assert.match(h.sent.filter((x: any) => x.method === 'editMessageReplyMarkup').at(-1)!.data.reply_markup.inline_keyboard[0][0].text, /turned this time down/);
  // The buyer may ask again, for another time.
  assert.equal(h.c.dhViewingRequest_(request(ref, { slot: '2026-11-27T08:30:00Z' })).status, 'requested');
});

test('requests not answered by their answer-by time are released, and everyone is told', () => {
  const h = harness();
  const ref = withTimes(h);
  h.c.dhViewingRequest_(request(ref));
  assert.equal(h.c.dhVrTick_().processed, 0, 'not yet');
  at(h, WED + 12 * 3600000 + 60000);
  assert.equal(h.c.dhVrTick_().processed, 1);
  assert.equal(h.c.dhVrTick_().processed, 0, 'once');
  assert.match(h.mail.at(-1).body, /could not confirm that time in time/);
  assert.match(lastOwner(h).text, /was not answered in time/);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Video viewing request expired/);
  delete h.store.OWNER_AVAILABILITY_LIVE;
  assert.equal(h.c.dhVrTick_().status, 'availability_off');
});

// --- Stage 4: the video call link ---
const accept = (h: any) => pressOwner(h, ownerAsk(h).at(-1), 0);

test('accepting makes one open Meet link and sends it to the buyer (their time zone, calendar link, rules) and the owner (buttons)', () => {
  const h: any = harness();
  const ref = withTimes(h);
  h.c.dhViewingRequest_(request(ref));
  assert.equal(accept(h).status, 'vr_accepted');
  assert.equal(h.meetCalls, 1);
  const cols = h.c.DH_VR_COLUMNS, row = h.sheets.DwellHunt_Viewing_Requests.rows[1];
  assert.equal(row[cols.indexOf('Meet Link')], 'https://meet.google.com/abc-defg-hij');
  assert.ok(row[cols.indexOf('Confirmed At')]);
  const mail = h.mail.at(-1);
  assert.equal(mail.subject, 'Confirmed: video viewing of 2-Bedroom Apartment for Rent in Colombo 05');
  assert.match(mail.body, /When: .* your time \(Thu 26 Nov, 09:00 in Sri Lanka\) \(30 minutes\)\nJoin the video call: https:\/\/meet\.google\.com\/abc-defg-hij/);
  assert.match(mail.body, /calendar\.google\.com\/calendar\/render\?action=TEMPLATE&text=DwellHunt%20video%20viewing[^\s]*&dates=20261126T033000Z\/20261126T040000Z/);
  assert.match(mail.body, /Do not record the call[\s\S]*never asks for one/);
  assert.match(mail.htmlBody, /href="https:\/\/meet\.google\.com\/abc-defg-hij"/);
  const owner = lastOwner(h);
  assert.match(owner.text, /Video viewing confirmed[\s\S]*Thu 26 Nov, 09:00 Sri Lanka time<\/b> with Nuwan[\s\S]*meet\.google\.com\/abc-defg-hij/);
  assert.deepEqual(owner.reply_markup.inline_keyboard.map((r: any) => r[0].text), ['🎥 Open video call', '📅 Add to Google Calendar']);
  assert.doesNotMatch(owner.text, /example\.test|971/);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Video viewing confirmed<\/b> · VR-2611-0001/);
  // Confirming again sends nothing new.
  const sent = h.mail.length;
  assert.equal(h.c.dhVrConfirm_('VR-2611-0001'), true);
  assert.equal(h.mail.length, sent);
  assert.equal(h.meetCalls, 1);
});

test('if Meet fails the buyer hears it was accepted, the team is warned, and the link is retried', () => {
  const h: any = harness();
  const ref = withTimes(h);
  h.c.dhViewingRequest_(request(ref));
  h.meetOk = false;
  accept(h);
  assert.match(h.mail.at(-1).subject, /Video viewing accepted/);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /No video call link yet<\/b> for VR-2611-0001/);
  assert.ok(h.logs.includes('VR_MEET_FAILED:GOOGLE_503'));
  assert.equal(h.c.dhVrTick_().processed, 0, 'still failing');
  h.meetOk = true;
  assert.equal(h.c.dhVrTick_().processed, 1);
  assert.match(h.mail.at(-1).subject, /^Confirmed: video viewing/);
  assert.equal(h.c.dhVrTick_().processed, 0, 'once');
  // /vrconfirm from the team works the same way.
  assert.equal(h.c.dhAdminCommand_('/vrconfirm VR-2611-0001').status, 'admin_vr_confirmed');
  assert.match(h.c.DH_ADMIN_HELP_, /\/vrconfirm VR-2611-0001/);
});

// --- Stage 5: reminders and cancellations ---
const FRI = '2026-11-27T08:30:00Z'; // Friday 27 Nov 14:00 Sri Lanka time, 12:30 in Dubai
function confirmedFriday(h: any) {
  const ref = withTimes(h);
  h.c.dhViewingRequest_(request(ref, { slot: FRI }));
  accept(h);
  return ref;
}
const manageKey = (h: any) => h.sheets.DwellHunt_Viewing_Requests.rows[1][h.c.DH_VR_COLUMNS.indexOf('Manage Key')];

test('reminders: the buyer at 08:00 their time the day before, the owner at 08:00 on the day with tips, both about 10 minutes before', () => {
  const h: any = harness();
  confirmedFriday(h);
  at(h, Date.UTC(2026, 10, 26, 3, 55)); // Thu 07:55 in Dubai
  assert.equal(h.c.dhVrTick_().processed, 0);
  at(h, Date.UTC(2026, 10, 26, 4, 5)); // Thu 08:05 in Dubai
  assert.equal(h.c.dhVrTick_().processed, 1);
  const reminder = h.mail.at(-1);
  assert.equal(reminder.subject, 'Tomorrow: video viewing of 2-Bedroom Apartment for Rent in Colombo 05');
  assert.match(reminder.body, /Join the video call: https:\/\/meet\.google\.com\/abc-defg-hij[\s\S]*no need to reply: https:\/\/site\.example\.test\/video-viewing\.html#id=VR-2611-0001&k=/);
  assert.equal(h.c.dhVrTick_().processed, 0, 'once');
  at(h, Date.UTC(2026, 10, 27, 2, 35)); // Fri 08:05 Sri Lanka
  assert.equal(h.c.dhVrTick_().processed, 1);
  const tips = lastOwner(h);
  assert.match(tips.text, /Video viewing today at 14:00<\/b> with Nuwan[\s\S]*Charge your phone[\s\S]*Never show the safe, the alarm panel, CCTV screens or keys[\s\S]*end the call if anything feels wrong/);
  assert.deepEqual(tips.reply_markup.inline_keyboard.map((r: any) => r[0].url || r[0].callback_data), ['https://meet.google.com/abc-defg-hij', 'R|VR-2611-0001|x']);
  at(h, Date.UTC(2026, 10, 27, 8, 20)); // 10 minutes before
  assert.equal(h.c.dhVrTick_().processed, 1);
  assert.match(lastOwner(h).text, /starts in about 10 minutes/);
  assert.equal(lastOwner(h).reply_markup.inline_keyboard[0][0].url, 'https://meet.google.com/abc-defg-hij');
  assert.match(h.mail.at(-1).subject, /^Starting soon/);
  assert.equal(h.c.dhVrTick_().processed, 0);
});

test('a confirmation after 08:00 the day before is not followed by a second "tomorrow" email', () => {
  const h: any = harness();
  const ref = withTimes(h); // Wednesday 11:30 SL = 10:00 in Dubai
  h.c.dhViewingRequest_(request(ref)); accept(h); // viewing Thursday 09:00 SL
  const sent = h.mail.length;
  at(h, Date.UTC(2026, 10, 25, 12, 0));
  h.c.dhVrTick_();
  assert.equal(h.mail.length, sent);
});

test('the buyer can cancel with the manage link; the owner is told and the time opens again', () => {
  const h: any = harness();
  const ref = confirmedFriday(h);
  const key = manageKey(h);
  const got = h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'get' });
  assert.deepEqual([got.status, got.slot, got.meet, got.canCancel, got.zone], ['approved', FRI, 'https://meet.google.com/abc-defg-hij', true, 'Asia/Dubai']);
  assert.throws(() => h.c.dhVrManage_({ id: 'VR-2611-0001', key: 'c'.repeat(64), op: 'get' }), /LINK_INVALID/);
  assert.ok(!h.c.dhVrSlotsPublic_({ reference: ref }).slots.includes(FRI));
  const done = h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'cancel' });
  assert.deepEqual([done.status, done.canCancel, done.meet], ['cancelled', false, '']);
  assert.match(lastOwner(h).text, /Nuwan cancelled the video viewing<\/b> on Fri 27 Nov, 14:00 Sri Lanka time\. That time is open again/);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Buyer cancelled a video viewing<\/b> · VR-2611-0001/);
  assert.match(h.mail.at(-1).subject, /^Cancelled: video viewing/);
  assert.ok(h.c.dhVrSlotsPublic_({ reference: ref }).slots.includes(FRI), 'free again');
  assert.throws(() => h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'cancel' }), /CANNOT_CANCEL/);
  // A cancelled viewing gets no reminders.
  at(h, Date.UTC(2026, 10, 27, 2, 35));
  assert.equal(h.c.dhVrTick_().processed, 0);
});

test('"I can\'t make it" asks the owner once more, then cancels and offers the buyer other times', () => {
  const h: any = harness();
  confirmedFriday(h);
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|x')).status, 'vr_cancel_asked');
  const ask = lastOwner(h);
  assert.match(ask.text, /Cancel the video viewing on <b>Fri 27 Nov, 14:00 Sri Lanka time<\/b> with Nuwan\?/);
  assert.deepEqual(ask.reply_markup.inline_keyboard[0].map((b: any) => b.callback_data), ['R|VR-2611-0001|X', 'R|VR-2611-0001|k']);
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|k')).ignored, true);
  assert.throws(() => bot(h, 'owner', press(STRANGER, 'R|VR-2611-0001|X')), /UNAUTHORIZED/);
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|X')).status, 'vr_owner_cancelled');
  assert.match(h.mail.at(-1).body, /Sorry, the owner can no longer make that time[\s\S]*free at these times:\n- /);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Owner cancelled a confirmed video viewing/);
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|X')).ignored, true, 'only once');
});

// --- Stage 6: after the call ---
const AFTER = Date.UTC(2026, 10, 27, 9, 6); // 36 minutes after Friday's 14:00 SL start

test('35 minutes after the start the owner is asked to rate it and the buyer gets a feedback link, once', () => {
  const h: any = harness();
  confirmedFriday(h);
  at(h, Date.UTC(2026, 10, 27, 8, 55)); h.c.dhVrTick_();
  assert.ok(!h.messages(OWNER, 'owner').some((m: any) => /How did the video viewing/.test(m.text)), 'not during the call');
  at(h, AFTER);
  h.c.dhVrTick_();
  const ask = lastOwner(h);
  assert.match(ask.text, /How did the video viewing with Nuwan go\?/);
  assert.deepEqual(ask.reply_markup.inline_keyboard.flat().map((b: any) => b.text), ['👍 Good', '🤔 Moderate', '❓ Not sure', '🚫 Buyer didn\'t join']);
  assert.match(h.mail.at(-1).subject, /^How was your video viewing of/);
  assert.match(h.mail.at(-1).body, /choose your next step[\s\S]*video-viewing\.html#id=VR-2611-0001&k=[\s\S]*book a visit/);
  const asked = h.mail.length;
  h.c.dhVrTick_();
  assert.equal(h.mail.length, asked, 'once');
  // Owner rating.
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|g')).status, 'vr_rated_g');
  const cols = h.c.DH_VR_COLUMNS, row = h.sheets.DwellHunt_Viewing_Requests.rows[1];
  assert.deepEqual([row[cols.indexOf('Owner Rating')], row[cols.indexOf('Status')]], ['Good', 'completed']);
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|m')).ignored, true, 'saved once');
  assert.throws(() => bot(h, 'owner', press(STRANGER, 'R|VR-2611-0001|g')), /UNAUTHORIZED/);
});

test('the owner cannot rate before the viewing; "Buyer didn\'t join" alerts the team with the buyer\'s contact', () => {
  const h: any = harness();
  confirmedFriday(h);
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|g')).ignored, true);
  at(h, AFTER);
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|n')).status, 'vr_rated_n');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Buyer didn't join[\s\S]*buyer did not join\. Check with them: nuwan@example\.test · \+971501234567/);
});

test('buyer feedback is recorded, the owner gets a short summary (praise or what to improve), and the team gets both sides', () => {
  const h: any = harness();
  confirmedFriday(h);
  const key = manageKey(h);
  assert.equal(h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'get' }).canFeedback, false, 'not before the viewing');
  assert.throws(() => h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'feedback', satisfaction: 'good', next: 'visit' }), /NOT_YET/);
  at(h, AFTER);
  assert.equal(h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'get' }).canFeedback, true);
  assert.throws(() => h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'feedback', ticks: ['clear'] }), /INVALID_REQUEST/, 'satisfaction and next step are required');
  const done = h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'feedback', satisfaction: 'good', next: 'visit', ticks: ['clear', 'bogus', 'clear', 'interested'], comment: 'Lovely garden, the owner was very kind' });
  assert.deepEqual([done.status, done.canFeedback, done.feedbackDone], ['completed', false, true]);
  const cols = h.c.DH_VR_COLUMNS, row = h.sheets.DwellHunt_Viewing_Requests.rows[1];
  assert.deepEqual(JSON.parse(row[cols.indexOf('Feedback')]), { satisfaction: 'good', next: 'visit', ticks: ['clear'], missed: false, comment: 'Lovely garden, the owner was very kind' });
  const summary = lastOwner(h).text;
  assert.match(summary, /Feedback on your video viewing[\s\S]*Nuwan would like to visit in person[\s\S]*rated the call: Good[\s\S]*walk slowly through every room/);
  assert.doesNotMatch(summary, /Lovely garden|Well done/, 'no comment word for word; not everything was ticked');
  const team = h.messages(ADMIN, 'admin').at(-1).text;
  assert.match(team, /Buyer feedback<\/b> · VR-2611-0001[\s\S]*Satisfaction: Good[\s\S]*Next step: Book an in-person visit[\s\S]*Lovely garden[\s\S]*Owner rating: not yet[\s\S]*book an in-person visit from their feedback page/);
  assert.throws(() => h.c.dhVrManage_({ id: 'VR-2611-0001', key, op: 'feedback', satisfaction: 'good', next: 'no' }), /ALREADY_SENT/);
});

test('all boxes ticked earns the owner a "well done"; "the call did not happen" is passed on without ticks', () => {
  const h: any = harness();
  const ref = confirmedFriday(h);
  at(h, AFTER);
  h.c.dhVrManage_({ id: 'VR-2611-0001', key: manageKey(h), op: 'feedback', satisfaction: 'great', next: 'thinking', ticks: ['shown', 'clear'] });
  assert.match(lastOwner(h).text, /They found the call clear and complete\. Well done!/);
  assert.doesNotMatch(lastOwner(h).text, /Next time/);
  const h2: any = harness();
  confirmedFriday(h2);
  at(h2, AFTER);
  h2.c.dhVrManage_({ id: 'VR-2611-0001', key: manageKey(h2), op: 'feedback', ticks: ['shown'], missed: true });
  assert.match(lastOwner(h2).text, /says the video call did not happen/);
  assert.deepEqual(JSON.parse(h2.sheets.DwellHunt_Viewing_Requests.rows[1][h2.c.DH_VR_COLUMNS.indexOf('Feedback')]).ticks, []);
  assert.ok(ref);
});

test('a pilot list in OWNER_AVAILABILITY_LIVE opens video viewings for those listings only', () => {
  const h: any = harness(); at(h, SUN_1805);
  const other = videoListing(h), pilot = videoListing(h);
  h.store.OWNER_AVAILABILITY_LIVE = pilot;
  assert.equal(h.c.dhAvailTick_().processed, 1, 'only the pilot listing gets the Sunday link');
  assert.equal(link(lastOwner(h))[1], pilot);
  assert.equal(h.c.dhAvailListing_(other), null);
  h.c.dhAdminCommand_('/times ' + other);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /cannot take viewing times/);
  assert.deepEqual([...h.c.dhVrSlotsPublic_({ reference: other }).slots], []);
  h.store.OWNER_AVAILABILITY_LIVE = 'off';
  assert.equal(h.c.dhAvailTick_().status, 'availability_off');
});

test('/vrcheck runs the reminder, expiry and feedback check once from the admin chat', () => {
  const h: any = harness();
  confirmedFriday(h);
  at(h, Date.UTC(2026, 10, 26, 4, 5));
  assert.equal(h.c.dhAdminCommand_('/vrcheck').status, 'admin_vrcheck');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Video viewing check done: 1 message sent\./);
  assert.match(h.mail.at(-1).subject, /^Tomorrow:/);
  assert.match(h.c.DH_ADMIN_HELP_, /\/vrcheck/);
});

test('/vrdemo sends every remaining step of a confirmed viewing now, then the after-call steps work early', () => {
  const h: any = harness();
  confirmedFriday(h);
  const mails = h.mail.length;
  assert.equal(h.c.dhAdminCommand_('/vrdemo').status, 'admin_vrdemo');
  const subjects = h.mail.slice(mails).map((m: any) => m.subject);
  assert.deepEqual(subjects.map((s: string) => s.split(':')[0].split(' ')[0]), ['Tomorrow', 'Starting', 'How']);
  const owner = h.messages(OWNER, 'owner').map((m: any) => m.text);
  assert.ok(owner.some((t: string) => /Video viewing today at 14:00/.test(t)));
  assert.ok(owner.some((t: string) => /starts in about 10 minutes/.test(t)));
  assert.match(lastOwner(h).text, /How did the video viewing with Nuwan go\?/);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Demo run<\/b> · VR-2611-0001[\s\S]*Buyer: &quot;Tomorrow&quot; reminder[\s\S]*Owner: morning message[\s\S]*Join[\s\S]*How did it go/);
  // Before the viewing time, the rating and feedback now work for this request.
  assert.equal(bot(h, 'owner', press(OWNER, 'R|VR-2611-0001|g')).status, 'vr_rated_g');
  const fb = h.c.dhVrManage_({ id: 'VR-2611-0001', key: manageKey(h), op: 'feedback', satisfaction: 'great', next: 'thinking', ticks: ['shown', 'clear'] });
  assert.equal(fb.feedbackDone, true);
  // Nothing is sent twice: a second demo or the real timed check sends nothing more.
  const after = h.mail.length;
  h.c.dhAdminCommand_('/vrdemo VR-2611-0001');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Every step was already sent|No confirmed video viewing/);
  at(h, Date.UTC(2026, 10, 27, 9, 6)); h.c.dhVrTick_();
  assert.equal(h.mail.length, after);
  assert.match(h.c.DH_ADMIN_HELP_, /\/vrdemo/);
});

test('/deletelisting asks first, then permanently removes the listing, its Owners-bot connection and its times', () => {
  const h: any = harness(); h.store.OWNER_AVAILABILITY_LIVE = 'on'; at(h, WED);
  // The test sheets gain deleteRow (row numbers are 1-based, header is row 1).
  const withDelete = (s: any) => { s.deleteRow = (n: number) => { s.rows.splice(n - 1, 1); }; return s; };
  const keep = videoListing(h), gone = videoListing(h);
  bot(h, 'owner', msg(OWNER, '/times'));
  Object.values(h.sheets).forEach(withDelete);
  const refs = () => h.sheets.DwellHunt_Owner_Listings.rows.slice(1).map((r: any[]) => r[h.c.DH_OWNER_COLUMNS.indexOf('Reference')]);
  assert.equal(h.c.dhAdminCommand_('/deletelisting ' + gone).status, 'admin_delete_asked');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Delete OL-\d{4}-\d{4} permanently\?[\s\S]*cannot be undone[\s\S]*confirm/);
  assert.ok(refs().includes(gone), 'nothing deleted without confirm');
  assert.equal(h.c.dhAdminCommand_('/deletelisting ' + gone + ' confirm').status, 'admin_listing_deleted');
  assert.deepEqual(refs(), [keep]);
  const tgRefs = h.sheets.DwellHunt_Owner_Telegram.rows.slice(1).map((r: any[]) => r[h.c.DH_OWNER_TG_COLUMNS.indexOf('Reference')]);
  assert.ok(!tgRefs.includes(gone) && tgRefs.includes(keep));
  assert.ok(!h.sheets.DwellHunt_Owner_Availability.rows.slice(1).some((r: any[]) => r[0] === gone));
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Deleted OL-\d{4}-\d{4}[\s\S]*1 Telegram connection/);
  assert.equal(h.c.dhAdminCommand_('/deletelisting ' + gone).status, 'admin_not_found');
  assert.match(h.c.DH_ADMIN_HELP_, /\/deletelisting/);
});

// --- In-person visits (1 hour): offered only after a completed video call, from the buyer's feedback page ---
function withVisits(h: any) {
  const ref = withTimes(h);
  bot(h, 'owner', msg(OWNER, '/times'));
  const [, , week, key] = link(lastOwner(h));
  const saved = h.c.dhAvailPage_({ reference: ref, week, key, op: 'save', slots: ['2-1200', '3-0900', '4-1400'],
    visitSlots: ['3-0900', '4-1400', '5-1000', '5-1030', '4-2000'] });
  return { ref, week, key, saved };
}
const FRI_1400 = '2026-11-27T08:30:00Z', THU_0900 = '2026-11-26T03:30:00Z', SAT_1000 = '2026-11-28T04:30:00Z';
const rowOf = (h: any, id: string) => {
  const rows = h.sheets.DwellHunt_Viewing_Requests.rows, cols = h.c.DH_VR_COLUMNS, r = rows.find((x: any[]) => x[0] === id);
  return (k: string) => r[cols.indexOf(k)];
};
/** A video viewing on Thursday 09:00, accepted, held, and the buyer's feedback sent with the given next step. */
function videoDone(h: any, ref: string, next = 'visit') {
  const id = h.c.dhViewingRequest_(request(ref, { slot: THU_0900 })).booking_id;
  bot(h, 'owner', press(OWNER, `R|${id}|a`));
  at(h, Date.UTC(2026, 10, 26, 4, 10)); // Thursday 09:40 Sri Lanka, after the call
  const key = rowOf(h, id)('Manage Key');
  h.c.dhVrManage_({ id, key, op: 'feedback', satisfaction: 'great', next });
  return { id, key };
}

test('owners save 1-hour visits on the same link; visit times are never public and need a video viewing', () => {
  const h: any = harness();
  const { ref, week, key, saved } = withVisits(h);
  assert.deepEqual([...saved.visitSlots], ['3-0900', '4-1400', '5-1000'], 'on the hour, 08:00 to 19:00 starts');
  assert.match(lastOwner(h).text, /Saved: 3 video times \(Wed 1, Thu 1, Fri 1\) and 3 in-person visits \(Thu 1, Fri 1, Sat 1\)/);
  const got = h.c.dhAvailPage_({ reference: ref, week, key, op: 'get' });
  assert.deepEqual([...got.visitSlots], ['3-0900', '4-1400', '5-1000']);
  assert.deepEqual([...h.c.dhVrSlotsPublic_({ reference: ref }).visitSlots], [], 'never on the public listing');
  assert.throws(() => h.c.dhViewingRequest_(request(ref, { kind: 'visit', slot: SAT_1000 })), /VIDEO_FIRST/);
  const older = videoListing(h, false);
  assert.equal(bot(h, 'owner', msg(OWNER, '/times')).status, 'availability_link_sent');
  assert.ok(h.messages(OWNER, 'owner').some((m: any) => m.reply_markup && m.reply_markup.inline_keyboard && m.reply_markup.inline_keyboard[0][0].web_app &&
    link(m)[1] === older), 'every owner listing takes video times, even one sent without the old video box');
});

test('after the video call the buyer books a visit from the feedback page, and the owner is asked', () => {
  const h: any = harness();
  const { ref } = withVisits(h);
  const { id, key } = videoDone(h, ref, 'visit');
  assert.match(h.messages(OWNER, 'owner').filter((m: any) => /Feedback on your video viewing/.test(m.text)).at(-1).text, /would like to visit in person/);
  const page = h.c.dhVrManage_({ id, key, op: 'get' });
  assert.equal(page.canBookVisit, true);
  assert.deepEqual([...page.visitSlots], [FRI_1400, SAT_1000], 'the Thursday 09:00 visit overlaps the video call and is not offered');
  assert.throws(() => h.c.dhVrManage_({ id, key, op: 'visit', slot: '2026-11-28T05:30:00Z' }), /SLOT_TAKEN/);
  const booked = h.c.dhVrManage_({ id, key, op: 'visit', slot: SAT_1000 });
  assert.match(booked.visitId, /^VR-2611-\d{4}$/);
  const v = rowOf(h, booked.visitId);
  assert.deepEqual([v('Kind'), v('Status'), v('Email'), String(v('Slot UTC')).replace(/^'/, '')], ['visit', 'requested', 'nuwan@example.test', SAT_1000]);
  assert.match(v('Message'), /After the video viewing on .* \(VR-2611-0001\), rated Very good/);
  assert.match(h.mail.at(-1).subject, /Visit request received/);
  assert.match(lastOwner(h).text, /In-person visit request<\/b> \(1 hour\)[\s\S]*After the video viewing/);
  assert.throws(() => h.c.dhVrManage_({ id, key, op: 'visit', slot: FRI_1400 }), /ALREADY_REQUESTED/);
  const after = h.c.dhVrManage_({ id, key, op: 'get' });
  assert.deepEqual([after.canBookVisit, after.visitBooked], [false, booked.visitId]);
});

test('"not interested" tells the owner and offers no visit; "still thinking" allows booking for 14 days', () => {
  const h: any = harness();
  const { ref } = withVisits(h);
  const no = videoDone(h, ref, 'no');
  assert.match(lastOwner(h).text, /Nuwan is not taking this home further/);
  assert.equal(h.c.dhVrManage_({ id: no.id, key: no.key, op: 'get' }).canBookVisit, false);
  assert.throws(() => h.c.dhVrManage_({ id: no.id, key: no.key, op: 'visit', slot: SAT_1000 }), /VISIT_NOT_OFFERED/);
  const h2: any = harness();
  const r2 = withVisits(h2).ref;
  const think = videoDone(h2, r2, 'thinking');
  assert.match(lastOwner(h2).text, /Nuwan is still deciding\.<\/b> They can book an in-person visit within 14 days/);
  assert.equal(h2.c.dhVrManage_({ id: think.id, key: think.key, op: 'get' }).canBookVisit, true);
  at(h2, Date.UTC(2026, 11, 11, 4, 0)); // 15 days later
  assert.equal(h2.c.dhVrManage_({ id: think.id, key: think.key, op: 'get' }).canBookVisit, false);
});

test('the feedback form is chased once after 24 hours', () => {
  const h: any = harness();
  const ref = withTimes(h);
  const id = h.c.dhViewingRequest_(request(ref, { slot: THU_0900 })).booking_id;
  bot(h, 'owner', press(OWNER, `R|${id}|a`));
  at(h, Date.UTC(2026, 10, 26, 4, 10)); h.c.dhVrTick_();
  assert.match(h.mail.at(-1).subject, /How was your video viewing/);
  at(h, Date.UTC(2026, 10, 27, 3, 0)); h.c.dhVrTick_();
  assert.ok(!/One minute/.test(h.mail.at(-1).subject), 'not before 24 hours');
  at(h, Date.UTC(2026, 10, 27, 4, 20)); h.c.dhVrTick_();
  assert.match(h.mail.at(-1).subject, /One minute: how was your video viewing/);
  assert.match(h.mail.at(-1).body, /book a visit on the same page/);
  const count = h.mail.length;
  at(h, Date.UTC(2026, 10, 28, 6, 0)); h.c.dhVrTick_();
  assert.equal(h.mail.filter((m: any) => /One minute/.test(m.subject)).length, 1, 'once');
  assert.ok(h.mail.length >= count);
});

test('accepting a visit confirms it without a video link, blocks overlapping video times, and asks the owner for the address', () => {
  const h: any = harness();
  const { ref } = withVisits(h);
  const done = videoDone(h, ref, 'visit');
  const video = h.c.dhViewingRequest_(request(ref, { slot: FRI_1400, email: 'other@example.test' })).booking_id;
  const visit = h.c.dhVrManage_({ id: done.id, key: done.key, op: 'visit', slot: FRI_1400 }).visitId;
  h.meetCalls = 0;
  assert.equal(bot(h, 'owner', press(OWNER, `R|${visit}|a`)).status, 'vr_accepted');
  assert.equal(h.meetCalls, 0, 'no Meet link for a visit');
  const get = rowOf(h, visit);
  assert.equal(get('Status'), 'approved');
  assert.ok(get('Confirmed At'));
  assert.equal(rowOf(h, video)('Status'), 'declined', 'the overlapping video request is turned down kindly');
  assert.ok(!h.c.dhVrSlotsPublic_({ reference: ref }).slots.includes(FRI_1400), 'the video time inside the visit is taken');
  assert.ok(h.mail.some((m: any) => /Confirmed: visit to/.test(m.subject) && /sending the address/.test(m.body)));
  const prompt = lastOwner(h);
  assert.ok(prompt.text.includes('Please reply to this message with the address and directions for Nuwan (' + visit + ')'));
  assert.equal(prompt.reply_markup.force_reply, true);
  const reply = { message: { message_id: 3, text: 'No 12, Lake Road, Colombo 05, opposite the temple. Park at the gate. Call 077 123 4567 or nimal@mail.test',
    chat: { id: Number(OWNER), type: 'private' }, from: { id: Number(OWNER), first_name: 'Nimal', is_bot: false }, reply_to_message: { text: prompt.text } } };
  assert.equal(bot(h, 'owner', reply).status, 'vr_address_sent');
  const mail = h.mail.at(-1);
  assert.match(mail.subject, /Address for your visit/);
  assert.ok(mail.body.includes('No 12, Lake Road, Colombo 05, opposite the temple. Park at the gate. Call [number removed] or [email removed]'));
  assert.doesNotMatch(mail.body, /123 4567|nimal@mail/);
  assert.match(lastOwner(h).text, /Sent to Nuwan/);
  assert.equal(bot(h, 'owner', msg(OWNER, 'Hello team')).status, 'owner_message_forwarded');
  const page = h.c.dhVrManage_({ id: visit, key: get('Manage Key'), op: 'get' });
  assert.equal(page.kind, 'visit');
  assert.match(page.address, /Lake Road/);
  assert.equal(page.meet, '');
});

test('visit reminders carry the address, the owner gets in-person safety tips, and feedback comes 70 minutes after the start', () => {
  const h: any = harness();
  const { ref } = withVisits(h);
  const done = videoDone(h, ref, 'visit');
  const id = h.c.dhVrManage_({ id: done.id, key: done.key, op: 'visit', slot: SAT_1000 }).visitId;
  bot(h, 'owner', press(OWNER, `R|${id}|a`));
  // Friday 08:00 Dubai (04:00 UTC): the buyer's "tomorrow" email, still without an address.
  at(h, Date.UTC(2026, 10, 27, 4, 5)); h.c.dhVrTick_();
  assert.ok(h.mail.some((m: any) => /Tomorrow: visit to/.test(m.subject) && /has not sent the address yet/.test(m.body)));
  // Saturday 08:00 Sri Lanka: the owner's tips; with no address yet the owner is asked again and the team is warned.
  at(h, Date.UTC(2026, 10, 28, 2, 35)); h.c.dhVrTick_();
  const tips = h.messages(OWNER, 'owner').slice(-2);
  assert.match(tips[0].text, /In-person visit today at 10:00[\s\S]*Have someone at home with you/);
  assert.deepEqual(tips[0].reply_markup.inline_keyboard.flat().map((b: any) => b.text), ["❌ I can't make it"]);
  assert.equal(tips[1].reply_markup.force_reply, true);
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /No visit address yet/);
  const before = h.messages(OWNER, 'owner').length;
  at(h, Date.UTC(2026, 10, 28, 4, 20)); h.c.dhVrTick_();
  assert.equal(h.messages(OWNER, 'owner').length, before, 'no "join now" for a visit');
  at(h, Date.UTC(2026, 10, 28, 5, 10)); h.c.dhVrTick_();
  assert.equal(h.messages(OWNER, 'owner').length, before, 'not yet at 40 minutes');
  at(h, Date.UTC(2026, 10, 28, 5, 45)); h.c.dhVrTick_();
  const ask = lastOwner(h);
  assert.match(ask.text, /How did the visit with Nuwan go/);
  assert.ok(ask.reply_markup.inline_keyboard.flat().some((b: any) => /Buyer didn't come/.test(b.text)));
  assert.match(h.mail.at(-1).subject, /How was your visit to/);
});
