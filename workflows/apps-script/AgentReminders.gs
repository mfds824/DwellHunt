/* Agent lead reminders on the Agents bot (lead management, stage 1).
 *  - After Contacted, No answer or Viewing done the buttons ask when to remind the agent: tomorrow, in 3 days, next week.
 *    The day is the same "follow up on" date the dashboard shows (DwellHunt_Agent_Lead_Notes).
 *  - Undo puts back the stage before the last press.
 *  - /leads lists the agent's open leads, the most urgent first; a button opens one.
 *  - Every morning from 08:30 Sri Lanka time, an agent with something to do gets one short list (/morning off stops it).
 * Buttons: G|leadId|key|op, as in AgentTelegram.gs, plus G|all|from (open leads) and G|day|from (the morning list). */
var DH_AGENT_REMIND = [['t1', 'Tomorrow', 1], ['t3', 'In 3 days', 3], ['t7', 'Next week', 7]];
var DH_AGENT_STAGE_CODES = { 'new': 'w', 'follow-up': 'f', contacted: 'c', 'no answer': 'x', 'viewing done': 'v', deal: 'd', 'not interested': 'n', 'viewing booked': 'b', 'did not come': 'm', 'offer made': 'p' };
// Nothing more to view today at these stages.
var DH_AGENT_VIEWED = ['viewing done', 'did not come', 'offer made'];
// A buyer who may still need times to choose from: "Send 3 times" (AgentTimes.gs dhThreeTelegram_).
var DH_THREE_STAGES = ['new', 'follow-up', 'contacted', 'no answer', 'did not come'];
var DH_AGENT_CLOSED = ['deal', 'not interested', 'spam'];
var DH_AGENT_LIST_SHOWN = 10;
var DH_AGENT_MORNING_SHOWN = 8;
var DH_AGENT_MORNING_DAYS = 14; // an unanswered lead or a missed reminder leaves the morning list after this; /leads keeps it
var DH_AGENT_MORNING_FROM = 8 * 60 + 30; // minutes after midnight, Sri Lanka
var DH_AGENT_MORNING_UNTIL = 12 * 60;    // a late run does not send a "morning" list in the afternoon

