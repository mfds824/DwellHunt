/* Owner approval of video viewing requests (virtual viewing system, Stage 3).
 *  - Every request gets a score out of 100 from the buyer's three answers (and a note), shown to the owner as a plain
 *    label with reasons ("Strong buyer: within a month, loan approved…") and the number underneath. The buyer never
 *    sees it, and it never blocks anyone: the owner decides.
 *  - The owner is asked on the Owners bot with ✅ Accept / ❌ Can't do this time (R|requestId|a|d). When several buyers
 *    ask for the same time, each message says how this request ranks. The owner sees the first name, where the buyer
 *    is, the answers and the note, never the phone number or email.
 *  - Accepting one request closes the others for that time. A buyer who is turned down, or whose request is not answered
 *    by its answer-by time (12 hours, or 1 hour before the viewing if sooner), gets a kind email with three other times.
 *  - Expiry runs from gateway "viewing_requests_tick" (Worker cron, OWNER_AVAILABILITY_SCHEDULE=on).
 * Stage 4 adds the video call link to the "accepted" emails. */
var DH_VR_SCORE = {
  timeline: { now: 35, '1-3': 26, '3-6': 14, later: 4 },
  payment: { cash: 30, 'loan-approved': 26, 'loan-applying': 14, 'not-yet': 5 },
  occupants: { family: 26, couple: 26, single: 24, company: 22, sharing: 12 },
  budget: { yes: 25, close: 15, no: 0 },
};

/** { score, label, reasons } from the answers. A short note to the owner adds a little. */
function dhVrScore_(answers, message) {
  const a = answers || {};
  let score = 0;
  ['timeline', 'payment', 'occupants', 'budget'].forEach(k => { if (DH_VR_SCORE[k][a[k]] !== undefined) score += DH_VR_SCORE[k][a[k]]; });
  if (String(message || '').trim().length >= 15) score += 10;
  score = Math.max(0, Math.min(100, score));
  const label = score >= 70 ? 'Strong buyer' : score >= 45 ? 'Good buyer' : 'Early stage';
  return { score, label, reasons: dhVrAnswerLines_(a) };
}
/** The owner must answer within 12 hours, or 1 hour before the viewing if that is sooner. */
function dhVrAnswerBy_(slot) {
  return new Date(Math.min(Date.now() + DH_VR_LEAD_HOURS * 3600000, Date.parse(slot) - 3600000)).toISOString().replace(/\.\d{3}Z$/, 'Z');
}
function dhVrPlace_(zone) {
  if (!zone || zone === 'Asia/Colombo') return 'in Sri Lanka';
  return 'from ' + zone.split('/').pop().replace(/_/g, ' ');
}
/** A time in the buyer's own time zone, with Sri Lanka time alongside. */
function dhVrBuyerTime_(iso, zone) {
  if (!zone || zone === 'Asia/Colombo') return dhVrSlText_(iso);
  let local = '';
  try { local = Utilities.formatDate(new Date(iso), zone, "EEE d MMM, HH:mm"); } catch (e) { return dhVrSlText_(iso); }
  return local + ' your time (' + dhVrSlText_(iso).replace(' Sri Lanka time', ' in Sri Lanka') + ')';
}
function dhVrFind_(id) {
  const s = dhVrSheet_(), col = dhVrCol_, rows = dhVrRows_(s), index = rows.findIndex(r => r[col('Request ID')] === id);
  return index < 0 ? null : { s, rows, index, row: index + 2, r: rows[index] };
}
function dhVrSet_(found, values) {
  Object.keys(values).forEach(k => { found.s.getRange(found.row, dhVrCol_(k) + 1).setValue(safeCell(values[k])); found.r[dhVrCol_(k)] = String(values[k]); });
}
function dhVrAnswers_(r) { try { return JSON.parse(r[dhVrCol_('Answers')] || '{}'); } catch (e) { return {}; } }
function dhVrFirstName_(r) { return String(r[dhVrCol_('Name')] || '').trim().split(/\s+/)[0] || 'The buyer'; }
/** Two viewings of a listing overlap in time (a visit is 1 hour, a video call 30 minutes). */
function dhVrOverlap_(a, b) {
  const col = dhVrCol_, as = Date.parse(a[col('Slot UTC')]), bs = Date.parse(b[col('Slot UTC')]);
  return a[col('Reference')] === b[col('Reference')] && as < bs + dhVrMinutes_(dhVrKind_(b)) * 60000 && bs < as + dhVrMinutes_(dhVrKind_(a)) * 60000;
}
/** Open requests for the same listing, kind and time, strongest first. */
function dhVrSameTime_(rows, r) {
  const col = dhVrCol_;
  return rows.filter(x => x[col('Reference')] === r[col('Reference')] && x[col('Slot UTC')] === r[col('Slot UTC')] && dhVrKind_(x) === dhVrKind_(r) && x[col('Status')] === 'requested')
    .sort((a, b) => Number(b[col('Score')]) - Number(a[col('Score')]) || String(a[col('Created At')]).localeCompare(String(b[col('Created At')])));
}

