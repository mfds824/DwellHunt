/* DwellHunt Agents bot (AGENT_BOT_TOKEN). A signed-in agent taps "Connect Telegram" on their dashboard (gateway action
 * agent_telegram) and opens a one-time link (t.me/<agents bot>?start=<code>, 7 days). After that the bot sends them:
 *  - every new enquiry on their listings or profile, with buttons that record what happened (G|leadId|key|op) and set a
 *    reminder, and a short morning list (AgentReminders.gs);
 *  - listing decisions, expiry reminders and renew / close buttons (the M| buttons of OwnerTelegram.gs).
 * Anything an agent types goes to the DwellHunt team. Only approved agents' chats are ever used.
 * Bot updates arrive through gateway action "telegram_bot" (dhBotUpdate_ in OwnerTelegram.gs). */
var DH_AGENT_TG_SHEET = 'DwellHunt_Agent_Telegram';
var DH_AGENT_TG_COLUMNS = ['Agent ID', 'Connect Code', 'Code Expires', 'Chat ID', 'Telegram Name', 'Connected At', 'Status', 'Last Message At'];

function dhAgentTgSheet_() { return sheet(DH_AGENT_TG_SHEET, DH_AGENT_TG_COLUMNS); }
function dhAgentTgCol_(name) { return DH_AGENT_TG_COLUMNS.indexOf(name); }
function dhAgentTgRows_(s) { return dhAgentRows_(s, DH_AGENT_TG_COLUMNS); }

function dhAgentApproved_(id) {
  const found = dhAgentFind_('Agent ID', id);
  return found && found.r[dhAgentCol_('Status')] === 'approved' ? dhAgentProfile_(found.r) : null;
}
/** The connected chat of an approved agent, or ''. */
function dhAgentChat_(agentId) {
  if (!agentId || !dhAgentApproved_(agentId)) return '';
  const col = dhAgentTgCol_;
  const r = dhAgentTgRows_(dhAgentTgSheet_()).find(x => x[col('Agent ID')] === agentId && x[col('Status')] === 'connected' && x[col('Chat ID')]);
  return r ? r[col('Chat ID')] : '';
}
/** The approved agent connected on this chat, or null. */
function dhAgentByChat_(chat) {
  const col = dhAgentTgCol_;
  const r = dhAgentTgRows_(dhAgentTgSheet_()).find(x => x[col('Chat ID')] === chat && x[col('Status')] === 'connected');
  return r ? dhAgentApproved_(r[col('Agent ID')]) : null;
}

/** Dashboard "Connect Telegram": a new one-time link to the Agents bot. reconnect = true replaces a connected chat. */
function dhAgentTelegramLink_(p) {
  const agent = dhAgentSession_(p.session).agent;
  if (dhBotFor_('agent') !== 'agent') return { httpStatus: 200, status: 'unavailable' };
  if (dhAgentChat_(agent.id) && p.reconnect !== true) return { httpStatus: 200, status: 'connected' };
  return { httpStatus: 200, status: 'link', link: dhAgentConnectLinkFor_(agent.id) };
}
/** A new one-time link (7 days) to the Agents bot for an agent; it replaces any unused one. */
function dhAgentConnectLinkFor_(agentId) {
  const s = dhAgentTgSheet_(), col = dhAgentTgCol_, rows = dhAgentTgRows_(s);
  const index = rows.findIndex(r => r[col('Agent ID')] === agentId);
  const code = 'g' + Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  const expires = new Date(Date.now() + 7 * 86400000).toISOString();
  if (index < 0) s.appendRow([agentId, code, expires, '', '', '', 'link sent', ''].map(safeCell));
  else {
    s.getRange(index + 2, col('Connect Code') + 1).setValue(code);
    s.getRange(index + 2, col('Code Expires') + 1).setValue(expires);
  }
  return 'https://t.me/' + dhBotUsername_('agent') + '?start=' + code;
}
/** The Telegram paragraph for an email to an approved agent: a one-time connect link, or a plain link once connected. */
function dhAgentTelegramEmailLine_(agentId) {
  try {
    if (dhBotFor_('agent') !== 'agent' || !dhAgentApproved_(agentId)) return '';
    if (dhAgentChat_(agentId)) return 'On Telegram: your enquiries and listing updates also arrive instantly in https://t.me/' + dhBotUsername_('agent');
    return 'See new buyers on Telegram at once, and tap a button to mark what happened. We also tell you when a listing is approved or needs renewing. Open this link and press Start.\n' +
      dhAgentConnectLinkFor_(agentId) + '\nThe link works once and expires in 7 days. Please do not share it.';
  } catch (e) { log(agentId, 'TELEGRAM_EMAIL_LINE_FAILED'); return ''; }
}
/** For the dashboard: whether the Agents bot is set up and this agent is connected to it. */
function dhAgentTelegramState_(agentId) {
  try { return { available: dhBotFor_('agent') === 'agent', connected: !!dhAgentChat_(agentId) }; }
  catch (e) { return { available: false, connected: false }; }
}