/** The date in Sri Lanka, days from today, as YYYY-MM-DD. Sri Lanka is UTC+5:30 all year. */
function dhColomboDay_(days) { return new Date(Date.now() + 330 * 60000 + (days || 0) * 86400000).toISOString().slice(0, 10); }
function dhDayBefore_(date, days) { return new Date(Date.parse(date + 'T00:00:00Z') - days * 86400000).toISOString().slice(0, 10); }
function dhIsDay_(v) { return /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')); }

/** Buttons under a lead. ask = show the reminder days; followUp = the saved day; undo = the stage to go back to;
 * text = a ready WhatsApp message (dhAgentWaText_); time = what can be done about the viewing time (dhAvState_); sure = 'confirm' or 'cancel' asks once more before emails go out. */
function dhAgentLeadButtons_(id, key, status, o) {
  o = o || {};
  status = status || 'new';
  const press = (text, op) => ({ text, callback_data: 'G|' + id + '|' + key + '|' + op });
  const rows = [], fresh = status === 'new' || status === 'follow-up', number = dhLeadPhoneKey_(o.phone);
  if (number && number.length <= 15) rows.push([{ text: '💬 Reply on WhatsApp', url: 'https://wa.me/' + number + (o.text ? '?text=' + encodeURIComponent(o.text) : '') }]);
  if (!fresh) rows.push([press('💾 ' + status.charAt(0).toUpperCase() + status.slice(1) + (dhIsDay_(o.followUp) ? ' · ⏰ ' + dhAgentShortDay_(o.followUp) : ''), 's')]);
  const t = o.time;
  if (o.sure) {
    rows.push([press(o.sure === 'confirm' ? '✅ Yes, confirm and send emails' : '❌ Yes, cancel and tell the buyer', o.sure === 'confirm' ? 'by' : 'zy')], [press('Back', 'bn')]);
    return { inline_keyboard: rows };
  }
  if (t && !t.confirmed && !t.taken) rows.push([press('✅ Confirm ' + t.when, 'b')]);
  if (t && t.people > 1) rows.push([press('👥 See all ' + t.people + ' for this time', 'g')]);
  if (t && t.confirmed) rows.push([press('📅 ' + t.when + (t.answer === 'yes' ? ' · coming' : ''), 's')]);
  if (!o.ask && number && number.length <= 15 && !(t && t.confirmed) && DH_THREE_STAGES.indexOf(status) >= 0) rows.push([press('🕒 Send 3 times', 'q')]);
  // A viewing still ahead has no result yet.
  if (t && t.confirmed && t.ahead) { rows.push([press('❌ I can\'t make it', 'z')]); return { inline_keyboard: rows }; }
  if (o.ask) {
    rows.push(DH_AGENT_REMIND.map(r => press('⏰ ' + r[1], r[0])));
    rows.push([press('No reminder', 't0')]);
  } else {
    const ops = (DH_LEAD_NEXT_OPS[status] || []).slice();
    if (fresh) ops.splice(1, 0, 'x');
    for (let i = 0; i < ops.length; i += 2) rows.push(ops.slice(i, i + 2).map(op => press(DH_LEAD_OPS[op][0], op)));
    if (!fresh && DH_AGENT_CLOSED.indexOf(status) < 0) rows.push([press(dhIsDay_(o.followUp) ? '⏰ Change reminder' : '⏰ Remind me', 'r')]);
  }
  const from = DH_AGENT_STAGE_CODES[o.undo], to = DH_AGENT_STAGE_CODES[status];
  if (from && to && from !== to) rows.push([press('↩️ Undo', 'u' + from + to)]);
  return { inline_keyboard: rows };
}
/** The first WhatsApp message to a buyer, ready to change and send: the same words as the dashboard (agent-leads.js whatsappText).
 * '' once the agent has spoken to them. r = the lead's sheet row; refs = dhAgentLeadRefs_, or left out to read them. */
function dhAgentWaText_(agent, r, refs) {
  const g = name => r[dhLeadCol_(name)];
  if (['', 'new', 'follow-up', 'no answer'].indexOf(g('Lead Status')) < 0) return '';
  const first = String(g('Customer Name') || '').trim().split(/\s+/)[0], home = (refs || dhAgentLeadRefs_(agent.id))[g('Property ID')], listing = home && home !== 'Your profile';
  // A day that has passed is not offered again.
  const when = dhIsDay_(g('Preferred Date')) && g('Preferred Date') >= dhColomboDay_(0) ? dhLeadWhen_(g('Preferred Date'), g('Preferred Time')) : '';
  // A buyer abroad reads this, so it says whose time it is.
  const theirs = when && g('Preferred Time') ? dhLeadTheirs_(dhLeadAt_(g('Preferred Date'), g('Preferred Time')), dhLeadZone_(g('Time Zone'))) : '';
  return ['Hello' + (first ? ' ' + first : '') + ', this is ' + agent.name + (agent.agency && agent.agency !== agent.name ? ' from ' + agent.agency : '') + '.',
    listing ? 'Thank you for asking about "' + home + '" on DwellHunt.' : 'Thank you for contacting me on DwellHunt.',
    g('Customer Type') === 'video_viewing' ? 'I can show it to you on a video call.' : '',
    when ? 'You asked for ' + when + (theirs ? ' in Sri Lanka, which is ' + theirs : '') + '. Does that still suit you?' : listing ? 'When would you like to see it?' : 'How can I help you?',
    'You can reply here or call me.'].filter(Boolean).join(' ');
}
function dhAgentShortDay_(date) {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return Number(date.slice(8, 10)) + ' ' + months[Number(date.slice(5, 7)) - 1];
}

/** A press that is not a stage: reminder days (t…), change reminder (r), undo (u…) or open the lead (o).
 * Returns null for anything else. The caller has checked that the lead belongs to this agent. */
function dhAgentLeadExtra_(q, agent, s, index, r, op) {
  const col = dhLeadCol_, id = r[col('Lead ID')], key = r[col('Alert Key')], status = r[col('Lead Status')] || 'new', phone = r[col('Phone')];
  const show = (stage, o) => dhAgentLeadShow_(q, id, key, stage, Object.assign({ phone, text: dhAgentWaText_(agent, dhLeadRows_(s)[index]), time: dhAvStateNow_(agent.id, dhLeadRows_(s)[index]) }, o));
  const viewing = dhAvTelegram_(q, agent, s, index, r, op);
  if (viewing) return viewing;
  if (op === 'q') return dhThreeTelegram_(q, agent, r);
  if (op === 'o') {
    ack(q, 'Opening…');
    const note = dhAgentNote_(agent.id, id);
    dhTgSendVerified_(String(q.message.chat.id), dhAgentLeadCard_(r, note), dhAgentLeadButtons_(id, key, status, { phone, text: dhAgentWaText_(agent, r), followUp: note.followUp, time: dhAvStateNow_(agent.id, r) }));
    return { status: 'agent_lead_opened' };
  }
  if (op === 'r' || /^t[0137]$/.test(op)) {
    if (status === 'new' || status === 'follow-up' || DH_AGENT_CLOSED.indexOf(status) >= 0) {
      show(status, { followUp: dhAgentNote_(agent.id, id).followUp });
      ack(q, 'This lead is now "' + status + '".'); return { ignored: true };
    }
    if (op === 'r') { show(status, { ask: true }); ack(q, 'When should I remind you?'); return { status: 'agent_reminder_asked' }; }
    const choice = DH_AGENT_REMIND.find(x => x[0] === op), day = choice ? dhColomboDay_(choice[2]) : '';
    dhAgentNoteSave_(agent.id, id, { followUp: day });
    if (!day && typeof dhNudgeStop_ === 'function') dhNudgeStop_(id);
    show(status, { followUp: day });
    ack(q, day ? 'I will remind you on the morning of ' + dhAgentShortDay_(day) + '.' : 'No reminder set.');
    return { status: day ? 'agent_reminder_set' : 'agent_reminder_cleared' };
  }
  const undo = /^u([wfcxvdnbmp])([wfcxvdnbmp])$/.exec(op);
  if (!undo) return null;
  const stageOf = code => Object.keys(DH_AGENT_STAGE_CODES).find(k => DH_AGENT_STAGE_CODES[k] === code), back = stageOf(undo[1]);
  // An old Undo button must not change a lead that has moved on since.
  if (stageOf(undo[2]) !== status) { show(status, { followUp: dhAgentNote_(agent.id, id).followUp }); ack(q, 'This lead has changed since. It is now "' + status + '".'); return { ignored: true }; }
  const op2 = Object.keys(DH_LEAD_OPS).find(k => DH_LEAD_OPS[k][1] === back), outcome = op2 ? DH_LEAD_OPS[op2][2] : back === 'viewing booked' ? back : '';
  const set = (name, value) => s.getRange(index + 2, col(name) + 1).setValue(value);
  set('Lead Status', back);
  set('Outcome', outcome);
  set('Outcome At', outcome ? now() : '');
  if (DH_LEAD_SUCCESS.indexOf(outcome) < 0) set('Success At', '');
  const unanswered = back === 'new' || back === 'follow-up';
  if (unanswered) { set('Status Updated At', ''); dhAgentNoteSave_(agent.id, id, { followUp: '' }); }
  show(back, { followUp: unanswered ? '' : dhAgentNote_(agent.id, id).followUp });
  ack(q, 'Undone. Back to "' + back + '".');
  return { status: 'agent_lead_undone' };
}
function dhAgentLeadShow_(q, id, key, status, o) {
  try { tg('editMessageReplyMarkup', { chat_id: String(q.message.chat.id), message_id: q.message.message_id, reply_markup: dhAgentLeadButtons_(id, key, status, o) }); }
  catch (e) { log(id, 'LEAD_BUTTON_UPDATE_FAILED'); }
}
function dhAgentLeadCard_(r, note) {
  const h = dhLeadHtml_, g = name => r[dhLeadCol_(name)], status = g('Lead Status') || 'new', zone = dhLeadZone_(g('Time Zone'));
  return ['👤 <b>' + h(g('Customer Name') || 'No name') + '</b> · ' + h(status), dhLeadRowWhy_(r).length ? '✅ ' + h(dhLeadRowWhy_(r).join(' · ')) : null, '🏠 ' + h(g('Property') || 'Your profile'), '',
    g('Phone') ? '📱 ' + h(g('Phone')) : null, dhLeadOverseas_(g('Phone'), zone) ? '🌍 ' + h(dhLeadOverseas_(g('Phone'), zone)) : null, g('Email') ? '✉️ ' + h(g('Email')) : null,
    dhIsDay_(g('Preferred Date')) ? '📅 Asked for ' + h(dhLeadWhenBoth_(g('Preferred Date'), g('Preferred Time'), zone)) : null,
    g('Message') ? '\n💬 "' + h(g('Message').slice(0, 600)) + '"' : null, note.note ? '\n📝 ' + h(note.note) : null]
    .filter(line => line !== null).join('\n');
}

/** Each agent's open leads, the most urgent first: asked to view today, new HOT, reminders due, other unanswered, then the
 * rest. In each group HOT comes first, then WARM, then Later, and within those whoever has waited longest. A Later lead past
 * its 2 days counts as WARM, so it is not forgotten; nothing passes a HOT lead by waiting.
 * The icon says what to do now: the score only while the lead is unanswered, ⏰ a reminder due, 📅 a viewing asked for today. */
function dhAgentOpenLeads_(agentId, rows, notes) {
  const c = dhLeadCol_, refs = dhAgentLeadRefs_(agentId), today = dhColomboDay_(0), oldest = dhDayBefore_(today, DH_AGENT_MORNING_DAYS);
  const priority = { HOT: 0, WARM: 1, COLD: 2 }, out = [], viewings = dhAvConfirmed_(agentId);
  rows.forEach((r, i) => {
    const status = r[c('Lead Status')] || 'new', id = r[c('Lead ID')];
    if (!Object.prototype.hasOwnProperty.call(refs, r[c('Property ID')]) || r[c('Redacted At')] || !r[c('Alert Key')] || DH_AGENT_CLOSED.indexOf(status) >= 0) return;
    const note = notes.find(n => n[0] === id && n[1] === agentId), followUp = note && dhIsDay_(note[3]) ? note[3] : '';
    const arrived = Date.parse(r[c('Date')]), day = Number.isFinite(arrived) ? new Date(arrived + 330 * 60000).toISOString().slice(0, 10) : '';
    const fresh = status === 'new' || status === 'follow-up';
    const saved = priority[r[c('Ai lead priority')]], late = fresh && saved === 2 && day && day < dhDayBefore_(today, 2);
    const score = late ? 'WARM' : r[c('Ai lead priority')], hot = fresh && saved === 0 && day >= oldest;
    let rank = 6, why = status, morning = false, icon = '';
    const booked = status === 'viewing booked' && viewings.find(v => v.leadId === id), bookedDay = booked ? new Date(booked.start + 330 * 60000).toISOString().slice(0, 10) : '';
    if (booked && booked.start > Date.now()) {
      const isToday = bookedDay === today; rank = isToday ? 0 : 4; morning = isToday; icon = isToday ? '📅' : '';
      why = 'viewing ' + (isToday ? 'today' : dhAvWhen_(booked.start).split(',')[0]) + ', ' + dhAvWhen_(booked.start).split(', ')[1] + (booked.answer === 'yes' ? ', they are coming' : isToday ? ', they have not answered yet' : '');
    } else if (booked) { rank = 2; morning = bookedDay >= oldest; icon = '🏠'; why = 'how did the viewing go?'; }
    else if (DH_AGENT_VIEWED.indexOf(status) < 0 && r[c('Preferred Date')] === today) { rank = 0; morning = true; why = 'asked to view today'; icon = hot ? '🔥' : '📅'; }
    else if (followUp && followUp <= today) {
      rank = hot ? 1 : 2; morning = followUp >= oldest; icon = '⏰';
      why = followUp === today ? 'follow up today' : 'reminder from ' + dhAgentShortDay_(followUp);
    } else if (fresh) {
      // After two weeks without a reply it no longer comes before people who are still waiting for a first answer.
      // An old one loses its 🔥 too, so it does not look urgent at the bottom of the list (the dashboard shows "Over 2 weeks old").
      morning = day >= oldest; rank = hot ? 1 : morning ? 3 : 5; icon = morning || !day ? (DH_LEAD_STYLE[score] || [''])[0] : '⌛';
      why = !morning && day ? 'over 2 weeks old, no reply yet (since ' + dhAgentShortDay_(day) + ')'
        : 'new, ' + (day === today ? 'arrived today' : 'waiting since ' + (day === dhDayBefore_(today, 1) ? 'yesterday' : day ? dhAgentShortDay_(day) : 'earlier'));
    } else if (followUp) { rank = 4; why = status + ', reminder ' + dhAgentShortDay_(followUp); }
    out.push({ id, key: r[c('Alert Key')], name: r[c('Customer Name')] || 'No name', about: refs[r[c('Property ID')]], why, morning, rank, icon, facts: dhLeadRowWhy_(r).slice(0, 2).join(', '),
      p: late ? 1 : saved === undefined ? 3 : saved, i });
  });
  return out.sort((a, b) => a.rank - b.rank || a.p - b.p || a.i - b.i);
}
/** One page of a list: leads from + 1 onwards, with a Show more button (kind all or day) while there are others. */
function dhAgentListMessage_(title, leads, from, size, kind, total) {
  const h = dhLeadHtml_, list = leads.slice(from, from + size), rows = [], left = leads.length - from - list.length;
  const buttons = list.map((l, i) => ({ text: (from + i + 1) + '. ' + l.name.slice(0, 22), callback_data: 'G|' + l.id + '|' + l.key + '|o' }));
  for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
  if (left > 0) rows.push([{ text: 'Show more (' + left + ')', callback_data: 'G|' + kind + '|' + (from + list.length) }]);
  else if (kind === 'day' && total > leads.length) rows.push([{ text: 'All my open leads', callback_data: 'G|all' }]);
  const text = title + '\n\n' + list.map((l, i) => (from + i + 1) + '. ' + (l.icon ? l.icon + ' ' : '') + '<b>' + h(l.name.slice(0, 60)) + '</b> · ' + h(l.why) +
    (l.facts ? '\n    ' + h(l.facts) : '') + '\n    ' + h(String(l.about).slice(0, 70))).join('\n') + '\n\nTap a name to open it.';
  return { text, markup: { inline_keyboard: rows } };
}
/** /leads, and the Show more and "All my open leads" buttons. today = only the leads of the morning list. */
function dhAgentLeadsCommand_(chat, agent, from, today) {
  const open = dhAgentOpenLeads_(agent.id, dhLeadRows_(dhLeadSheet_()), dhAgentRows_(dhAgentNoteSheet_(), DH_AGENT_NOTE_COLUMNS));
  const leads = today ? open.filter(l => l.morning) : open;
  // Leads answered since the last page make the list shorter: start again at the top instead of showing an empty page.
  const start = from > 0 && from < leads.length ? from : 0;
  if (!leads.length) dhTgSendVerified_(chat, today ? '✅ Nobody else is waiting for you today.' : '✅ You have no open leads right now. New enquiries arrive here straight away.');
  else {
    const m = dhAgentListMessage_((today ? '☀️ <b>Your day</b> · ' : '📋 <b>Your open leads</b> · ') + leads.length, leads, start, DH_AGENT_LIST_SHOWN, today ? 'day' : 'all', open.length);
    dhTgSendVerified_(chat, m.text, m.markup);
  }
  return { status: 'agent_leads_shown' };
}

function dhAgentMorningOffName_(agentId) { return 'AGENT_MORNING_OFF_' + agentId; }
/** /morning on | off */
function dhAgentMorningCommand_(chat, agent, text) {
  const props = PropertiesService.getScriptProperties(), name = dhAgentMorningOffName_(agent.id), word = (/^\/morning(?:@\w+)?\s+(on|off)\b/i.exec(text) || [])[1];
  if (word && word.toLowerCase() === 'off') props.setProperty(name, '1');
  else if (word) props.deleteProperty(name);
  const off = !!props.getProperty(name);
  dhTgSendVerified_(chat, off ? '🔕 The morning list is off. Send /morning on to get it again. New enquiries still arrive here.'
    : '☀️ The morning list is on. It comes after 8:30 am, only on days when you have something to do. Send /morning off to stop it.');
  return { status: off ? 'agent_morning_off' : 'agent_morning_on' };
}
/** Once a day, from dhLeadMaintenance_: one short list to each connected agent who has something to do today. */
function dhAgentMorning_(prefix) {
  if (dhBotFor_('agent') !== 'agent') return 0;
  const local = new Date(Date.now() + 330 * 60000), minutes = local.getUTCHours() * 60 + local.getUTCMinutes(), today = dhColomboDay_(0);
  const props = PropertiesService.getScriptProperties(), flag = prefix + 'AGENT_MORNING_DATE';
  if (minutes < DH_AGENT_MORNING_FROM || minutes >= DH_AGENT_MORNING_UNTIL || props.getProperty(flag) === today) return 0;
  // Marked first: if a run stops half way, nobody gets the list twice.
  props.setProperty(flag, today);
  const col = dhAgentTgCol_, agents = dhAgentTgRows_(dhAgentTgSheet_()).filter(x => x[col('Status')] === 'connected' && x[col('Chat ID')]);
  if (!agents.length) return 0;
  const rows = dhLeadRows_(dhLeadSheet_()), notes = dhAgentRows_(dhAgentNoteSheet_(), DH_AGENT_NOTE_COLUMNS);
  let sent = 0;
  agents.forEach(x => {
    const agentId = x[col('Agent ID')];
    try {
      if (!dhAgentApproved_(agentId) || props.getProperty(dhAgentMorningOffName_(agentId))) return;
      const open = dhAgentOpenLeads_(agentId, rows, notes), due = open.filter(l => l.morning);
      if (!due.length) return;
      // A long list says where to begin, not how far behind the agent is.
      const title = due.length > DH_AGENT_MORNING_SHOWN ? 'start with these ' + DH_AGENT_MORNING_SHOWN : due.length + (due.length === 1 ? ' person' : ' people') + ' to reply to';
      const m = dhAgentListMessage_('☀️ <b>Your day</b> · ' + title, due, 0, DH_AGENT_MORNING_SHOWN, 'day', open.length);
      if (dhTgSendVerified_(x[col('Chat ID')], m.text, m.markup, 'agent')) sent++;
    } catch (e) { log(agentId, 'AGENT_MORNING_FAILED'); }
  });
  return sent;
}