/** Asks the owner on the Owners bot. */
function dhVrOwnerAsk_(id) {
  const found = dhVrFind_(id), col = dhVrCol_, h = dhLeadHtml_;
  if (!found) return false;
  const r = found.r, listing = dhAvailListing_(r[col('Reference')]);
  if (!listing) { log(id, 'VR_OWNER_NOT_CONNECTED'); return false; }
  const answers = dhVrAnswers_(r), score = dhVrScore_(answers, r[col('Message')]);
  const same = dhVrSameTime_(found.rows, r), rank = same.findIndex(x => x[col('Request ID')] === id) + 1, visit = dhVrKind_(r) === 'visit';
  const text = [visit ? '🏠 <b>In-person visit request</b> (1 hour)' : '🎥 <b>Video viewing request</b>', '🏠 ' + h(listing.title) + ' (' + h(listing.reference) + ')',
    '🕑 <b>' + h(dhVrSlText_(r[col('Slot UTC')])) + '</b>', '',
    '👤 ' + h(dhVrFirstName_(r)) + ', ' + h(dhVrPlace_(r[col('Time Zone')])),
    '⭐ <b>' + h(score.label) + '</b> (DwellHunt check: ' + score.score + '/100)',
    score.reasons.map(x => '• ' + h(x)).join('\n'),
    r[col('Message')] ? '💬 "' + h(r[col('Message')]) + '"' : null, '',
    same.length > 1 ? '👥 ' + same.length + ' people asked for this time. This one is #' + rank + ' by DwellHunt\'s check. Accepting one turns the others down kindly.' : null,
    'Please answer by <b>' + h(dhVrSlText_(r[col('Answer By')])) + '</b>. If you don\'t, the time opens again and the buyer is offered other times.',
    visit ? '🔒 The buyer\'s phone and email stay private. If you accept, DwellHunt asks you for the address and directions to send them.'
      : '🔒 The buyer\'s phone and email stay private. DwellHunt sends you both the video call link. The buyer has agreed to keep their camera on; you may end the call if they don\'t.'].filter(x => x !== null).join('\n');
  const b = (t, op) => ({ text: t, callback_data: 'R|' + id + '|' + op });
  return dhTgSendVerified_(listing.contact.chat, text, { inline_keyboard: [[b('✅ Accept', 'a'), b('❌ Can\'t do this time', 'd')]] }, 'owner');
}