function dhAgentConnect_(chat, code, from) {
  const s = dhAgentTgSheet_(), col = dhAgentTgCol_, rows = dhAgentTgRows_(s);
  const index = rows.findIndex(r => r[col('Connect Code')] && equal(code, r[col('Connect Code')]));
  const r = index >= 0 ? rows[index] : null;
  const agent = r && dhAgentApproved_(r[col('Agent ID')]);
  if (!r || !(Date.parse(r[col('Code Expires')]) > Date.now()) || !agent) {
    dhTgSendVerified_(chat, '⚠️ This link has expired or was already used. Sign in to your DwellHunt dashboard and tap Connect Telegram for a new one.');
    log('', 'AGENT_CONNECT_REJECTED');
    return { status: 'agent_connect_rejected' };
  }
  // One chat per agent account: an older connection of this chat to another agent is ended.
  rows.forEach((x, i) => { if (i !== index && x[col('Chat ID')] === chat && x[col('Status')] === 'connected') s.getRange(i + 2, col('Status') + 1).setValue('replaced'); });
  const row = index + 2, name = clean(from.first_name, 40).replace(/[<>]/g, '');
  s.getRange(row, col('Connect Code') + 1).setValue('');
  s.getRange(row, col('Code Expires') + 1).setValue('');
  s.getRange(row, col('Chat ID') + 1).setValue("'" + chat);
  s.getRange(row, col('Telegram Name') + 1).setValue(safeCell(name));
  s.getRange(row, col('Connected At') + 1).setValue(now());
  s.getRange(row, col('Status') + 1).setValue('connected');
  dhTgSendVerified_(chat, dhAgentWelcome_(name || agent.name, agent));
  dhAdminSend_('🔗 <b>Agent connected on Telegram</b> · ' + dhLeadHtml_(agent.id) + '\n' + dhLeadHtml_(agent.name) + ' · ' + dhLeadHtml_(agent.agency) +
    '\n\n/agentreply ' + dhLeadHtml_(agent.id) + ' message');
  return { status: 'agent_connected' };
}
function dhAgentWelcome_(name, agent) {
  const h = dhLeadHtml_;
  return ['👋 <b>Welcome' + (name ? ', ' + h(name) : '') + '!</b>', '',
    'This chat is now connected to your DwellHunt agent account ' + h(agent.id) + ' (' + h(agent.agency) + ').', '',
    '<b>What you will get here</b>',
    '📩 New buyers on your listings, at once. Tap a button to mark what happened or to set a reminder.',
    '☀️ A short list each morning of who to reply to. /morning off stops it.',
    typeof dhNudgePlan_ === 'function' && dhNudgePlan_(DH_VIEWING_CONTEXT_ === 'production' ? 'LIVE_' : '') ? '⏰ Reminders about buyers who are still waiting. /nudges off stops them.' : null,
    '📋 /leads shows your open leads, the most urgent first.',
    '🏠 Listing news: approved, needs changes or not approved. Before a listing ends, we remind you, with buttons to renew or close it.',
    '🏘 /mylistings shows your live listings with renew and close buttons.',
    '💬 Type a message here to reach the DwellHunt team.',
    '❓ /help shows this message again.'].filter(line => line !== null).join('\n');
}
function dhAgentStrangerReply_() {
  const site = cfg('WEBSITE_URL', 'https://mfds824.github.io/DwellHunt/').replace(/\/?$/, '/');
  return ['👋 Hi! This is the DwellHunt bot for registered agents.', '',
    '🧑‍💼 Already a DwellHunt agent? Sign in at ' + site + '#agents and tap Connect Telegram on your dashboard.',
    '📝 Want to list as an agent? Apply at ' + site + '#agents',
    '💬 For anything else, message our team on WhatsApp: ' + DH_WHATSAPP_URL].join('\n');
}

