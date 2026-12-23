/* Several buyers asking an agent for the same viewing time (agreed 2026-12-20).
 *  - The agent sees how many people asked for a time, best match first: the score, then who asked first. The agent always chooses.
 *  - "Confirm this time" emails that buyer, takes the time off all the agent's listings and offers the other buyers the agent's
 *    other free times. Nobody is told that others are waiting. The time stays open until the agent confirms.
 *  - About a day before, the buyer is asked by email whether they can still come (agent-viewing.html). "No" or "another time" opens
 *    the time again and tells the agent, who may choose someone else.
 *  - After the viewing the agent is asked once what happened.
 * One row per confirmed viewing; a row 'told taken' means that buyer was offered other times. No names or contact details here.
 * Gateway action: agent_viewing (the buyer's answer; the 64-character key from their email is the proof). */
var DH_AV_SHEET = 'DwellHunt_Agent_Viewings';
var DH_AV_COLUMNS = ['Lead ID', 'Agent ID', 'Reference', 'Start UTC', 'Kind', 'Status', 'Key', 'Created At', 'Check Sent', 'Answer', 'Answered At', 'Result Asked'];
var DH_AV_OPEN = ['new', 'follow-up', 'contacted', 'no answer'];
var DH_AV_CHECK_HOURS = 24, DH_AV_CHECK_LEAST = 3;   // the check goes out from 24 to 3 hours before
var DH_AV_FRESH_HOURS = 12;                          // no check so soon after the confirmation email
var DH_AV_DAY_FROM = 8, DH_AV_DAY_UNTIL = 20;        // emails and questions go out in the daytime, Sri Lanka

function dhAvSheet_() { return sheet(DH_AV_SHEET, DH_AV_COLUMNS); }
function dhAvCol_(name) { return DH_AV_COLUMNS.indexOf(name); }
function dhAvRows_() { return dhAgentRows_(dhAvSheet_(), DH_AV_COLUMNS); }
function dhAvMinutes_(kind) { return kind === 'visit' ? 60 : 30; }
function dhAvSet_(index, values) { const s = dhAvSheet_(); Object.keys(values).forEach(k => s.getRange(index + 2, dhAvCol_(k) + 1).setValue(safeCell(values[k]))); }

/** The exact time a saved enquiry asks for: { start, kind }, or null when it names no time. */
function dhAvAsked_(r) {
  const type = r[dhLeadCol_('Customer Type')], day = r[dhLeadCol_('Preferred Date')], start = dhLeadAt_(day, r[dhLeadCol_('Preferred Time')]);
  if (!Number.isFinite(start) || !dhIsDay_(day) || ['video_viewing', 'schedule_tour'].indexOf(type) < 0) return null;
  return { start, kind: type === 'video_viewing' ? 'video' : 'visit' };
}
/** "Sat 26 Dec, 10:00 am", Sri Lanka time. */
function dhAvWhen_(start) {
  const t = new Date(start + 330 * 60000), h = t.getUTCHours();
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][t.getUTCDay()] + ' ' + dhAgentShortDay_(t.toISOString().slice(0, 10)) + ', ' +
    (h % 12 || 12) + ':' + ('0' + t.getUTCMinutes()).slice(-2) + (h < 12 ? ' am' : ' pm');
}
function dhAvOverlap_(a, aKind, b, bKind) { return a < b + dhAvMinutes_(bKind) * 60000 && b < a + dhAvMinutes_(aKind) * 60000; }
/** An agent's confirmed viewings, as { leadId, start, kind, answer, index }. */
function dhAvConfirmed_(agentId, rows) {
  const c = dhAvCol_;
  return (rows || dhAvRows_()).map((r, index) => ({ r, index })).filter(x => x.r[c('Agent ID')] === agentId && x.r[c('Status')] === 'confirmed')
    .map(x => ({ leadId: x.r[c('Lead ID')], start: Date.parse(x.r[c('Start UTC')]), kind: x.r[c('Kind')], answer: x.r[c('Answer')], index: x.index }));
}
function dhAvSamePerson_(a, b) {
  const c = dhLeadCol_, email = a[c('Email')].toLowerCase(), phone = dhLeadPhoneKey_(a[c('Phone')]);
  return !!(email && b[c('Email')].toLowerCase() === email) || !!(phone && dhLeadPhoneKey_(b[c('Phone')]) === phone);
}
/** The agent's open enquiries for a time, best match first: the score, then who asked first. One entry per person. Someone who has
 * since asked about the same home for another time, or cancelled this one, no longer wants it. refs = the agent's own references. */