/** Owners bot buttons R|requestId|a or d. Only the listing's own chat may answer. */
function dhVrOwnerAction_(q) {
  const parts = String(q.data || '').split('|'), id = parts[1], op = parts[2];
  const fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  const found = /^VR-\d{4}-\d{4}$/.test(id || '') ? dhVrFind_(id) : null;
  const listing = found ? dhAvailListing_(found.r[dhVrCol_('Reference')]) : null;
  if (!listing || listing.contact.bot !== DH_TG_BOT_ || fromChat !== listing.contact.chat || String(q.from && q.from.id) !== fromChat) fail('UNAUTHORIZED_AGENT', 403);
  if (['a', 'd', 'x', 'X', 'k', 'g', 'm', 'u', 'n'].indexOf(op) < 0) fail('INVALID_AGENT_ACTION', 400);
  if (!dhAvailLive_()) { ack(q, 'Viewings are not open yet.'); return { ignored: true }; }
  // Stage 5 (ViewingReminders.gs): "I can't make it" on a confirmed viewing.
  if (op === 'x' || op === 'X' || op === 'k') return dhVrOwnerCancel_(q, found, listing, op, fromChat);
  // Stage 6 (ViewingFeedback.gs): how the viewing went.
  if ('gmun'.indexOf(op) >= 0) return dhVrOwnerRating_(q, found, listing, op, fromChat);
  const col = dhVrCol_, r = found.r, h = dhLeadHtml_, name = dhVrFirstName_(r), when = dhVrSlText_(r[col('Slot UTC')]);
  const done = label => { try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: label, callback_data: 'R|' + id + '|s' }]] } }); } catch (e) { log(id, 'VR_BUTTON_UPDATE_FAILED'); } };
  if (r[col('Status')] !== 'requested') { ack(q, r[col('Status')] === 'approved' ? 'You already accepted this one.' : 'This request is closed.'); return { ignored: true }; }
  const what = dhVrWhat_(dhVrKind_(r));
  if (op === 'a') {
    if (found.rows.some(x => x[col('Status')] === 'approved' && dhVrOverlap_(x, r))) {
      ack(q, 'You already accepted someone for this time.'); return { ignored: true };
    }
    dhVrSet_(found, { Status: 'approved', Decision: 'owner accepted ' + now(), 'Updated At': now() });
    // Any other open request at an overlapping time (either kind) is turned down kindly.
    found.rows.filter(x => x[col('Status')] === 'requested' && x[col('Request ID')] !== id && dhVrOverlap_(x, r)).forEach(x => dhVrClose_(x[col('Request ID')], 'taken'));
    done('✅ You accepted ' + name);
    if (dhVrKind_(r) === 'visit') { dhVrVisitAccepted_(found, listing, fromChat); ack(q, 'Accepted.'); return { status: 'vr_accepted' }; }
    dhTgSendVerified_(fromChat, '✅ Accepted: <b>' + h(when) + '</b> with ' + h(name) + '. DwellHunt will send you both the video call link, and you will get tips and a reminder on the day.');
    dhAdminSend_('✅ <b>Owner accepted a video viewing</b> · ' + h(id) + ' · ' + h(listing.reference) + '\n' + h(when) + ' · ' + h(r[col('Name')]));
    // Stage 4 (ViewingConfirm.gs): the video call link to both sides. If Meet fails, the buyer hears it was accepted and the link follows.
    if (!dhVrConfirm_(id)) {
      dhVrAcceptedEmail_(found.r, listing);
      dhAdminSend_('⚠️ <b>No video call link yet</b> for ' + h(id) + '. It is retried every few minutes, or send /vrconfirm ' + h(id));
    }
    ack(q, 'Accepted.');
    return { status: 'vr_accepted' };
  }
  dhVrClose_(id, 'declined');
  done('❌ You turned this time down');
  dhTgSendVerified_(fromChat, 'Thanks for letting us know. DwellHunt will offer ' + h(name) + ' your other times.');
  dhAdminSend_('❌ <b>Owner turned down ' + (what === 'video viewing' ? 'a video viewing' : 'an in-person visit') + '</b> · ' + h(id) + ' · ' + h(listing.reference) + '\n' + h(when));
  ack(q, 'Done.');
  return { status: 'vr_declined' };
}