/** Text messages to the Agents bot. */
function dhAgentTgMessage_(m) {
  if (!m || !m.chat || m.chat.type !== 'private' || (m.from && m.from.is_bot)) return { ignored: true };
  const chat = String(m.chat.id), text = typeof m.text === 'string' ? m.text.trim().slice(0, 2000) : '';
  const start = /^\/start(?:@\w+)?\s+([A-Za-z0-9_-]{8,64})$/.exec(text);
  if (start) return dhAgentConnect_(chat, start[1], m.from || {});
  const agent = dhAgentByChat_(chat);
  if (!agent || String((m.from && m.from.id) || chat) !== chat) { dhTgSendVerified_(chat, dhAgentStrangerReply_()); return { status: 'stranger_replied' }; }
  const h = dhLeadHtml_;
  if (/^\/(start|help)\b/.test(text)) { dhTgSendVerified_(chat, dhAgentWelcome_('', agent)); return { status: 'agent_help' }; }
  if (/^\/leads\b/.test(text)) return dhAgentLeadsCommand_(chat, agent);
  if (/^\/morning\b/.test(text)) return dhAgentMorningCommand_(chat, agent, text);
  if (/^\/nudges\b/.test(text) && typeof dhAgentNudgesCommand_ === 'function') return dhAgentNudgesCommand_(chat, agent, text);
  if (/^\/mylistings\b/.test(text)) {
    const oc = dhOwnerCol_;
    const mine = dhOwnerRows_(dhOwnerSheet_()).filter(r => r[oc('Agent ID')] === agent.id && ['published', 'expired'].indexOf(r[oc('Status')]) >= 0)
      .map(r => dhOwnerListingRow_(r[oc('Reference')])).filter(Boolean);
    if (!mine.length) dhTgSendVerified_(chat, 'You have no live listings right now. Send one for review from your dashboard.');
    mine.forEach(l => dhTgSendVerified_(chat, '🏠 <b>' + h(l.title) + '</b>\n' + h(l.reference) + ' · ' +
      (l.status === 'published' ? '🟢 Live until ' + h(dhOwnerDateText_(l.expires)) : '⌛ Ended'), dhOwnerOwnerButtons_(l.reference, l.status)));
    return { status: 'agent_listings_shown' };
  }
  if (!text) { dhTgSendVerified_(chat, 'Please send text messages here. For photos or documents, use WhatsApp: ' + DH_WHATSAPP_URL); return { status: 'agent_non_text' }; }
  dhAdminSend_('💬 <b>Agent message</b> · ' + h(agent.id) + ' · ' + h(agent.agency) + '\n' + h(agent.name) + '\n\n' + h(text) + '\n\nReply: /agentreply ' + h(agent.id) + ' your message');
  dhTgSendVerified_(chat, '✅ Thanks, your message has been passed to the DwellHunt team.');
  const s = dhAgentTgSheet_(), col = dhAgentTgCol_;
  dhAgentTgRows_(s).forEach((r, i) => { if (r[col('Chat ID')] === chat && r[col('Status')] === 'connected') s.getRange(i + 2, col('Last Message At') + 1).setValue(now()); });
  return { status: 'agent_message_forwarded' };
}

