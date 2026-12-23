import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInNewContext } from 'node:vm';

const read = (f: string) => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8');
const source = ['Code.gs', 'Leads.gs', 'OwnerListings.gs', 'OwnerTelegram.gs', 'Agents.gs', 'AgentLeads.gs', 'AgentViewings.gs', 'AgentTelegram.gs', 'AgentReminders.gs'].map(read).join('\n');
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

test('without the new tokens everything stays on the admin bot, and owner or agent bot updates are refused', () => {
  const h = harness({});
  const { reference } = publish(h, submission());
  assert.match(h.mail.at(-1).body, /https:\/\/t\.me\/DwellHuntViewingStagingBot\?start=/);
  assert.throws(() => bot(h, 'owner', msg(OWNER, '/help')), /BOT_NOT_CONFIGURED/);
  assert.throws(() => bot(h, 'admin', msg(OWNER, '/help')), /BOT_NOT_CONFIGURED/);
  const agent = approvedAgent(h);
  assert.equal(h.c.dhAgentTelegramLink_({ session: agent.session }).status, 'unavailable');
  assert.deepEqual({ ...h.c.dhAgentMe_({ session: agent.session }).telegram }, { available: false, connected: false });
  assert.ok(h.sent.every(x => x.bot === 'admin'), reference);
});

test('an Owners bot connection: welcome on the Owners bot, team notice on the admin bot, and forwarded enquiries go to the Owners bot', () => {
  const h = harness();
  const { reference } = publish(h, submission());
  const code = /https:\/\/t\.me\/DwellHuntOwnersBot\?start=([A-Za-z0-9_-]+)/.exec(h.mail.at(-1).body)![1];
  assert.equal(bot(h, 'owner', msg(OWNER, '/start ' + code)).status, 'owner_connected');
  assert.ok(h.messages(OWNER, 'owner').some(m => /Welcome, Nimal/.test(m.text)));
  assert.ok(h.messages(ADMIN, 'admin').some(m => /Owner connected on Telegram<\/b> \(Owners bot\)/.test(m.text)));
  // The owner is unknown to the admin bot now.
  assert.equal(h.c.agentAction(msg(OWNER, '/mylistings')).status, 'stranger_replied');
  assert.equal(bot(h, 'owner', msg(OWNER, '/mylistings')).status, 'owner_listings_shown');
  // A lead on the listing: Forward to owner reaches the Owners bot.
  h.c.dhLead_({ customer_name: 'Ravi Perera', email: 'ravi@example.test', phone: '', enquiry_type: 'general', property: 'x', property_id: reference,
    preferred_date: '', message: 'Is parking included?', consent: true });
  const alert = h.messages(ADMIN, 'admin').filter(m => /Owner listing/.test(m.text)).at(-1);
  const forward = alert.reply_markup.inline_keyboard.flat().find((b: any) => /Forward to owner/.test(b.text));
  assert.equal(h.c.agentAction(press(ADMIN, forward.callback_data)).status, 'lead_forwarded_to_owner');
  const toOwner = h.messages(OWNER, 'owner').at(-1);
  assert.match(toOwner.text, /New enquiry[\s\S]*Ravi/);
  // Its buttons work on the Owners bot only.
  const available = toOwner.reply_markup.inline_keyboard[0][0].callback_data;
  assert.throws(() => h.c.agentAction(press(OWNER, available)), /UNAUTHORIZED/, 'not through the admin bot');
  assert.equal(bot(h, 'owner', press(OWNER, available)).status, 'owner_still_available');
  assert.ok(h.messages(ADMIN, 'admin').some(m => /Owner: still available/.test(m.text)));
  assert.ok(h.sent.filter(x => x.method === 'answerCallbackQuery').at(-1)!.bot === 'owner');
  // Admin commands are not accepted on the Owners bot, even from the team's chat.
  assert.equal(bot(h, 'owner', msg(ADMIN, '/owners')).status, 'stranger_replied');
  // Strangers on the Owners bot get the owners-only greeting, not the buyer one.
  bot(h, 'owner', msg(STRANGER, 'hello'));
  const greeting = h.messages(STRANGER, 'owner').at(-1).text;
  assert.match(greeting, /bot for property owners[\s\S]*Already listed with us/);
  assert.doesNotMatch(greeting, /Looking for a home/);
  h.c.agentAction(msg(STRANGER, 'hello'));
  assert.match(h.messages(STRANGER, 'admin').at(-1).text, /Looking for a home/, 'the admin bot keeps the general greeting');
});

