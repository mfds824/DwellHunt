/* DwellHunt owner Telegram (Phase A3). Verified owners connect with a one-time link (t.me/<bot>?start=<code>, 7 days).
 * DwellHunt stays in the middle: the team forwards screened enquiries and viewing requests with admin commands, the
 * owner answers with buttons or by typing, and everything the owner types goes to the team, never to a buyer.
 * Owners never see the team's Telegram ID. Anyone else who messages the bot gets a short friendly reply.
 * Sending rule: in Production tg() only allows the admin chat, or DH_TG_VERIFIED_CHAT_ for one send that this file
 * has just verified (a connected owner's chat, or the private chat that is talking to the bot right now). */
var DH_TG_VERIFIED_CHAT_ = '';
var DH_OWNER_TG_SHEET = 'DwellHunt_Owner_Telegram';
// Bot: which bot the owner connected on ('owner', or blank / 'admin' for owners connected before the Owners bot).
var DH_OWNER_TG_COLUMNS = ['Reference', 'Connect Code', 'Code Expires', 'Chat ID', 'Telegram Name', 'Connected At', 'Status', 'Last Message At', 'Bot'];
var DH_WHATSAPP_URL = 'https://wa.me/94770153678';

/* Three bots. admin (TELEGRAM_BOT_TOKEN) is the team's private chat for every alert and admin command; owner
 * (OWNER_BOT_TOKEN) talks only to private owners; agent (AGENT_BOT_TOKEN, AgentTelegram.gs) talks only to agents.
 * Until a bot's token is set, its audience keeps using the admin bot exactly as before. tg() in Code.gs sends with the
 * token of DH_TG_BOT_, which an owner or agent bot update sets for its whole run (dhBotUpdate_); sends to the team
 * always switch back to the admin bot (dhAdminSend_). */
var DH_TG_BOT_ = 'admin';
var DH_TG_BOT_TOKENS = { admin: 'TELEGRAM_BOT_TOKEN', owner: 'OWNER_BOT_TOKEN', agent: 'AGENT_BOT_TOKEN' };
function dhTgTokenName_() { return DH_TG_BOT_TOKENS[DH_TG_BOT_] || 'TELEGRAM_BOT_TOKEN'; }
/** The bot that serves 'owner' or 'agent': its own once its token is set, otherwise the admin bot. */
function dhBotFor_(audience) { return (audience === 'owner' || audience === 'agent') && cfg(DH_TG_BOT_TOKENS[audience], '') ? audience : 'admin'; }
function dhWithBot_(bot, fn) {
  const was = DH_TG_BOT_;
  DH_TG_BOT_ = DH_TG_BOT_TOKENS[bot] ? bot : 'admin';
  try { return fn(); } finally { DH_TG_BOT_ = was; }
}
/** Gateway action "telegram_bot": { bot: 'owner' | 'agent', update }. The Worker sets bot from the webhook path after
 * checking that bot's own secret, never from the update. Admin bot updates keep using action "telegram" (agentAction). */
function dhBotUpdate_(p) {
  const bot = p && p.bot, update = (p && p.update) || {};
  if ((bot !== 'owner' && bot !== 'agent') || dhBotFor_(bot) !== bot) fail('BOT_NOT_CONFIGURED', 404);
  return dhWithBot_(bot, () => {
    if (update.message && !update.callback_query) return bot === 'owner' ? dhTelegramMessage_(update.message) : dhAgentTgMessage_(update.message);
    const q = update.callback_query, data = String((q && q.data) || '');
    if (!q) return { ignored: true };
    if (data.indexOf('M|') === 0) return dhOwnerTgAction_(q);
    if (bot === 'owner' && data.indexOf('A|') === 0) return dhAvailTgAction_(q);
    if (bot === 'owner' && data.indexOf('R|') === 0) return dhVrOwnerAction_(q);
    if (bot === 'agent' && data.indexOf('G|') === 0) return dhAgentLeadAction_(q);
    fail('UNAUTHORIZED_AGENT', 403);
  });
}
/** Run once from the Apps Script editor after setting OWNER_BOT_TOKEN / AGENT_BOT_TOKEN and their webhook secrets.
 * Points each bot at its Worker path and reports the bot names and webhook state; it never returns a token or secret. */