// memo (optional): one load of many leads works out each row's time, the cancellations and each time's list only once.
function dhAvWanting_(leads, refs, asked, av, memo) {
  const key = asked.start + '|' + asked.kind;
  if (memo && memo.want && memo.want[key]) return memo.want[key];
  const c = dhLeadCol_, ac = dhAvCol_;
  const cancelled = memo && memo.cancelled || (av || []).filter(x => x[ac('Status')].indexOf('cancelled') === 0).map(x => x[ac('Lead ID')]);
  const times = memo && memo.times || leads.map(dhAvAsked_);
  if (memo) { memo.cancelled = cancelled; memo.times = times; memo.want = memo.want || {}; }
  const found = leads.map((r, i) => ({ r, i, a: times[i] })).filter(x => x.a && Object.prototype.hasOwnProperty.call(refs, x.r[c('Property ID')]) && !x.r[c('Redacted At')] && x.r[c('Alert Key')] &&
    DH_AV_OPEN.indexOf(x.r[c('Lead Status')] || 'new') >= 0 && cancelled.indexOf(x.r[c('Lead ID')]) < 0 && dhAvOverlap_(x.a.start, x.a.kind, asked.start, asked.kind) &&
    !leads.some((y, j) => j > x.i && y[c('Property ID')] === x.r[c('Property ID')] && dhAvSamePerson_(x.r, y) && (b => b && !dhAvOverlap_(b.start, b.kind, asked.start, asked.kind))(times[j])))
    .sort((x, y) => Number(y.r[c('Ai lead score')]) - Number(x.r[c('Ai lead score')]) || x.i - y.i);
  const list = found.filter((x, i) => !found.slice(0, i).some(y => dhAvSamePerson_(y.r, x.r)));
  if (memo) memo.want[key] = list;
  return list;
}

/** What the agent can do about one enquiry's time now, for the buttons and the dashboard; null when there is nothing to say. */
function dhAvState_(agentId, r, leads, refs, av, memo) {
  const c = dhLeadCol_, ac = dhAvCol_, id = r[c('Lead ID')];
  const confirmed = memo ? (memo.confirmed = memo.confirmed || dhAvConfirmed_(agentId, av)) : dhAvConfirmed_(agentId, av), mine = confirmed.find(x => x.leadId === id);
  if (mine) return { confirmed: true, ahead: mine.start > Date.now(), when: dhAvWhen_(mine.start), answer: mine.answer, people: 0, start: mine.start, theirs: dhLeadTheirs_(mine.start, dhLeadZone_(r[c('Time Zone')])) };
  const asked = dhAvAsked_(r);
  if (!asked || asked.start <= Date.now() || DH_AV_OPEN.indexOf(r[c('Lead Status')] || 'new') < 0 ||
    av.some(x => x[ac('Lead ID')] === id && x[ac('Status')].indexOf('cancelled') === 0)) return null;
  const list = dhAvWanting_(leads, refs, asked, av, memo), iso = new Date(asked.start).toISOString();
  return { confirmed: false, when: dhAvWhen_(asked.start), taken: confirmed.some(x => dhAvOverlap_(x.start, x.kind, asked.start, asked.kind)),
    told: av.some(x => x[ac('Lead ID')] === id && x[ac('Status')] === 'told taken' && x[ac('Start UTC')] === iso), people: list.length, place: list.findIndex(x => x.r[c('Lead ID')] === id) + 1, answer: '', start: asked.start, theirs: dhLeadTheirs_(asked.start, dhLeadZone_(r[c('Time Zone')])) };
}
function dhAvStateNow_(agentId, r) { return dhAvState_(agentId, r, dhLeadRows_(dhLeadSheet_()), dhAgentLeadRefs_(agentId), dhAvRows_()); }