test('/moveowners sends owners still on the admin bot a link to the Owners bot; tapping it moves them', () => {
  const h = harness({ agent: true });
  delete h.store.OWNER_BOT_TOKEN;
  const { reference } = publish(h, submission());
  const oldCode = /https:\/\/t\.me\/DwellHuntViewingStagingBot\?start=([A-Za-z0-9_-]+)/.exec(h.mail.at(-1).body)![1];
  h.c.agentAction(msg(OWNER, '/start ' + oldCode));
  assert.equal(h.c.agentAction(msg(ADMIN, '/moveowners')).status, 'admin_move_unavailable');
  h.store.OWNER_BOT_TOKEN = '100002:OOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOOO';
  assert.equal(h.c.agentAction(msg(ADMIN, '/moveowners')).sent, 1);
  const invite = h.messages(OWNER, 'admin').at(-1).text;
  const code = /https:\/\/t\.me\/DwellHuntOwnersBot\?start=([A-Za-z0-9_-]+)/.exec(invite)![1];
  assert.match(invite, new RegExp(reference));
  // Until they tap it they still reach the team through the admin bot.
  assert.equal(h.c.agentAction(msg(OWNER, 'hello')).status, 'owner_message_forwarded');
  assert.equal(bot(h, 'owner', msg(OWNER, '/start ' + code)).status, 'owner_connected');
  assert.equal(h.c.agentAction(msg(OWNER, 'hello')).status, 'stranger_replied');
  assert.equal(bot(h, 'owner', msg(OWNER, 'hello')).status, 'owner_message_forwarded');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Owner message/);
  assert.equal(h.c.agentAction(msg(ADMIN, '/moveowners')).sent, 0);
});

test('agents connect from the dashboard, get leads with status buttons and listing updates on the Agents bot', () => {
  const h = harness();
  const agent = approvedAgent(h);
  assert.deepEqual({ ...h.c.dhAgentMe_({ session: agent.session }).telegram }, { available: true, connected: false });
  const link = h.c.dhAgentTelegramLink_({ session: agent.session });
  assert.equal(link.status, 'link');
  const code = /^https:\/\/t\.me\/DwellHuntAgentsBot\?start=([A-Za-z0-9_-]+)$/.exec(link.link)![1];
  assert.equal(bot(h, 'agent', msg(STRANGER, '/help')).status, 'stranger_replied');
  assert.equal(bot(h, 'agent', msg(AGENT, '/start ' + code)).status, 'agent_connected');
  assert.equal(bot(h, 'agent', msg(STRANGER, '/start ' + code)).status, 'agent_connect_rejected', 'the link works once');
  assert.ok(h.messages(AGENT, 'agent').some(m => /connected to your DwellHunt agent account/.test(m.text)));
  assert.ok(h.messages(ADMIN, 'admin').some(m => /Agent connected on Telegram/.test(m.text)));
  assert.equal(h.c.dhAgentTelegramLink_({ session: agent.session }).status, 'connected');
  assert.equal(h.c.dhAgentMe_({ session: agent.session }).telegram.connected, true);

  // Listing approved: the agent hears it on the Agents bot.
  const { reference } = publish(h, submission('agent'), agent);
  assert.match(h.messages(AGENT, 'agent').at(-1).text, /approved and live until/);

  // A lead: email as before, plus a Telegram message with buttons that only this agent can press.
  h.c.dhLead_({ customer_name: 'Ravi Perera', email: 'ravi@example.test', phone: '+94771112222', enquiry_type: 'schedule_tour', property: 'x', property_id: reference,
    preferred_date: '2026-12-01', message: 'Can I see it on Saturday?', consent: true });
  assert.ok(h.mail.some(m => m.to === 'kamal@agency.test' && /New enquiry/.test(m.subject)));
  const lead = h.messages(AGENT, 'agent').at(-1);
  assert.match(lead.text, /New enquiry[\s\S]*Ravi Perera[\s\S]*94771112222[\s\S]*Wants a viewing/);
  const contacted = lead.reply_markup.inline_keyboard.flat().find((b: any) => /Contacted/.test(b.text)).callback_data;
  assert.match(contacted, /^G\|lead[0-9a-f]+\|[0-9a-f]+\|c$/);
  assert.throws(() => bot(h, 'agent', press(STRANGER, contacted)), /UNAUTHORIZED/);
  assert.throws(() => h.c.agentAction(press(AGENT, contacted)), /UNAUTHORIZED/, 'G| buttons are not accepted on the admin bot');
  assert.equal(bot(h, 'agent', press(AGENT, contacted)).status, 'agent_lead_contacted');
  const leadRows = h.sheets.DwellHunt_Leads.rows, lc = h.c.DH_LEAD_COLUMNS;
  assert.equal(leadRows.at(-1)[lc.indexOf('Lead Status')], 'contacted');
  assert.equal(bot(h, 'agent', press(AGENT, contacted)).ignored, true);
  assert.equal(h.sent.filter(x => x.method === 'editMessageReplyMarkup').at(-1)!.bot, 'agent');

  // /mylistings and renew on the Agents bot; the team is told it was the agent.
  assert.equal(bot(h, 'agent', msg(AGENT, '/mylistings')).status, 'agent_listings_shown');
  const renew = h.messages(AGENT, 'agent').at(-1).reply_markup.inline_keyboard[0][0].callback_data;
  assert.equal(renew, `M|${reference}|n`);
  assert.throws(() => h.c.agentAction(press(AGENT, renew)), /UNAUTHORIZED/, 'not through the admin bot');
  assert.equal(bot(h, 'agent', press(AGENT, renew)).status, 'owner_renewed');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, new RegExp('Agent ' + agent.id + ' renewed'));

  // Messages to the team and the team's reply.
  assert.equal(bot(h, 'agent', msg(AGENT, 'Please call me about the photos')).status, 'agent_message_forwarded');
  assert.match(h.messages(ADMIN, 'admin').at(-1).text, /Agent message[\s\S]*Please call me/);
  assert.equal(h.c.agentAction(msg(ADMIN, `/agentreply ${agent.id} Sure, calling now`)).status, 'admin_agentreply_sent');
  assert.match(h.messages(AGENT, 'agent').at(-1).text, /Message from DwellHunt[\s\S]*calling now/);
  // Nothing for owners or agents ever went through the admin bot.
  assert.ok(h.sent.filter(x => x.method === 'sendMessage' && x.data.chat_id === AGENT).every(x => x.bot === 'agent'));
});