/** Admin command on the admin bot: /agentreply AG-2611-0001 text. */
function dhAgentReplyCommand_(text) {
  const h = dhLeadHtml_, m = /^\/agentreply(?:@\w+)?\s+(AG-\d{4}-\d{4})\s*([\s\S]*)$/i.exec(text);
  if (!m || !m[2].trim()) { dhAdminSend_('⚠️ Use /agentreply AG-2611-0001 your message'); return { status: 'admin_missing_text' }; }
  const id = m[1].toUpperCase(), chat = dhAgentChat_(id);
  if (!chat) { dhAdminSend_('⚠️ Agent ' + h(id) + ' has not connected Telegram. They can connect from their dashboard.'); return { status: 'admin_not_connected' }; }
  const sent = dhTgSendVerified_(chat, '💬 <b>Message from DwellHunt</b>\n\n' + h(m[2].trim().slice(0, 1500)), undefined, 'agent');
  dhAdminSend_(sent ? '✅ Sent to agent ' + h(id) + '.' : '⚠️ Could not reach agent ' + h(id) + ' on Telegram.');
  return { status: sent ? 'admin_agentreply_sent' : 'admin_send_failed' };
}

/** What an agent does with a video viewing request. DwellHunt does not book or host these calls. */
var DH_AGENT_VIDEO_TIP = 'Agree a time with the buyer, then show the home on a WhatsApp video call or your own meeting link.';
/** Sends a saved enquiry to the agent whose listing (or profile) it is about. Returns a sheet note, or ''. */
function dhAgentLeadTelegram_(agent, lead, scored, id, key, about) {
  const chat = dhAgentChat_(agent.id);
  if (!chat || dhBotFor_('agent') !== 'agent' || !key) return '';
  const h = dhLeadHtml_, style = DH_LEAD_STYLE[scored.priority] || DH_LEAD_STYLE.COLD;
  const viewing = lead.enquiryType === 'video_viewing' ? '🎥 Wants a video viewing' : lead.enquiryType === 'schedule_tour' ? '📅 Wants a viewing' : '';
  // Who else asked for this time, and the Confirm button. A problem here must not stop the enquiry itself.
  let times = '', time = null, r = null, wa = '';
  try { r = dhLeadRows_(dhLeadSheet_()).find(x => x[dhLeadCol_('Lead ID')] === id); wa = r ? dhAgentWaText_(agent, r) : ''; } catch (e) { log(id, 'AGENT_WA_TEXT_FAILED'); }
  if (lead.preferredTime) try {
    times = dhAvAlertLines_(agent.id, id);
    time = r ? dhAvStateNow_(agent.id, r) : null;
  } catch (e) { log(id, 'AGENT_TIMES_LINE_FAILED'); }
  const text = ['📩 <b>New enquiry</b> · ' + h(about), style[0] + ' ' + style[1].replace(' LEAD', '') + ' · ' + style[2],
    scored.labels && scored.labels.length ? '✅ ' + h(scored.labels.join(' · ')) : null, '',
    '👤 ' + h(lead.name), lead.phone ? '📱 ' + h(lead.phone) + dhLeadWhatsApp_(lead.phone) : null, lead.email ? '✉️ ' + h(lead.email) : null,
    dhLeadOverseas_(lead.phone, lead.zone) ? '🌍 ' + h(dhLeadOverseas_(lead.phone, lead.zone)) : null,
    viewing ? viewing + (lead.preferredDate ? ': ' + h(dhLeadWhenBoth_(lead.preferredDate, lead.preferredTime, lead.zone)) : '') : null,
    lead.enquiryType === 'video_viewing' ? '👉 ' + DH_AGENT_VIDEO_TIP : null, '',
    lead.message ? '💬 "' + h(lead.message.length > 600 ? lead.message.slice(0, 597) + '…' : lead.message) + '"' : '💬 (no message)', '',
    times ? times + '\n' : null,
    'The buyer agreed that DwellHunt and the listing agent may contact them. Tap a button after you reply, so DwellHunt can see how enquiries go.']
    .filter(line => line !== null).join('\n');
  return dhTgSendVerified_(chat, text, dhAgentLeadButtons_(id, key, 'new', { phone: lead.phone, text: wa, time }), 'agent') ? 'telegram ' + now() : 'telegram failed';
}
/** An agent pressed a lead button. Only the agent the lead belongs to, in their own connected chat, may record it. */
function dhAgentLeadAction_(q) {
  const parts = String(q.data || '').split('|'), id = parts[1], key = parts[2], op = String(parts[3] || '');
  const fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  const agent = fromChat && String(q.from && q.from.id) === fromChat ? dhAgentByChat_(fromChat) : null;
  if (!agent) fail('UNAUTHORIZED_AGENT', 403);
  const list = /^G\|(all|day)(?:\|(\d{1,4}))?$/.exec(q.data);
  if (list) { ack(q, 'Your leads'); return dhAgentLeadsCommand_(fromChat, agent, Number(list[2] || 0), list[1] === 'day'); }
  const s = dhLeadSheet_(), col = dhLeadCol_, rows = dhLeadRows_(s);
  const index = rows.findIndex(r => r[col('Lead ID')] === id);
  if (index < 0 || !rows[index][col('Alert Key')] || !equal(key, rows[index][col('Alert Key')])) fail('UNAUTHORIZED_AGENT', 403);
  const ref = rows[index][col('Property ID')], oc = dhOwnerCol_;
  const owns = ref === agent.id || dhOwnerRows_(dhOwnerSheet_()).some(r => r[oc('Reference')] === ref && r[oc('Agent ID')] === agent.id);
  if (!owns) fail('UNAUTHORIZED_AGENT', 403);
  const current = rows[index][col('Lead Status')];
  if (op === 's') { ack(q, 'Saved: ' + current); return { ignored: true }; }
  const extra = dhAgentLeadExtra_(q, agent, s, index, rows[index], op);
  if (extra) return extra;
  if (!Object.prototype.hasOwnProperty.call(DH_LEAD_OPS, op)) fail('INVALID_AGENT_ACTION', 400);
  // The same lead can be open in two messages: a button from an older one must not move it backwards.
  const stage = current || 'new', allowed = (DH_LEAD_NEXT_OPS[stage] || []).concat(stage === 'new' || stage === 'follow-up' ? ['x'] : []);
  if (allowed.indexOf(op) < 0) {
    dhAgentLeadShow_(q, id, key, stage, { phone: rows[index][col('Phone')], text: dhAgentWaText_(agent, rows[index]), followUp: dhAgentNote_(agent.id, id).followUp, time: dhAvStateNow_(agent.id, rows[index]) });
    ack(q, 'This lead is already "' + stage + '".'); return { ignored: true };
  }
  const status = dhLeadRecordStatus_(s, index, rows[index], op);
  if (!status) { ack(q, 'Already saved.'); return { ignored: true }; }
  // A closed lead needs no reminder; any other stage asks for the next day at once.
  const ask = DH_AGENT_CLOSED.indexOf(status) < 0;
  dhAgentLeadShow_(q, id, key, status, { phone: rows[index][col('Phone')], text: dhAgentWaText_(agent, dhLeadRows_(s)[index]), undo: current || 'new', ask, time: ask ? dhAvStateNow_(agent.id, dhLeadRows_(s)[index]) : null });
  ack(q, 'Saved: ' + status + (ask ? '. When should I remind you?' : ''));
  return { status: 'agent_lead_' + status.replace(/ /g, '_') };
}