/** The lines under a Telegram enquiry when a time was chosen; '' when there is nothing to add. */
function dhAvAlertLines_(agentId, leadId) {
  const c = dhLeadCol_, leads = dhLeadRows_(dhLeadSheet_()), r = leads.find(x => x[c('Lead ID')] === leadId), refs = dhAgentLeadRefs_(agentId), av = dhAvRows_(), memo = {};
  const state = r && dhAvState_(agentId, r, leads, refs, av, memo);
  if (!state) return '';
  if (state.taken) return '⚠️ <b>You already confirmed someone for this time.</b> Please offer this buyer another one.';
  return state.people > 1 ? dhAvList_(dhAvWanting_(leads, refs, dhAvAsked_(r), av, memo), refs, state.when) : '';
}
function dhAvList_(list, refs, when) {
  const h = dhLeadHtml_, c = dhLeadCol_, homes = new Set(list.map(x => x.r[c('Property ID')])).size > 1;
  return '👥 <b>' + list.length + ' people asked for ' + h(when) + '</b>\n' + list.slice(0, 10).map((x, i) => (i + 1) + '. ' + (DH_LEAD_STYLE[x.r[c('Ai lead priority')]] || [''])[0] + ' ' +
    h((x.r[c('Customer Name')] || 'No name').slice(0, 40)) + (homes ? ' · ' + h(String(refs[x.r[c('Property ID')]]).slice(0, 40)) : '')).join('\n') + '\nBest match first. You choose.';
}

/** Free times of the same kind on a listing, the ones nearest to the time asked for. */
function dhAvOthers_(reference, kind, start) {
  const free = dhAgentSlotsPublic_(reference), near = x => Math.abs(Date.parse(x) - start);
  return (free ? free[kind === 'visit' ? 'visitSlots' : 'slots'] : []).slice().sort((a, b) => near(a) - near(b)).slice(0, 3).sort();
}
function dhAvListing_(reference) {
  const r = dhOwnerRows_(dhOwnerSheet_()).find(x => x[dhOwnerCol_('Reference')] === reference);
  return { title: (r && r[dhOwnerCol_('Title')]) || reference, link: dhAgentSite_() + '/#owner-listing=' + reference };
}
function dhAvFirst_(r) { return String(r[dhLeadCol_('Customer Name')] || '').trim().split(/\s+/)[0] || 'there'; }
/** The home, the time and the agent, as the short table in a buyer's email. The number only when the agent shows it on the site. */
function dhAvFacts_(agent, title, when) {
  let number = '';
  try { const p = dhProfileOf_(agent.id); number = p.showWhatsApp ? p.callPhone || String(agent.phone || '').replace(/\D/g, '') : ''; } catch (e) { log(agent.id, 'AGENT_NUMBER_UNAVAILABLE'); }
  return { facts: [['Home', title], ['Time', when + ' (Sri Lanka time)'], ['Agent', agent.name + (agent.agency && agent.agency !== agent.name ? ', ' + agent.agency : '')]].concat(number ? [['Phone', '+' + number]] : []) };
}
/** One look for every viewing email. A part is a sentence, { facts: [[label, value]] }, { list: [..] } or { link, label } (a button).
 * regards: 'Best' when the viewing goes ahead, otherwise 'Kind'. */