test('a suspended agent is no longer reachable and their buttons stop working', () => {
  const h = harness();
  const agent = approvedAgent(h);
  const code = /start=([A-Za-z0-9_-]+)$/.exec(h.c.dhAgentTelegramLink_({ session: agent.session }).link)![1];
  bot(h, 'agent', msg(AGENT, '/start ' + code));
  const { reference } = publish(h, submission('agent'), agent);
  const rows = h.sheets.DwellHunt_Agents.rows, cols = h.c.DH_AGENT_COLUMNS;
  h.c.agentAction(press(ADMIN, `A|${agent.id}|${rows[1][cols.indexOf('Review Key')]}|x`));
  assert.equal(h.c.dhAgentChat_(agent.id), '');
  assert.equal(bot(h, 'agent', msg(AGENT, '/mylistings')).status, 'stranger_replied');
  assert.throws(() => bot(h, 'agent', press(AGENT, `M|${reference}|n`)), /UNAUTHORIZED/);
});

test('registerOwnerAndAgentBots points each bot at its own Worker path with its own secret and reports no secrets', () => {
  const h = harness();
  h.store.BOT_WEBHOOK_BASE = 'https://api.example.test/';
  h.store.TELEGRAM_WEBHOOK_SECRET = 'shared-secret';
  const derived = (bot: string) => createHash('sha256').update('shared-secret|' + bot + '-bot').digest('hex');
  h.c.console = { log: () => {} };
  const out = h.c.registerOwnerAndAgentBots();
  const hooks = h.sent.filter(x => x.method === 'setWebhook');
  assert.deepEqual(hooks.map(x => [x.bot, x.data.url, x.data.secret_token]), [
    ['owner', 'https://api.example.test/api/dwellhunt/telegram/owners', derived('owner')],
    ['agent', 'https://api.example.test/api/dwellhunt/telegram/agents', derived('agent')]]);
  assert.equal(out.owner.bot, 'DwellHuntOwnersBot'); assert.equal(out.agent.bot, 'DwellHuntAgentsBot');
  assert.deepEqual([out.owner.setWebhook, out.agent.setWebhook], ['ok', 'ok']);
  assert.doesNotMatch(JSON.stringify(out), /shared-secret|OOOO|GGGG/);
  // Pasted values with a space or a cut-off token are reported by name, without the value.
  h.store.OWNER_BOT_TOKEN = '100002:OOOO OOOO';
  h.store.AGENT_BOT_TOKEN = '100003:GGGG';
  const bad = h.c.registerOwnerAndAgentBots();
  assert.match(bad.owner, /^OWNER_BOT_TOKEN does not look like a BotFather token: .*space or line break inside/);
  assert.match(bad.agent, /^AGENT_BOT_TOKEN does not look like a BotFather token: length 11; part after the colon is 4 characters$/);
  h.store.AGENT_BOT_TOKEN = ' 100003:' + 'G'.repeat(35) + String.fromCharCode(10);
  assert.match(h.c.registerOwnerAndAgentBots().agent, /space or line break at the start or end/);
});