/** Closes an open request (declined, taken by someone else, or not answered in time) and emails the buyer other times. */
function dhVrClose_(id, reason) {
  const found = dhVrFind_(id), col = dhVrCol_;
  if (!found || found.r[col('Status')] !== 'requested') return false;
  dhVrSet_(found, { Status: reason === 'expired' ? 'expired' : 'declined', Decision: reason + ' ' + now(), 'Updated At': now() });
  dhVrOtherTimesEmail_(found.r, reason);
  return true;
}
function dhVrOtherTimesEmail_(r, reason) {
  const col = dhVrCol_, id = r[col('Request ID')], email = r[col('Email')], zone = r[col('Time Zone')], reference = r[col('Reference')];
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && email !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(id, 'DEV_VR_EMAIL_SKIPPED'); return 'skipped'; }
  try {
    const listing = dhOwnerListingRow_(reference) || { title: reference }, site = cfg('WEBSITE_URL', 'https://mfds824.github.io/DwellHunt/').replace(/\/?$/, '/');
    const kind = dhVrKind_(r), what = dhVrWhat_(kind);
    const others = dhVrFreeSlots_(reference, kind).filter(x => x !== r[col('Slot UTC')]).slice(0, 3);
    const why = reason === 'owner-cancelled' ? 'Sorry, the owner can no longer make that time, so the ' + (kind === 'visit' ? 'visit' : 'viewing') + ' is cancelled.'
      : reason === 'taken' ? 'That time has just been booked by someone else.' : reason === 'expired' ? 'The owner could not confirm that time in time.' : 'The owner cannot do that time.';
    const link = site + '#owner-listing=' + reference;
    const text = ['Hi ' + dhVrFirstName_(r) + ',', '',
      'Thank you for asking for ' + (kind === 'visit' ? 'an in-person visit' : 'a video viewing') + ' of ' + listing.title + ' at ' + dhVrBuyerTime_(r[col('Slot UTC')], zone) + '. ' + why, '',
      others.length ? 'The owner is free at these times:\n' + others.map(x => '- ' + dhVrBuyerTime_(x, zone)).join('\n') + '\n\nBook one here: ' + link
        : 'The owner has no other times this week yet. You can check again here, or send an enquiry: ' + link, '',
      'Your request ' + id + ' is closed, so you can ask again for any time.', '', 'DwellHunt'].join('\n');
    MailApp.sendEmail({ to: email, subject: 'Other times for your ' + what + ': ' + listing.title, body: text, name: 'DwellHunt' });
    return now();
  } catch (e) { log(id, 'VR_EMAIL_FAILED'); return 'failed'; }
}
function dhVrAcceptedEmail_(r, listing) {
  const col = dhVrCol_, id = r[col('Request ID')], email = r[col('Email')];
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && email !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(id, 'DEV_VR_EMAIL_SKIPPED'); return 'skipped'; }
  try {
    const text = ['Hi ' + dhVrFirstName_(r) + ',', '',
      'Good news: the owner accepted your video viewing of ' + listing.title + '.', '',
      'When: ' + dhVrBuyerTime_(r[col('Slot UTC')], r[col('Time Zone')]) + '.', 'Request: ' + id, '',
      'We will email you the video call link before the viewing.', '',
      'Please remember: do not record the call, and never pay an advance or deposit before you or someone you trust has visited in person and a lawyer has checked the deed.', '',
      'DwellHunt'].join('\n');
    MailApp.sendEmail({ to: email, subject: 'Video viewing accepted: ' + listing.title, body: text, name: 'DwellHunt' });
    return now();
  } catch (e) { log(id, 'VR_EMAIL_FAILED'); return 'failed'; }
}

/** Gateway action "viewing_requests_tick": requests past their answer-by time are released. */
function dhVrTick_() {
  if (!dhAvailLive_()) return { httpStatus: 200, status: 'availability_off', processed: 0 };
  const col = dhVrCol_, h = dhLeadHtml_;
  let processed = 0, errors = 0;
  dhVrRows_(dhVrSheet_()).filter(r => r[col('Status')] === 'requested' && Date.parse(r[col('Answer By')]) <= Date.now()).slice(0, 25).forEach(r => {
    const id = r[col('Request ID')];
    try {
      if (!dhVrClose_(id, 'expired')) return;
      processed++;
      const when = dhVrSlText_(r[col('Slot UTC')]);
      const what = dhVrWhat_(dhVrKind_(r));
      dhOwnerNotify_(r[col('Reference')], '⌛ The ' + what + ' request from ' + h(dhVrFirstName_(r)) + ' for ' + h(when) + ' was not answered in time, so we offered them your other times.');
      dhAdminSend_('⌛ <b>' + h(what.charAt(0).toUpperCase() + what.slice(1)) + ' request expired</b> · ' + h(id) + ' · ' + h(r[col('Reference')]) + '\n' + h(when));
    } catch (e) { errors++; log(id, 'VR_EXPIRE_FAILED'); }
  });
  // Accepted viewings still waiting for their video call link.
  try { processed += dhVrRetryConfirmations_(); } catch (e) { errors++; log('', 'VR_CONFIRM_RETRY_FAILED'); }
  // Reminders: buyer the day before, owner on the morning, both about 10 minutes before (ViewingReminders.gs).
  try { processed += dhVrReminders_(); } catch (e) { errors++; log('', 'VR_REMINDERS_FAILED'); }
  // After the call: the owner's rating and the buyer's feedback request (ViewingFeedback.gs).
  try { processed += dhVrFeedbackDue_(); } catch (e) { errors++; log('', 'VR_FEEDBACK_FAILED'); }
  return { httpStatus: 200, status: 'viewing_requests_checked', processed, errors };
}