function dhAvMail_(r, subject, parts, regards) {
  const to = r[dhLeadCol_('Email')], id = r[dhLeadCol_('Lead ID')];
  if (!to) return 'no email';
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && to.toLowerCase() !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(id, 'DEV_AGENT_EMAIL_SKIPPED'); return 'skipped'; }
  try {
    const all = ['Hi ' + dhAvFirst_(r) + ','].concat(parts), p = 'margin:0 0 16px';
    const body = all.map(x => typeof x === 'string' ? x : x.facts ? x.facts.map(f => f[0] + ': ' + f[1]).join('\n') : x.list ? x.list.map(t => '- ' + t).join('\n') : x.label + ': ' + x.link)
      .concat((regards || 'Kind') + ' regards,\nThe DwellHunt team').join('\n\n');
    const html = '<div style="max-width:560px;font-family:Arial,sans-serif;font-size:15px;line-height:1.5;color:#0f1e33">' + all.map(x => typeof x === 'string' ? '<p style="' + p + '">' + esc(x) + '</p>'
      : x.facts ? '<table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;' + p + ';border:1px solid #d9dfe8;border-collapse:collapse">' + x.facts.map(f =>
        '<tr><td style="padding:8px 12px;width:64px;color:#5a6b82;vertical-align:top">' + esc(f[0]) + '</td><td style="padding:8px 12px;font-weight:bold">' + esc(f[1]) + '</td></tr>').join('') + '</table>'
      : x.list ? '<ul style="' + p + ';padding-left:22px">' + x.list.map(t => '<li style="margin:0 0 4px">' + esc(t) + '</li>').join('') + '</ul>'
      : '<p style="' + p + '"><a href="' + esc(x.link) + '" style="display:inline-block;padding:11px 20px;border-radius:8px;background:#0b2a4a;color:#ffffff;font-weight:bold;text-decoration:none">' + esc(x.label) + '</a></p>').join('')
      + '<p style="margin:24px 0 0">' + (regards || 'Kind') + ' regards,<br>The DwellHunt team</p></div>';
    MailApp.sendEmail({ to, subject, body, htmlBody: html, name: 'DwellHunt' });
    return now();
  } catch (e) { log(id, 'AGENT_VIEWING_EMAIL_FAILED'); return 'failed'; }
}
function dhAvPage_(leadId, key) {
  // The key stays in the # part, so it never reaches a web server's logs.
  return dhAgentSite_() + '/agent-viewing.html#id=' + encodeURIComponent(leadId) + '&k=' + key + (dhIsDevelopment_() ? '&api=dev' : '');
}
function dhAvOtherTimes_(agent, reference, kind, start) {
  const times = dhAvOthers_(reference, kind, start), link = dhAvListing_(reference).link;
  return times.length ? ['Would another time suit you? ' + agent.name + ' is free at these times (Sri Lanka time):', { list: times.map(x => dhAvWhen_(Date.parse(x))) }, { label: 'Choose a new time', link },
    'If none of these suit you, choose "None of these times work?" on the page and name another day.']
    : ['There are no other free times on the page just now, but you are welcome to ask for another day.', { label: 'Ask for another day', link }];
}
function dhAvLeadSet_(s, index, values) { Object.keys(values).forEach(k => s.getRange(index + 2, dhLeadCol_(k) + 1).setValue(values[k])); }