function registerOwnerAndAgentBots() {
  // The Production Worker, unless BOT_WEBHOOK_BASE says otherwise.
  const base = String(cfg('BOT_WEBHOOK_BASE', 'https://dwellhunt-viewing-api-production.countdracula-11537.workers.dev')).trim().replace(/\/+$/, '');
  const out = {};
  // Each bot's webhook secret is derived from TELEGRAM_WEBHOOK_SECRET exactly as the Worker derives it (worker.ts botWebhookSecret).
  const shared = String(cfg('TELEGRAM_WEBHOOK_SECRET', ''));
  [['owner', 'owners'], ['agent', 'agents']].forEach(([bot, path]) => {
    const tokenName = DH_TG_BOT_TOKENS[bot], token = String(cfg(tokenName, '')), secret = shared ? hash(shared + '|' + bot + '-bot') : '';
    // Shape checks only: values are never logged.
    if (!token) { out[bot] = tokenName + ' is not set'; return; }
    if (!/^\d{5,15}:[A-Za-z0-9_-]{30,60}$/.test(token)) {
      // Describe what is off without showing the value.
      const t = token, colon = t.indexOf(':'), tail = colon >= 0 ? t.slice(colon + 1) : '';
      out[bot] = tokenName + ' does not look like a BotFather token: ' + [
        'length ' + t.length,
        /^\s|\s$/.test(t) ? 'space or line break at the start or end' : '',
        /\s/.test(t.trim()) ? 'space or line break inside' : '',
        colon < 0 ? 'no colon' : (t.split(':').length > 2 ? 'more than one colon' : ''),
        colon >= 0 && !/^\d+$/.test(t.slice(0, colon).trim()) ? 'the part before the colon is not all digits' : '',
        colon >= 0 && /[^A-Za-z0-9_-]/.test(tail.trim()) ? 'the part after the colon has other characters' : '',
        colon >= 0 ? 'part after the colon is ' + tail.trim().length + ' characters' : '',
      ].filter(Boolean).join('; ');
      return;
    }
    if (!secret) { out[bot] = 'TELEGRAM_WEBHOOK_SECRET is not set'; return; }
    // Telegram's own error text is reported; it never contains the token.
    const call = (method, data) => {
      try {
        const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, { method: 'post', contentType: 'application/json', payload: JSON.stringify(data), muteHttpExceptions: true });
        return JSON.parse(r.getContentText());
      } catch (e) { return { ok: false, description: 'could not reach Telegram' }; }
    };
    const me = call('getMe', {});
    if (!me.ok) { out[bot] = 'Telegram refused ' + tokenName + ': ' + (me.description || 'unknown error'); return; }
    const set = call('setWebhook', { url: base + '/api/dwellhunt/telegram/' + path, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: true });
    PropertiesService.getScriptProperties().setProperty(bot.toUpperCase() + '_BOT_USERNAME_FROM_TOKEN', me.result.username);
    const info = call('getWebhookInfo', {}).result || {};
    out[bot] = { bot: me.result.username, setWebhook: set.ok ? 'ok' : (set.description || 'failed'), webhook: info.url || '', pending: info.pending_update_count || 0, lastError: info.last_error_message || '' };
  });
  console.log(JSON.stringify(out));
  return out;
}