test('emails to owners and agents carry the right bot link: a one-time connect link, or a plain link once connected', () => {
  const h = harness();
  // Owner: the "now live" email has a one-time Owners bot link.
  const { reference } = publish(h, submission());
  const live = h.mail.at(-1);
  assert.match(live.subject, /is now live/);
  const code = /https:\/\/t\.me\/DwellHuntOwnersBot\?start=([A-Za-z0-9_-]+)/.exec(live.body)![1];
  assert.match(live.body, /works once and expires in 7 days/);
  // Not connected yet: the reminder brings a fresh connect link (the old one no longer works).
  const rows = h.sheets.DwellHunt_Owner_Listings.rows, cols = h.c.DH_OWNER_COLUMNS, row = rows.findIndex((r: any[]) => r[cols.indexOf('Reference')] === reference);
  rows[row][cols.indexOf('Expires At')] = new Date(Date.now() + 5 * 86400000).toISOString();
  h.c.dhOwnerMaintenance_();
  const reminder = h.mail.at(-1);
  assert.match(reminder.subject, /ends on/);
  const fresh = /https:\/\/t\.me\/DwellHuntOwnersBot\?start=([A-Za-z0-9_-]+)/.exec(reminder.body)![1];
  assert.notEqual(fresh, code);
  assert.equal(bot(h, 'owner', msg(OWNER, '/start ' + code)).status, 'owner_connect_rejected');
  assert.equal(bot(h, 'owner', msg(OWNER, '/start ' + fresh)).status, 'owner_connected');
  // Connected: the next email has a plain link to the bot, no connect code.
  rows[row][cols.indexOf('Expires At')] = new Date(Date.now() + 86400000).toISOString();
  h.c.dhOwnerMaintenance_();
  const second = h.mail.at(-1);
  assert.match(second.body, /arrive in https:\/\/t\.me\/DwellHuntOwnersBot where you can also renew/);
  assert.doesNotMatch(second.body, /\?start=/);

  // Agent: the approval email has a one-time Agents bot link that connects.
  const agent = approvedAgent(h);
  const approval = h.mail.find(m => /agent account is approved/.test(m.subject))!;
  const agentCode = /https:\/\/t\.me\/DwellHuntAgentsBot\?start=([A-Za-z0-9_-]+)/.exec(approval.body)![1];
  assert.equal(bot(h, 'agent', msg(AGENT, '/start ' + agentCode)).status, 'agent_connected');
  // Their listing goes live: plain link now that they are connected; a lead email too.
  const listing = publish(h, submission('agent'), agent);
  assert.match(h.mail.at(-1).body, /also arrive instantly in https:\/\/t\.me\/DwellHuntAgentsBot/);
  h.c.dhLead_({ customer_name: 'Ravi', email: 'ravi@example.test', phone: '', enquiry_type: 'general', property: 'x', property_id: listing.reference,
    preferred_date: '', message: 'Is it available?', consent: true });
  const leadMail = h.mail.filter(m => m.to === 'kamal@agency.test').at(-1);
  assert.match(leadMail.subject, /New enquiry/);
  assert.match(leadMail.body, /also arrive instantly in https:\/\/t\.me\/DwellHuntAgentsBot/);
});

test('without the Owners and Agents bots, emails keep the admin-bot connect link and add nothing for agents', () => {
  const h = harness({});
  publish(h, submission());
  assert.match(h.mail.at(-1).body, /https:\/\/t\.me\/DwellHuntViewingStagingBot\?start=/);
  approvedAgent(h);
  assert.doesNotMatch(h.mail.find(m => /agent account is approved/.test(m.subject))!.body, /t\.me/);
});