/** The agent confirms the time one buyer asked for. Returns { error } or { when, emailed, others }. The caller has checked whose lead it is. */
function dhAvConfirm_(agent, s, index) {
  const c = dhLeadCol_, ac = dhAvCol_, leads = dhLeadRows_(s), r = leads[index], id = r[c('Lead ID')], reference = r[c('Property ID')], av = dhAvRows_(), refs = dhAgentLeadRefs_(agent.id);
  const state = dhAvState_(agent.id, r, leads, refs, av), asked = dhAvAsked_(r);
  if (state && state.confirmed) return { error: 'ALREADY_CONFIRMED' };
  if (!state) return { error: asked && asked.start <= Date.now() ? 'TIME_PASSED' : 'INVALID_REQUEST' };
  if (state.taken) return { error: 'TIME_TAKEN' };
  const others = dhAvWanting_(leads, refs, asked, av).filter(x => x.r[c('Lead ID')] !== id && !dhAvSamePerson_(r, x.r));
  const iso = new Date(asked.start).toISOString(), key = token(), at = now(), sheetAv = dhAvSheet_();
  // Saved before any email goes out: a second press, or another buyer, finds the time taken.
  sheetAv.appendRow([id, agent.id, reference, iso, asked.kind, 'confirmed', key, at, '', '', '', ''].map(safeCell));
  dhAvLeadSet_(s, index, Object.assign({ 'Lead Status': 'viewing booked', 'Outcome': 'viewing booked', 'Outcome At': at }, r[c('Status Updated At')] ? {} : { 'Status Updated At': at }));
  const visit = asked.kind === 'visit', listing = dhAvListing_(reference), what = visit ? 'visit' : 'video viewing';
  const sent = dhAvMail_(r, 'Confirmed: your ' + what + ', ' + state.when, [
    'Good news! ' + agent.name + ' has confirmed your ' + what + '.', dhAvFacts_(agent, listing.title, state.when),
    (visit ? 'The visit takes about 1 hour. ' : 'The call takes about 30 minutes. ') + agent.name + (visit ? ' will send you the address and directions.' : ' will call you on video or send you a link.'),
    'If your plans change, please let us know here, so ' + agent.name + ' is not left waiting.', { label: 'Change or cancel', link: dhAvPage_(id, key) },
    'To stay safe, please do not pay an advance or deposit until you, or someone you trust, have seen the home. A lawyer should check the deed first.'], 'Best');
  let told = 0, missed = 0;
  others.forEach(x => {
    const leadId = x.r[c('Lead ID')], before = av.some(y => y[ac('Lead ID')] === leadId && y[ac('Start UTC')] === iso && y[ac('Status')] === 'told taken');
    if (before) return;
    const ref = x.r[c('Property ID')], home = dhAvListing_(ref);
    const ok = dhAvMail_(x.r, 'Another time for ' + home.title + '?', ['Thank you for asking to see ' + home.title + '. We are sorry, but ' + state.when + ' is no longer free.']
      .concat(dhAvOtherTimes_(agent, ref, x.a.kind, asked.start)));
    if (ok === 'failed' || ok === 'no email') { missed++; return; }
    told++;
    sheetAv.appendRow([leadId, agent.id, ref, iso, x.a.kind, 'told taken', '', now(), '', '', '', ''].map(safeCell));
  });
  return { when: state.when, emailed: ['failed', 'no email'].indexOf(sent) < 0, others: told, missed };
}
/** What the agent reads after confirming. */
function dhAvConfirmedText_(r, done) {
  const h = dhLeadHtml_, name = h(r[dhLeadCol_('Customer Name')] || 'The buyer'), visit = r[dhLeadCol_('Customer Type')] === 'schedule_tour';
  return ['✅ <b>Confirmed: ' + h(done.when) + '</b> with ' + name, done.emailed ? '✉️ We emailed ' + name + '.' : '⚠️ We could not email ' + name + '. Please tell them yourself.',
    '📅 This time is now off all your listings.', done.others ? '👥 ' + done.others + (done.others === 1 ? ' other buyer was' : ' other buyers were') + ' offered your other free times.' : null,
    done.missed ? '⚠️ ' + done.missed + (done.missed === 1 ? ' other buyer' : ' other buyers') + ' could not be emailed. Please message them.' : null, '',
    '👉 Please send ' + name + (visit ? ' the address and directions.' : ' your video call link, or say you will call on WhatsApp.')].filter(x => x !== null).join('\n');
}

/** Ends a confirmed viewing. by = 'buyer' or 'agent'. The lead goes back to the agent's list for today. The time is free again
 * after a buyer cancels; when the agent cannot make it, dhAvBusy_ marks it busy. */