/** Opens DwellHunt_Owner_Telegram, adding the Bot column to a sheet made before the Owners bot. */
function dhOwnerTgSheet_() {
  const older = DH_OWNER_TG_COLUMNS.slice(0, -1);
  try {
    const existing = SpreadsheetApp.openById(cfg('SPREADSHEET_ID')).getSheetByName(DH_OWNER_TG_SHEET);
    if (existing && existing.getLastColumn() === older.length &&
        JSON.stringify(existing.getRange(1, 1, 1, older.length).getDisplayValues()[0]) === JSON.stringify(older))
      existing.getRange(1, older.length + 1).setValue('Bot');
  } catch (e) { /* the header check in sheet() below still reports a real mismatch */ }
  return sheet(DH_OWNER_TG_SHEET, DH_OWNER_TG_COLUMNS);
}
function dhOwnerTgCol_(name) { return DH_OWNER_TG_COLUMNS.indexOf(name); }
function dhOwnerTgRows_(s) {
  return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, DH_OWNER_TG_COLUMNS.length).getDisplayValues().map(r => r.map(v => String(v).replace(/^'/, ''))) : [];
}
/** The username of the bot whose token this script uses, asked from Telegram once and then remembered. */
// The token decides the bot, so no saved name can point owners at a different bot.
function dhBotUsername_(bot) {
  bot = DH_TG_BOT_TOKENS[bot] ? bot : 'admin';
  const props = PropertiesService.getScriptProperties();
  const name = bot === 'admin' ? 'TELEGRAM_BOT_USERNAME_FROM_TOKEN' : bot.toUpperCase() + '_BOT_USERNAME_FROM_TOKEN';
  const cached = props.getProperty(name);
  if (cached) return cached;
  const me = dhWithBot_(bot, () => tg('getMe', {}));
  if (!me || !/^[A-Za-z0-9_]{5,32}$/.test(me.username || '')) throw new Error('TELEGRAM_FAILED');
  props.setProperty(name, me.username);
  return me.username;
}

/** Sends to one chat that the caller has verified; the permission lasts for this single call only. */
/** bot (optional) sends through that bot instead of the one handling the current update. */
function dhTgSendVerified_(chatId, text, markup, bot) {
  if (bot) return dhWithBot_(bot, () => dhTgSendVerified_(chatId, text, markup));
  if (dhTelegramDisabled_()) { log('', 'DEV_OWNER_TELEGRAM_SKIPPED'); return false; }
  DH_TG_VERIFIED_CHAT_ = String(chatId);
  try {
    const data = { chat_id: String(chatId), text: String(text).slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true };
    if (markup) data.reply_markup = markup;
    tg('sendMessage', data); return true;
  } catch (e) { log('', 'OWNER_TG_SEND_FAILED'); return false; }
  finally { DH_TG_VERIFIED_CHAT_ = ''; }
}
function dhAdminSend_(text, markup) {
  if (dhTelegramDisabled_()) return;
  dhWithBot_('admin', () => {
    try { const data = { chat_id: dhLeadChat_(), text: String(text).slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true }; if (markup) data.reply_markup = markup; tg('sendMessage', data); }
    catch (e) { log('', 'ADMIN_TG_SEND_FAILED'); }
  });
}

/** New one-time connect link for a listing (replaces any unused link). Returns '' if the owner is already connected. */
function dhOwnerConnectLink_(reference, force) {
  const s = dhOwnerTgSheet_(), col = dhOwnerTgCol_, rows = dhOwnerTgRows_(s);
  const index = rows.findIndex(r => r[col('Reference')] === reference);
  if (index >= 0 && rows[index][col('Status')] === 'connected' && !force) return '';
  const code = 'c' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  const expires = new Date(Date.now() + 7 * 86400000).toISOString();
  if (index < 0) s.appendRow([reference, code, expires, '', '', '', 'link sent', '', ''].map(safeCell));
  else {
    const row = index + 2;
    s.getRange(row, col('Connect Code') + 1).setValue(code);
    s.getRange(row, col('Code Expires') + 1).setValue(expires);
    if (rows[index][col('Status')] !== 'connected') s.getRange(row, col('Status') + 1).setValue('link sent');
  }
  return 'https://t.me/' + dhBotUsername_(dhBotFor_('owner')) + '?start=' + code;
}

/** Who to message about a listing: { chat, bot, agent } for its connected owner (on the bot they connected on) or,
 * for an agent's listing, the agent's chat on the Agents bot. null when nobody is connected. */
function dhListingContact_(reference) {
  const oc = dhOwnerCol_, listing = dhOwnerRows_(dhOwnerSheet_()).find(x => x[oc('Reference')] === reference);
  if (listing && listing[oc('Agent ID')]) {
    const chat = typeof dhAgentChat_ === 'function' ? dhAgentChat_(listing[oc('Agent ID')]) : '';
    return chat ? { chat, bot: 'agent', agent: listing[oc('Agent ID')] } : null;
  }
  const col = dhOwnerTgCol_;
  const r = dhOwnerTgRows_(dhOwnerTgSheet_()).find(x => x[col('Reference')] === reference && x[col('Status')] === 'connected' && x[col('Chat ID')]);
  return r ? { chat: r[col('Chat ID')], bot: r[col('Bot')] === 'owner' ? 'owner' : 'admin', agent: '' } : null;
}
function dhBotLink_(bot) { return 'https://t.me/' + dhBotUsername_(bot); }
/** The Telegram paragraph for an email about a listing: a one-time connect link to the Owners bot (or, for an agent's
 * listing, the Agents bot) for someone not connected yet, or a plain link to their bot. link = a connect link the caller
 * has just made (it is not replaced). '' when Telegram does not apply. */
function dhListingTelegramLine_(reference, link) {
  try {
    const oc = dhOwnerCol_, r = dhOwnerRows_(dhOwnerSheet_()).find(x => x[oc('Reference')] === reference);
    if (!r) return '';
    if (r[oc('Agent ID')]) return typeof dhAgentTelegramEmailLine_ === 'function' ? dhAgentTelegramEmailLine_(r[oc('Agent ID')]) : '';
    const contact = dhListingContact_(reference);
    if (contact) return contact.bot === 'owner' ? 'On Telegram: enquiries, viewing requests and reminders for this listing arrive in ' + dhBotLink_('owner') + ' where you can also renew it or mark it rented / sold.' : '';
    if (['published', 'expired'].indexOf(r[oc('Status')]) < 0) return '';
    const connect = link || dhOwnerConnectLink_(reference);
    return connect ? 'Get enquiries, viewing requests and reminders straight to your phone on Telegram, with buttons to renew or close the listing: open this link and press Start.\n' +
      connect + '\nThe link works once and expires in 7 days. Please do not share it.' : '';
  } catch (e) { log(reference, 'TELEGRAM_EMAIL_LINE_FAILED'); return ''; }
}
/** The connected chat for a listing, or ''. */
function dhOwnerChat_(reference) { const c = dhListingContact_(reference); return c ? c.chat : ''; }
/** Message a listing's owner (or agent) on Telegram if they are connected. */
function dhOwnerNotify_(reference, text, markup) {
  try { const c = dhListingContact_(reference); return c ? dhTgSendVerified_(c.chat, text, markup, c.bot) : false; }
  catch (e) { log(reference, 'OWNER_NOTIFY_FAILED'); return false; }
}
function dhOwnerOwnerButtons_(reference, status) {
  const b = (text, op) => ({ text, callback_data: 'M|' + reference + '|' + op });
  return status === 'published' || status === 'expired' ? { inline_keyboard: [[b('🔁 Renew 1 month', 'n'), b('🏁 Rented / sold', 'x')]] } : undefined;
}
function dhOwnerListingRow_(reference) {
  const col = dhOwnerCol_, r = dhOwnerRows_(dhOwnerSheet_()).find(x => x[col('Reference')] === reference);
  if (!r) return null;
  let pub = {}; try { pub = JSON.parse(r[col('Public Listing')]); } catch (e) { pub = { title: r[col('Title')] }; }
  return { reference, status: r[col('Status')], expires: r[col('Expires At')], key: r[col('Review Key')], title: pub.title || r[col('Title')], pub };
}
function dhOwnerWelcome_(name, listings) {
  const h = dhLeadHtml_;
  return ['👋 <b>Welcome' + (name ? ', ' + h(name) : '') + '!</b>', '',
    'You are now connected to DwellHunt for:', listings.map(l => '🏠 ' + h(l.title) + ' (' + h(l.reference) + ')').join('\n'), '',
    '<b>How it works</b>',
    '📩 When a buyer or tenant enquires, DwellHunt checks them first, then sends the enquiry here.',
    '📅 Viewing requests come with buttons: ✅ Accept, 🕑 Suggest another time or ❌ Decline.',
    '💬 To reply to DwellHunt, just type a message here.',
    '📋 /mylistings shows your listings, when they end, and buttons to renew or mark them rented or sold.',
    '🗓 /times lets you choose when you can show your home on a video call. Buyers view by video first, then may ask to visit.',
    '❓ /help shows this message again.', '',
    '🔒 Your phone number stays private. Buyers never see it.'].join('\n');
}
/** First reply on the Owners bot to someone not yet connected: it is only for property owners. */
function dhOwnerBotStrangerReply_() {
  const site = cfg('WEBSITE_URL', 'https://mfds824.github.io/DwellHunt/').replace(/\/?$/, '/');
  return ['👋 Hi! This is the DwellHunt bot for property owners.', '',
    '🔗 <b>Already listed with us?</b> Open the Telegram link in your “Your listing is now live” email and press Start. This chat is then linked to your listing, and enquiries, viewing requests and renewal reminders arrive here.', '',
    '🏠 <b>Not listed yet?</b> Listing is free, and DwellHunt checks every enquiry before it reaches you: ' + site, '',
    '💬 Lost your link or need help? Message our team on WhatsApp: ' + DH_WHATSAPP_URL].join('\n');
}
function dhStrangerReply_() {
  const site = cfg('WEBSITE_URL', 'https://mfds824.github.io/DwellHunt/').replace(/\/?$/, '/');
  return ['👋 Hi! This is the DwellHunt assistant.', '',
    '🏠 Looking for a home? Browse verified listings at ' + site, '📝 Want to list your property? It is free: ' + site,
    '💬 For anything else, message our team on WhatsApp: ' + DH_WHATSAPP_URL, '',
    'Already listed with us? Open the Telegram link from your “listing is now live” email to connect.'].join('\n');
}

/** Entry point for text messages sent to the bot. */
function dhTelegramMessage_(m) {
  if (!m || !m.chat || m.chat.type !== 'private' || (m.from && m.from.is_bot)) return { ignored: true };
  const chat = String(m.chat.id), text = typeof m.text === 'string' ? m.text.trim().slice(0, 2000) : '';
  const start = /^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{8,64})$/.exec(text);
  if (start) return dhOwnerConnect_(chat, start[1], m.from || {});
  if (DH_TG_BOT_ === 'admin' && chat === String(dhLeadChat_()) && (!m.from || String(m.from.id) === chat)) return dhAdminCommand_(text);
  const col = dhOwnerTgCol_, here = DH_TG_BOT_ === 'owner' ? 'owner' : 'admin';
  const mine = dhOwnerTgRows_(dhOwnerTgSheet_()).filter(r => r[col('Chat ID')] === chat && r[col('Status')] === 'connected' && (r[col('Bot')] === 'owner' ? 'owner' : 'admin') === here)
    .map(r => dhOwnerListingRow_(r[col('Reference')])).filter(Boolean);
  if (!mine.length) { dhTgSendVerified_(chat, DH_TG_BOT_ === 'owner' ? dhOwnerBotStrangerReply_() : dhStrangerReply_()); return { status: 'stranger_replied' }; }
  const h = dhLeadHtml_;
  if (/^\/(start|help)\b/.test(text)) { dhTgSendVerified_(chat, dhOwnerWelcome_('', mine)); return { status: 'owner_help' }; }
  if (/^\/mylistings\b/.test(text)) {
    mine.forEach(l => {
      const live = l.status === 'published' ? '🟢 Live until ' + h(dhOwnerDateText_(l.expires)) : l.status === 'expired' ? '⌛ Ended' : '⚪ ' + h(l.status);
      dhTgSendVerified_(chat, '🏠 <b>' + h(l.title) + '</b>\n' + h(l.reference) + ' · ' + live, dhOwnerOwnerButtons_(l.reference, l.status));
    });
    return { status: 'owner_listings_shown' };
  }
  if (/^\/times\b/.test(text) && DH_TG_BOT_ === 'owner') return dhAvailOwnerCommand_(chat, mine);
  // A reply to "Please reply with the address" for an accepted in-person visit (ViewingConfirm.gs).
  if (DH_TG_BOT_ === 'owner' && text && m.reply_to_message && typeof dhVrAddressReply_ === 'function') {
    const sent = dhVrAddressReply_(chat, m.reply_to_message, text);
    if (sent) { dhOwnerTgTouch_(chat); return sent; }
  }
  if (!text) { dhTgSendVerified_(chat, 'Please send text messages here. For photos or documents, use WhatsApp: ' + DH_WHATSAPP_URL); return { status: 'owner_non_text' }; }
  const refs = mine.map(l => l.reference);
  dhAdminSend_('💬 <b>Owner message</b> · ' + h(refs.join(', ')) + '\n' + h(mine[0].title) + '\n\n' + h(text) + '\n\nReply: /reply ' + h(refs[0]) + ' your message');
  dhTgSendVerified_(chat, '✅ Thanks, your message has been passed to the DwellHunt team.');
  dhOwnerTgTouch_(chat);
  return { status: 'owner_message_forwarded' };
}
function dhOwnerTgTouch_(chat) {
  const s = dhOwnerTgSheet_(), col = dhOwnerTgCol_;
  dhOwnerTgRows_(s).forEach((r, i) => { if (r[col('Chat ID')] === chat) s.getRange(i + 2, col('Last Message At') + 1).setValue(now()); });
}

function dhOwnerConnect_(chat, code, from) {
  const s = dhOwnerTgSheet_(), col = dhOwnerTgCol_, rows = dhOwnerTgRows_(s);
  const index = rows.findIndex(r => r[col('Connect Code')] && equal(code, r[col('Connect Code')]));
  const r = index >= 0 ? rows[index] : null;
  const listing = r && dhOwnerListingRow_(r[col('Reference')]);
  if (!r || !(Date.parse(r[col('Code Expires')]) > Date.now()) || !listing || ['published', 'expired'].indexOf(listing.status) < 0) {
    dhTgSendVerified_(chat, '⚠️ This link has expired or was already used. Message DwellHunt on WhatsApp for a new one: ' + DH_WHATSAPP_URL);
    log('', 'OWNER_CONNECT_REJECTED');
    return { status: 'owner_connect_rejected' };
  }
  const row = index + 2, name = clean(from.first_name, 40).replace(/[<>]/g, '');
  s.getRange(row, col('Connect Code') + 1).setValue('');
  s.getRange(row, col('Code Expires') + 1).setValue('');
  s.getRange(row, col('Chat ID') + 1).setValue("'" + chat);
  s.getRange(row, col('Telegram Name') + 1).setValue(safeCell(name));
  s.getRange(row, col('Connected At') + 1).setValue(now());
  s.getRange(row, col('Status') + 1).setValue('connected');
  s.getRange(row, col('Bot') + 1).setValue(DH_TG_BOT_ === 'owner' ? 'owner' : 'admin');
  const mine = dhOwnerTgRows_(s).filter(x => x[col('Chat ID')] === chat && x[col('Status')] === 'connected' && (x[col('Bot')] === 'owner') === (DH_TG_BOT_ === 'owner'))
    .map(x => dhOwnerListingRow_(x[col('Reference')])).filter(Boolean);
  dhTgSendVerified_(chat, dhOwnerWelcome_(name, mine));
  dhAdminSend_('🔗 <b>Owner connected on Telegram</b>' + (DH_TG_BOT_ === 'owner' ? ' (Owners bot)' : '') + ' · ' + dhLeadHtml_(listing.reference) + '\n' + dhLeadHtml_(listing.title) +
    '\n\n/fwd ' + dhLeadHtml_(listing.reference) + ' enquiry text\n/view ' + dhLeadHtml_(listing.reference) + ' viewing details\n/reply ' + dhLeadHtml_(listing.reference) + ' message');
  return { status: 'owner_connected' };
}

var DH_ADMIN_HELP_ = ['🛠 <b>Owner listing commands</b>', '',
  '/fwd OL-2611-0001 text: send a screened enquiry to the owner (buttons: still available / not available)',
  '/view OL-2611-0001 details: send a viewing request (buttons: accept / suggest another time / decline)',
  '/reply OL-2611-0001 text: send the owner a message from DwellHunt',
  '/link OL-2611-0001: make a new one-time Telegram link for the owner',
  '/owners: list connected owners',
  '/moveowners: send owners still on this bot a link to the Owners bot',
  '/agentreply AG-2611-0001 text: send an agent a message on the Agents bot',
  '/wa 94771234567 text: reply on WhatsApp (within 24 hours of their last message)',
  '/times OL-2611-0001 [next]: send the owner the link to choose video viewing times',
  '/vrconfirm VR-2611-0001: make and send the video call link again for an accepted viewing',
  '/vrcheck: send any due video viewing reminders, expiries and feedback requests now',
  '/vrdemo [VR-2611-0001]: send every remaining step of a confirmed viewing now (pilot demo)',
  '/deletelisting OL-2611-0001 [confirm]: permanently delete a listing (asks first)'].join('\n');

function dhAdminCommand_(text) {
  const h = dhLeadHtml_;
  const m = /^\/(fwd|view|reply|link)(?:@\w+)?\s+(OL-\d{4}-\d{4})\s*([\s\S]*)$/i.exec(text);
  if (/^\/owners\b/.test(text)) {
    const col = dhOwnerTgCol_;
    const rows = dhOwnerTgRows_(dhOwnerTgSheet_()).filter(r => r[col('Status')] === 'connected');
    dhAdminSend_(rows.length ? '🔗 <b>Connected owners</b>\n' + rows.map(r => '• ' + h(r[col('Reference')]) + ' · ' + h(r[col('Telegram Name')] || 'owner') +
      (r[col('Bot')] === 'owner' ? ' · Owners bot' : ' · this bot')).join('\n') : 'No owners are connected yet.');
    return { status: 'admin_owners' };
  }
  if (/^\/moveowners\b/.test(text)) return dhMoveOwners_();
  if (/^\/agentreply\b/i.test(text) && typeof dhAgentReplyCommand_ === 'function') return dhAgentReplyCommand_(text);
  if (/^\/wa\b/i.test(text) && typeof dhWaReplyCommand_ === 'function') return dhWaReplyCommand_(text);
  if (/^\/times\b/i.test(text) && typeof dhAvailAdminCommand_ === 'function') return dhAvailAdminCommand_(text);
  if (/^\/vrconfirm\b/i.test(text) && typeof dhVrConfirmCommand_ === 'function') return dhVrConfirmCommand_(text);
  // While the schedule is off (pilot): run the reminder / expiry / feedback check once, on demand.
  if (/^\/vrdemo\b/i.test(text) && typeof dhVrDemoCommand_ === 'function') return dhVrDemoCommand_(text);
  if (/^\/deletelisting\b/i.test(text) && typeof dhDeleteListingCommand_ === 'function') return dhDeleteListingCommand_(text);
  if (/^\/vrcheck\b/i.test(text) && typeof dhVrTick_ === 'function') {
    const r = dhVrTick_();
    dhAdminSend_(r.status === 'availability_off' ? '⚠️ Video viewings are switched off (OWNER_AVAILABILITY_LIVE).'
      : '✅ Video viewing check done: ' + r.processed + ' message' + (r.processed === 1 ? '' : 's') + ' sent' + (r.errors ? ', ' + r.errors + ' failed (see DH_Viewing_Log)' : '') + '.');
    return { status: 'admin_vrcheck' };
  }
  if (!m) { if (/^\//.test(text)) dhAdminSend_(DH_ADMIN_HELP_); return { status: 'admin_help' }; }
  const cmd = m[1].toLowerCase(), reference = m[2].toUpperCase(), body = m[3].trim().slice(0, 1500);
  const listing = dhOwnerListingRow_(reference);
  if (!listing) { dhAdminSend_('⚠️ ' + h(reference) + ' was not found.'); return { status: 'admin_not_found' }; }
  if (cmd === 'link') {
    if (['published', 'expired'].indexOf(listing.status) < 0) { dhAdminSend_('⚠️ ' + h(reference) + ' is ' + h(listing.status) + '. Publish it first.'); return { status: 'admin_link_refused' }; }
    const link = dhOwnerConnectLink_(reference, true);
    dhAdminSend_('🔗 New one-time link for ' + h(reference) + ' (expires in 7 days):\n' + h(link));
    return { status: 'admin_link' };
  }
  if (!body) { dhAdminSend_('⚠️ Add the text after the reference, e.g. /' + cmd + ' ' + h(reference) + ' …'); return { status: 'admin_missing_text' }; }
  const contact = dhListingContact_(reference), chat = contact ? contact.chat : '';
  if (!chat) { dhAdminSend_('⚠️ The owner of ' + h(reference) + ' has not connected Telegram yet. /link ' + h(reference) + ' makes a link to send them.'); return { status: 'admin_not_connected' }; }
  const b = (label, op) => ({ text: label, callback_data: 'M|' + reference + '|' + op });
  let sent;
  if (cmd === 'fwd') sent = dhTgSendVerified_(chat, '📩 <b>New enquiry</b> · ' + h(listing.title) + '\n\n' + h(body) + '\n\nDwellHunt has checked this enquiry. Is the property still available?',
    { inline_keyboard: [[b('✅ Still available', 'a'), b('❌ Not available', 'u')]] }, contact.bot);
  else if (cmd === 'view') sent = dhTgSendVerified_(chat, '📅 <b>Viewing request</b> · ' + h(listing.title) + '\n\n' + h(body),
    { inline_keyboard: [[b('✅ Accept', 'y'), b('❌ Decline', 'd')], [b('🕑 Suggest another time', 't')]] }, contact.bot);
  else sent = dhTgSendVerified_(chat, '💬 <b>Message from DwellHunt</b>\n\n' + h(body), undefined, contact.bot);
  dhAdminSend_(sent ? '✅ Sent to the owner of ' + h(reference) + '.' : '⚠️ Could not reach the owner of ' + h(reference) + ' on Telegram. Try WhatsApp.');
  return { status: sent ? 'admin_' + cmd + '_sent' : 'admin_send_failed' };
}

/** Team notes about an owner's or agent's button press, naming which one it was. */
function dhAdminSendAs_(contact, text, markup) {
  dhAdminSend_(contact && contact.bot === 'agent' ? String(text).replace('<b>Owner', '<b>Agent ' + dhLeadHtml_(contact.agent)) : text, markup);
}
/** /moveowners: each owner still connected on the admin bot gets a one-time link to the Owners bot, sent here. */
function dhMoveOwners_() {
  if (dhBotFor_('owner') !== 'owner') { dhAdminSend_('⚠️ The Owners bot is not set up yet (OWNER_BOT_TOKEN).'); return { status: 'admin_move_unavailable' }; }
  const col = dhOwnerTgCol_, h = dhLeadHtml_;
  const rows = dhOwnerTgRows_(dhOwnerTgSheet_()).filter(r => r[col('Status')] === 'connected' && r[col('Bot')] !== 'owner' && r[col('Chat ID')]);
  let sent = 0;
  rows.forEach(r => {
    const listing = dhOwnerListingRow_(r[col('Reference')]);
    if (!listing || ['published', 'expired'].indexOf(listing.status) < 0) return;
    const link = dhOwnerConnectLink_(listing.reference, true);
    if (dhTgSendVerified_(r[col('Chat ID')], '📢 <b>DwellHunt has a new bot for property owners</b>\n\nTap this link to move <b>' + h(listing.title) + '</b> (' + h(listing.reference) +
      ') there. Enquiries and reminders will then arrive in the new bot:\n' + h(link) + '\n\nThe link works once and expires in 7 days. Until you tap it, messages keep coming here.', undefined, 'admin')) sent++;
  });
  dhAdminSend_(rows.length ? '📢 Sent ' + sent + ' of ' + rows.length + ' owner(s) a link to the Owners bot.' : 'No owners are left on this bot.');
  return { status: 'admin_moveowners', sent };
}

/** Buttons pressed by an owner (or an agent on the Agents bot): a/u enquiry answer, y/t/d viewing answer, n renew,
 * x rented or sold, s status. */
function dhOwnerTgAction_(q) {
  const parts = String(q.data || '').split('|'), reference = parts[1], op = parts[2];
  const fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  const contact = /^OL-\d{4}-\d{4}$/.test(reference || '') ? dhListingContact_(reference) : null;
  const chat = contact && contact.bot === DH_TG_BOT_ ? contact.chat : '';
  if (!chat || fromChat !== chat || String(q.from && q.from.id) !== chat) fail('UNAUTHORIZED_AGENT', 403);
  const listing = dhOwnerListingRow_(reference);
  if (!listing) fail('UNAUTHORIZED_AGENT', 403);
  const dhAdminSend_ = (text, markup) => dhAdminSendAs_(contact, text, markup);
  const h = dhLeadHtml_, original = String(q.message.text || '').slice(0, 1500);
  const done = label => { try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: label, callback_data: 'M|' + reference + '|s' }]] } }); } catch (e) { log(reference, 'OWNER_BUTTON_UPDATE_FAILED'); } };
  const head = h(reference) + ' · ' + h(listing.title);
  if (op === 's') { ack(q, 'Already answered.'); return { ignored: true }; }
  if (op === 'a' || op === 'u') {
    done(op === 'a' ? '✅ You said: still available' : '❌ You said: not available');
    dhAdminSend_((op === 'a' ? '✅ <b>Owner: still available</b> · ' : '❌ <b>Owner: not available</b> · ') + head + '\n\n' + h(original));
    if (op === 'u') dhTgSendVerified_(chat, 'Thanks for letting us know. Is it rented or sold? Tap below to take the listing down.', { inline_keyboard: [[{ text: '🏁 Take my listing down', callback_data: 'M|' + reference + '|x' }]] });
    ack(q, 'Thanks, DwellHunt has been told.');
    return { status: op === 'a' ? 'owner_still_available' : 'owner_not_available' };
  }
  if (op === 'y' || op === 'd' || op === 't') {
    done(op === 'y' ? '✅ You accepted this viewing' : op === 'd' ? '❌ You declined this viewing' : '🕑 You asked for another time');
    dhAdminSend_({ y: '✅ <b>Owner ACCEPTED the viewing</b> · ', d: '❌ <b>Owner declined the viewing</b> · ', t: '🕑 <b>Owner wants another time</b> · ' }[op] + head + '\n\n' + h(original) +
      (op === 't' ? '\n\nThe owner was asked to type the times that suit them.' : '\n\nPlease confirm with the buyer.'));
    if (op === 't') dhTgSendVerified_(chat, 'Please type the days and times that suit you, and DwellHunt will arrange it with the visitor.');
    ack(q, 'Thanks, DwellHunt has been told.');
    return { status: { y: 'owner_viewing_accepted', d: 'owner_viewing_declined', t: 'owner_viewing_other_time' }[op] };
  }
  // Owners ask to renew; the team approves it on the admin bot (agents renew their own listings straight away).
  if (op === 'n' && contact.bot !== 'agent') {
    if (['published', 'expired'].indexOf(listing.status) < 0) { ack(q, 'This listing is ' + listing.status + '.'); return { ignored: true }; }
    done('⏳ Renewal sent to DwellHunt');
    dhTgSendVerified_(chat, '⏳ Thanks! We have asked DwellHunt to renew <b>' + h(listing.title) + '</b> for another month. You will get a message here once it is approved.');
    dhOwnerNote_(reference, 'renewal requested (by owner on Telegram)');
    const b = (text, o) => ({ text, callback_data: 'O|' + reference + '|' + listing.key + '|' + o });
    dhAdminSend_('🔁 <b>Owner asks to renew</b> · ' + head + '\nLive until ' + h(dhOwnerDateText_(listing.expires)) + ' (' + h(listing.status) + ').\nApprove to keep it live for another month.',
      { inline_keyboard: [[b('✅ Approve renewal', 'n'), b('❌ Decline', 'd')]] });
    ack(q, 'Sent to DwellHunt for approval.');
    return { status: 'owner_renewal_requested' };
  }
  if (op === 'n' || op === 'x') {
    const result = dhOwnerApply_(reference, op, 'owner');
    if (result.ignored) { ack(q, 'This listing is ' + result.status + '.'); return { ignored: true }; }
    done(op === 'n' ? '🔁 Renewed until ' + dhOwnerDateText_(result.expires) : '🏁 Listing closed');
    dhTgSendVerified_(chat, op === 'n' ? '🔁 Done! <b>' + h(listing.title) + '</b> stays live until ' + h(dhOwnerDateText_(result.expires)) + '.'
      : '🏁 Done. <b>' + h(listing.title) + '</b> is no longer shown. Congratulations, and thank you for using DwellHunt!');
    dhAdminSend_((op === 'n' ? '🔁 <b>Owner renewed</b> · ' : '🏁 <b>Owner closed the listing (rented / sold)</b> · ') + head);
    ack(q, op === 'n' ? 'Renewed.' : 'Closed.');
    return { status: op === 'n' ? 'owner_renewed' : 'owner_closed' };
  }
  fail('INVALID_AGENT_ACTION', 400);
}