function dhAvCancel_(viewing, s, index, agentId, by, answer) {
  dhAvSet_(viewing.index, { Status: 'cancelled by ' + by, Answer: answer || viewing.answer, 'Answered At': now() });
  // A lead the agent has already closed or moved on stays as it is.
  if (index < 0 || dhLeadRows_(s)[index][dhLeadCol_('Lead Status')] !== 'viewing booked') return;
  dhAvLeadSet_(s, index, { 'Lead Status': 'contacted', 'Outcome': '', 'Outcome At': '' });
  dhAgentNoteSave_(agentId, dhLeadRows_(s)[index][dhLeadCol_('Lead ID')], { followUp: dhColomboDay_(0) });
}
/** Marks a viewing's time as busy in the agent's own times, so nobody else is offered it. The agent can free it on the Times page. */
function dhAvBusy_(agentId, start, kind) {
  const s = dhAgentTimesSheet_(), rows = dhAgentRows_(s, DH_AGENT_TIMES_COLUMNS), i = rows.findIndex(r => r[0] === agentId);
  if (i < 0) return;
  try {
    const times = dhAgentTimesClean_(JSON.parse(rows[i][1])), half = [];
    for (let x = 0; x < dhAvMinutes_(kind); x += 30) { const d = new Date(start + (330 + x) * 60000); half.push(d.toISOString().slice(0, 10) + '-' + (d.getUTCHours() * 60 + d.getUTCMinutes())); }
    times.busy = half.concat(times.busy.filter(k => half.indexOf(k) < 0));
    s.getRange(i + 2, 1, 1, 3).setValues([[agentId, JSON.stringify(dhAgentTimesClean_(times)), now()].map(safeCell)]);
  } catch (e) { log(agentId, 'AGENT_BUSY_NOT_SAVED'); }
}
/** The agent cannot make a confirmed viewing: the time becomes busy, and the buyer is told and offered other times. Returns { error } or { when, emailed }. */
function dhAvAgentCancel_(agent, s, index) {
  const c = dhLeadCol_, r = dhLeadRows_(s)[index], viewing = dhAvConfirmed_(agent.id).find(x => x.leadId === r[c('Lead ID')]);
  if (!viewing) return { error: 'INVALID_REQUEST' };
  if (viewing.start <= Date.now()) return { error: 'TIME_PASSED' };
  dhAvCancel_(viewing, s, index, agent.id, 'agent');
  dhAvBusy_(agent.id, viewing.start, viewing.kind);
  const reference = r[c('Property ID')], home = dhAvListing_(reference), when = dhAvWhen_(viewing.start);
  const sent = dhAvMail_(r, 'Cancelled: your viewing on ' + when, [
    'We are sorry. ' + agent.name + ' can no longer make this time, so your ' + (viewing.kind === 'visit' ? 'visit' : 'video viewing') + ' has been cancelled.', dhAvFacts_(agent, home.title, when)]
    .concat(dhAvOtherTimes_(agent, reference, viewing.kind, viewing.start), 'Thank you for your patience.'));
  return { when, emailed: ['failed', 'no email'].indexOf(sent) < 0 };
}

/** Telegram: b = ask before confirming, by = confirm, bn = back, g = who asked for this time, z / zy = cancel. null for anything else. */
function dhAvTelegram_(q, agent, s, index, r, op) {
  if (['b', 'by', 'bn', 'g', 'z', 'zy'].indexOf(op) < 0) return null;
  const c = dhLeadCol_, id = r[c('Lead ID')], key = r[c('Alert Key')], chat = String(q.message.chat.id), phone = r[c('Phone')];
  const show = extra => { const now_ = dhLeadRows_(s)[index]; dhAgentLeadShow_(q, id, key, now_[c('Lead Status')] || 'new', Object.assign({ phone, text: dhAgentWaText_(agent, now_), followUp: dhAgentNote_(agent.id, id).followUp, time: dhAvStateNow_(agent.id, now_) }, extra)); };
  const why = { TIME_TAKEN: 'You already confirmed someone for this time.', TIME_PASSED: 'This time has passed.', ALREADY_CONFIRMED: 'Already confirmed.' };
  if (op === 'bn') { show(); ack(q, 'Nothing changed.'); return { ignored: true }; }
  if (op === 'g') {
    const leads = dhLeadRows_(s), refs = dhAgentLeadRefs_(agent.id), asked = dhAvAsked_(r), list = asked ? dhAvWanting_(leads, refs, asked, dhAvRows_()) : [];
    ack(q, list.length ? 'Best match first' : 'Nobody else is waiting for this time.');
    if (!list.length) return { ignored: true };
    const rows = [], buttons = list.slice(0, 10).map((x, i) => ({ text: (i + 1) + '. ' + (x.r[c('Customer Name')] || 'No name').slice(0, 22), callback_data: 'G|' + x.r[c('Lead ID')] + '|' + x.r[c('Alert Key')] + '|o' }));
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
    dhTgSendVerified_(chat, dhAvList_(list, refs, dhAvWhen_(asked.start)) + '\n\nTap a name to open it.', { inline_keyboard: rows });
    return { status: 'agent_time_list' };
  }
  const state = dhAvStateNow_(agent.id, r);
  if (op === 'b') {
    if (!state || state.confirmed || state.taken) { show(); ack(q, state && state.taken ? why.TIME_TAKEN : state ? why.ALREADY_CONFIRMED : why.TIME_PASSED); return { ignored: true }; }
    show({ sure: 'confirm' }); ack(q, state.people > 1 ? 'The others will be offered your other free times.' : 'We will email the buyer.');
    return { status: 'agent_time_asked' };
  }
  if (op === 'z') {
    if (!state || !state.confirmed || !state.ahead) { show(); ack(q, 'This viewing cannot be cancelled now.'); return { ignored: true }; }
    show({ sure: 'cancel' }); ack(q, 'The buyer will be told.');
    return { status: 'agent_cancel_asked' };
  }
  const done = op === 'by' ? dhAvConfirm_(agent, s, index) : dhAvAgentCancel_(agent, s, index);
  show();
  if (done.error) { ack(q, why[done.error] || 'This can no longer be changed.'); return { ignored: true }; }
  ack(q, op === 'by' ? 'Confirmed.' : 'Cancelled.');
  dhTgSendVerified_(chat, op === 'by' ? dhAvConfirmedText_(r, done) : '❌ <b>Cancelled: ' + dhLeadHtml_(done.when) + '</b>\n' +
    (done.emailed ? 'We told the buyer and offered your other free times.' : '⚠️ We could not email the buyer. Please tell them yourself.') + '\nThis time is now marked busy, so no one else can ask for it. If you are free after all, change it under Times on your dashboard.');
  return { status: op === 'by' ? 'agent_time_confirmed' : 'agent_time_cancelled' };
}

/** Gateway action agent_viewing: the buyer's page. Opening it changes nothing; yes, no and change do. */
function dhAvAnswer_(p) {
  const id = String(p.id || ''), op = String(p.op || ''), c = dhAvCol_, rows = dhAvRows_();
  if (['get', 'yes', 'no', 'change'].indexOf(op) < 0) fail('INVALID_REQUEST', 422);
  const index = rows.findIndex(r => r[c('Lead ID')] === id && r[c('Key')] && equal(p.key, r[c('Key')]));
  if (!id || index < 0) fail('LINK_INVALID', 403);
  const r = rows[index], agentId = r[c('Agent ID')], start = Date.parse(r[c('Start UTC')]), reference = r[c('Reference')], agent = dhAgentApproved_(agentId);
  const answer = (status, said) => ({ httpStatus: 200, status: status === 'confirmed' && start <= Date.now() ? 'past' : status.split(' ')[0], answer: said, title: dhAvListing_(reference).title, reference,
    start: r[c('Start UTC')], kind: r[c('Kind')], agent: agent ? agent.name : '' });
  if (op === 'get') return answer(r[c('Status')], r[c('Answer')]);
  if (r[c('Status')] !== 'confirmed' || start <= Date.now()) fail('CANNOT_CHANGE', 409);
  const s = dhLeadSheet_(), leads = dhLeadRows_(s), at = leads.findIndex(x => x[dhLeadCol_('Lead ID')] === id), lead = at < 0 ? null : leads[at], chat = dhAgentChat_(agentId);
  const h = dhLeadHtml_, name = h((lead && lead[dhLeadCol_('Customer Name')]) || 'The buyer'), when = h(dhAvWhen_(start)), key = lead ? lead[dhLeadCol_('Alert Key')] : '';
  // Telegram first, the agent's email when Telegram is not connected, so a cancelled viewing is never missed.
  const tell = (html, buttons) => {
    let sent = false;
    try { sent = !!chat && dhTgSendVerified_(chat, html, buttons, 'agent'); } catch (e) { log(id, 'AGENT_VIEWING_TELEGRAM_FAILED'); }
    if (!sent && agent) dhAgentMail_(id, agent.email, 'Viewing on ' + dhAvWhen_(start), 'Hi ' + agent.name + ',\n\n' + html.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&') + '\n\nDwellHunt');
  };
  if (op === 'yes') {
    if (r[c('Answer')] !== 'yes') { dhAvSet_(index, { Answer: 'yes', 'Answered At': now() }); tell('👍 <b>' + name + ' is coming</b>\n' + when); }
    return answer('confirmed', 'yes');
  }
  dhAvCancel_({ index, answer: '' }, s, at, agentId, 'buyer', op);
  const waiting = lead ? dhAvWanting_(leads, dhAgentLeadRefs_(agentId), dhAvAsked_(lead) || { start, kind: r[c('Kind')] }, dhAvRows_()).filter(x => x.r[dhLeadCol_('Lead ID')] !== id).length : 0;
  tell((op === 'no' ? '❌ <b>' + name + ' cannot come</b>' : '🔁 <b>' + name + ' needs another time</b>') + '\n' + when + '\nThis time is free on your listings again.' +
    (op === 'change' ? ' They were asked to choose a new one.' : '') + (waiting ? '\n\n👥 ' + waiting + (waiting === 1 ? ' other person' : ' other people') + ' asked for this time.' : ''),
    waiting && key ? { inline_keyboard: [[{ text: '👥 See who asked for this time', callback_data: 'G|' + id + '|' + key + '|g' }]] } : undefined);
  return answer('cancelled', op);
}

/** Every few minutes, from dhLeadMaintenance_: the day-before question to buyers, and "how did it go?" to agents. */
function dhAvTick_() {
  const hour = new Date(Date.now() + 330 * 60000).getUTCHours(), t = Date.now(), c = dhAvCol_, rows = dhAvRows_();
  if (hour < DH_AV_DAY_FROM || hour >= DH_AV_DAY_UNTIL || !rows.some(r => r[c('Status')] === 'confirmed')) return 0;
  const s = dhLeadSheet_(), leads = dhLeadRows_(s), lc = dhLeadCol_;
  let sent = 0;
  rows.forEach((r, index) => {
    const start = Date.parse(r[c('Start UTC')]), id = r[c('Lead ID')], left = (start - t) / 3600000, agentId = r[c('Agent ID')];
    if (r[c('Status')] !== 'confirmed' || sent >= 25) return;
    const check = !r[c('Check Sent')] && !r[c('Answer')] && left <= DH_AV_CHECK_HOURS && left >= DH_AV_CHECK_LEAST && t - Date.parse(r[c('Created At')]) >= DH_AV_FRESH_HOURS * 3600000;
    const over = -left - dhAvMinutes_(r[c('Kind')]) / 60, ask = !r[c('Result Asked')] && over >= 1 && over < 72;
    if (!check && !ask) return;
    try {
      const lead = leads.find(x => x[lc('Lead ID')] === id), agent = dhAgentApproved_(agentId);
      // Marked first: if a run stops half way, nobody is asked twice.
      dhAvSet_(index, check ? { 'Check Sent': now() } : { 'Result Asked': now() });
      if (!lead || !agent || lead[lc('Redacted At')] || lead[lc('Lead Status')] !== 'viewing booked') return;
      if (check) {
        const what = r[c('Kind')] === 'visit' ? 'visit' : 'video viewing', when = dhAvWhen_(start);
        dhAvMail_(lead, 'Can you still make it? ' + when, ['Your ' + what + ' with ' + agent.name + ' is coming up. Can you still make it?', dhAvFacts_(agent, dhAvListing_(r[c('Reference')]).title, when),
          'Please tap the button and choose: Yes, I need another time, or I can\'t come. It takes a few seconds.', { label: 'Answer now', link: dhAvPage_(id, r[c('Key')]) },
          'If your plans have changed, that is fine. Telling us helps ' + agent.name + ' plan the day.'], 'Best');
      } else {
        const chat = dhAgentChat_(agentId);
        if (!chat || dhBotFor_('agent') !== 'agent') return;
        dhTgSendVerified_(chat, '🏠 <b>How did the viewing go?</b>\n' + dhLeadHtml_(lead[lc('Customer Name')] || 'The buyer') + ' · ' + dhLeadHtml_(dhAvWhen_(start)) + '\n' + dhLeadHtml_(dhAvListing_(r[c('Reference')]).title),
          dhAgentLeadButtons_(id, lead[lc('Alert Key')], 'viewing booked', { phone: lead[lc('Phone')], time: { confirmed: true, ahead: false, when: dhAvWhen_(start) } }), 'agent');
      }
      sent++;
    } catch (e) { log(id, 'AGENT_VIEWING_TICK_FAILED'); }
  });
  return sent;
}
