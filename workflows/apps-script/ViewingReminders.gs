/* Reminders and cancellations for confirmed video viewings (virtual viewing system, Stage 5).
 *  - Buyer: an email at 08:00 in the buyer's own time zone on the day before, with the link and a one-click
 *    "cancel or choose another time" page (video-viewing.html). No reply is needed.
 *  - Owner: at 08:00 Sri Lanka time on the day, the Owners bot sends camera and safety tips with an "Open video call"
 *    button and "I can't make it" (asks once more before cancelling).
 *  - About 10 minutes before: the owner gets a one-tap Join button and the buyer a short "starting soon" email.
 *  - A buyer who cancels frees the time and the owner is told on Telegram; an owner who cancels has the buyer offered
 *    their other times. All of it runs from viewing_requests_tick (Worker cron, schedule flag on).
 * Gateway "viewing_manage" { id, key, op: get | cancel } serves the buyer's page; the key is the request's Manage Key. */

/** Year, month, day, hour and minute of a moment in a time zone, or null if the zone is unknown. */
function dhVrZoneParts_(ms, zone) {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
    const g = t => Number((parts.find(p => p.type === t) || {}).value);
    const out = { y: g('year'), m: g('month'), d: g('day'), h: g('hour') % 24, min: g('minute') };
    return isNaN(out.y + out.m + out.d + out.h + out.min) ? null : out;
  } catch (e) { return null; }
}
/** A local wall-clock time in a zone, as a UTC moment (ms). */
function dhVrLocalToUtc_(zone, y, m, d, h, min) {
  const want = Date.UTC(y, m - 1, d, h, min);
  let guess = want;
  for (let i = 0; i < 3; i++) {
    const p = dhVrZoneParts_(guess, zone);
    if (!p) return want - 330 * 60000;
    guess += want - Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  }
  return guess;
}
/** 08:00 in the buyer's zone on the day before the viewing. */
function dhVrBuyerReminderAt_(slot, zone) {
  const z = dhVrZoneParts_(Date.parse(slot), zone) ? zone : 'Asia/Colombo', p = dhVrZoneParts_(Date.parse(slot), z);
  const before = new Date(Date.UTC(p.y, p.m - 1, p.d) - 86400000);
  return dhVrLocalToUtc_(z, before.getUTCFullYear(), before.getUTCMonth() + 1, before.getUTCDate(), 8, 0);
}
/** 08:00 Sri Lanka time on the day of the viewing. */
function dhVrOwnerReminderAt_(slot) {
  const t = new Date(Date.parse(slot) + 330 * 60000);
  return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), 8, 0) - 330 * 60000;
}
function dhVrManageUrl_(id, key) {
  const site = cfg('WEBSITE_URL', 'https://mfds824.github.io/DwellHunt/').replace(/\/?$/, '/');
  // The key stays in the # part, so it never reaches a web server's logs.
  return site + 'video-viewing.html#id=' + encodeURIComponent(id) + '&k=' + key + (dhIsDevelopment_() ? '&api=dev' : '');
}
function dhVrDevSkip_(r) {
  const email = r[dhVrCol_('Email')];
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && email !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(r[dhVrCol_('Request ID')], 'DEV_VR_EMAIL_SKIPPED'); return true; }
  return false;
}

/** Sends the reminders that are due. Returns how many messages went out. */
function dhVrReminders_() {
  const col = dhVrCol_, t = Date.now();
  let sent = 0;
  dhVrRows_(dhVrSheet_()).filter(r => r[col('Status')] === 'approved' && r[col('Confirmed At')] && Date.parse(r[col('Slot UTC')]) > t - 15 * 60000).slice(0, 50).forEach(r => {
    const id = r[col('Request ID')], slot = Date.parse(r[col('Slot UTC')]), found = () => dhVrFind_(id);
    try {
      const buyerAt = dhVrBuyerReminderAt_(r[col('Slot UTC')], r[col('Time Zone')]);
      // Only if the confirmation came before 08:00 the day before; otherwise it was just sent.
      if (!r[col('Buyer Reminded')] && t >= buyerAt && slot - t > 2 * 3600000 && Date.parse(r[col('Confirmed At')]) < buyerAt) {
        dhVrBuyerReminder_(r); dhVrSet_(found(), { 'Buyer Reminded': now() }); sent++;
      }
      if (!r[col('Owner Reminded')] && t >= dhVrOwnerReminderAt_(r[col('Slot UTC')]) && slot - t > 15 * 60000) {
        dhVrOwnerReminder_(r); dhVrSet_(found(), { 'Owner Reminded': now() }); sent++;
      }
      if (!r[col('Join Sent')] && t >= slot - 12 * 60000 && t < slot + 15 * 60000) {
        // Visits have no call to join; the step is only marked done.
        if (dhVrKind_(r) === 'video') { dhVrJoinNow_(r); sent++; }
        dhVrSet_(found(), { 'Join Sent': now() });
      }
    } catch (e) { log(id, 'VR_REMINDER_FAILED'); }
  });
  return sent;
}
function dhVrBuyerReminder_(r) {
  if (dhVrDevSkip_(r)) return 'skipped';
  const col = dhVrCol_, id = r[col('Request ID')], listing = dhOwnerListingRow_(r[col('Reference')]) || { title: r[col('Reference')] };
  if (dhVrKind_(r) === 'visit') {
    MailApp.sendEmail({ to: r[col('Email')], subject: 'Tomorrow: visit to ' + listing.title, name: 'DwellHunt', body: ['Hi ' + dhVrFirstName_(r) + ',', '',
      'A reminder: your in-person visit to ' + listing.title + ' is tomorrow.', '',
      'When: ' + dhVrBuyerTime_(r[col('Slot UTC')], r[col('Time Zone')]) + ' (1 hour)',
      r[col('Address')] ? 'Address and directions from the owner:\n' + r[col('Address')] : 'The owner has not sent the address yet. We will email it to you as soon as they do.', '',
      'Tips: bring someone with you if you can, and check the water, the road, parking, noise and the view.', '',
      'Can\'t make it? Cancel or choose another time here, no need to reply: ' + dhVrManageUrl_(id, r[col('Manage Key')]), '',
      'Never pay an advance, deposit or "holding fee" at the visit, and not before a lawyer has checked the deed.', '', 'DwellHunt'].join('\n') });
    return now();
  }
  const uri = r[col('Meet Link')], manage = dhVrManageUrl_(id, r[col('Manage Key')]);
  const text = ['Hi ' + dhVrFirstName_(r) + ',', '',
    'A reminder: your video viewing of ' + listing.title + ' is tomorrow.', '',
    'When: ' + dhVrBuyerTime_(r[col('Slot UTC')], r[col('Time Zone')]) + ' (30 minutes)', 'Join the video call: ' + uri, '',
    'Tips: find a quiet spot with good internet, and write down what you want to see or ask (water, parking, the road, noise, the view).', '',
    'Can\'t make it? Cancel or choose another time here, no need to reply: ' + manage, '',
    'Do not record the call, and never pay an advance before an in-person visit and a lawyer\'s deed check.', '', 'DwellHunt'].join('\n');
  MailApp.sendEmail({ to: r[col('Email')], subject: 'Tomorrow: video viewing of ' + listing.title, body: text, name: 'DwellHunt' });
  return now();
}
var DH_VR_OWNER_TIPS = ['<b>Before the call</b>',
  '🔋 Charge your phone and use Wi-Fi if you can.',
  '📱 Hold the phone sideways and walk slowly, starting from the gate.',
  '💡 Open the curtains and switch the lights on.', '',
  '<b>Stay safe</b>',
  '🔒 Put away valuables, documents and family photos.',
  '🚫 Never show the safe, the alarm panel, CCTV screens or keys.',
  '🤐 Do not say when the house is usually empty.',
  '👥 Have someone at home with you, and end the call if anything feels wrong.'];
var DH_VR_VISIT_TIPS = ['<b>Before the visit</b>',
  '🧹 Open the curtains, switch the lights on and tidy the main rooms.',
  '📄 Have the bills and paperwork you would like to show ready, but do not hand over originals.', '',
  '<b>Stay safe</b>',
  '👥 Have someone at home with you, and stay with the buyer the whole time.',
  '🔒 Put away valuables, documents, keys and family photos.',
  '🚫 Never show the safe, the alarm panel or CCTV screens.',
  '🤐 Do not say when the house is usually empty, and end the visit if anything feels wrong.'];
function dhVrOwnerReminder_(r) {
  const col = dhVrCol_, h = dhLeadHtml_, id = r[col('Request ID')], listing = dhAvailListing_(r[col('Reference')]);
  if (!listing) return false;
  const time = dhVrSlText_(r[col('Slot UTC')]).replace(/^.*, /, '').replace(' Sri Lanka time', '');
  if (dhVrKind_(r) === 'visit') {
    const ok = dhTgSendVerified_(listing.contact.chat, ['🏠 <b>In-person visit today at ' + h(time) + '</b> with ' + h(dhVrFirstName_(r)) + ' (1 hour)',
      '🏠 ' + h(listing.title) + ' (' + h(listing.reference) + ')', ''].concat(DH_VR_VISIT_TIPS).join('\n'),
      { inline_keyboard: [[{ text: '❌ I can\'t make it', callback_data: 'R|' + id + '|x' }]] }, 'owner');
    // No address yet: ask again, and tell the team.
    if (!r[col('Address At')]) {
      dhVrAskAddress_(r, listing, listing.contact.chat);
      dhAdminSend_('⚠️ <b>No visit address yet</b> · ' + h(id) + ' · ' + h(listing.reference) + ' today at ' + h(time) + '. The owner was asked again.');
    }
    return ok;
  }
  return dhTgSendVerified_(listing.contact.chat, ['📹 <b>Video viewing today at ' + h(time) + '</b> with ' + h(dhVrFirstName_(r)),
    '🏠 ' + h(listing.title) + ' (' + h(listing.reference) + ')', ''].concat(DH_VR_OWNER_TIPS).join('\n'),
    { inline_keyboard: [[{ text: '🎥 Open video call', url: r[col('Meet Link')] }], [{ text: '❌ I can\'t make it', callback_data: 'R|' + id + '|x' }]] }, 'owner');
}
function dhVrJoinNow_(r) {
  const col = dhVrCol_, h = dhLeadHtml_, uri = r[col('Meet Link')], listing = dhAvailListing_(r[col('Reference')]);
  if (listing) dhTgSendVerified_(listing.contact.chat, '⏰ <b>Your video viewing with ' + h(dhVrFirstName_(r)) + ' starts in about 10 minutes.</b>\nTap to join and wait for them.',
    { inline_keyboard: [[{ text: '🎥 Join now', url: uri }]] }, 'owner');
  if (!dhVrDevSkip_(r)) {
    const title = (dhOwnerListingRow_(r[col('Reference')]) || { title: '' }).title;
    MailApp.sendEmail({ to: r[col('Email')], subject: 'Starting soon: video viewing of ' + title, name: 'DwellHunt',
      body: 'Hi ' + dhVrFirstName_(r) + ',\n\nYour video viewing starts in about 10 minutes.\n\nJoin here: ' + uri + '\n\nDwellHunt' });
  }
  return true;
}

/** Owners bot: "I can't make it" (x) asks once more; "Yes, cancel it" (X) cancels; "No, keep it" (k) does nothing. */
function dhVrOwnerCancel_(q, found, listing, op, chat) {
  const col = dhVrCol_, r = found.r, h = dhLeadHtml_, id = r[col('Request ID')], name = dhVrFirstName_(r), when = dhVrSlText_(r[col('Slot UTC')]);
  if (op === 'k') { ack(q, 'Kept. See you at the viewing.'); return { ignored: true }; }
  if (r[col('Status')] !== 'approved' || Date.parse(r[col('Slot UTC')]) <= Date.now()) { ack(q, 'This viewing is closed.'); return { ignored: true }; }
  const what = dhVrWhat_(dhVrKind_(r));
  if (op === 'x') {
    dhTgSendVerified_(chat, 'Cancel the ' + what + ' on <b>' + h(when) + '</b> with ' + h(name) + '? DwellHunt will tell them and offer your other times.',
      { inline_keyboard: [[{ text: '❌ Yes, cancel it', callback_data: 'R|' + id + '|X' }, { text: '✅ No, keep it', callback_data: 'R|' + id + '|k' }]] });
    ack(q, 'Please confirm.');
    return { status: 'vr_cancel_asked' };
  }
  dhVrSet_(found, { Status: 'cancelled', Decision: 'owner cancelled ' + now(), 'Updated At': now() });
  dhVrOtherTimesEmail_(found.r, 'owner-cancelled');
  dhTgSendVerified_(chat, 'Cancelled. DwellHunt has told ' + h(name) + ' and offered your other times.');
  dhAdminSend_('❌ <b>Owner cancelled a confirmed ' + what + '</b> · ' + h(id) + ' · ' + h(listing.reference) + '\n' + h(when) + ' · ' + h(r[col('Name')]));
  ack(q, 'Cancelled.');
  return { status: 'vr_owner_cancelled' };
}

/** Gateway action "viewing_manage" from video-viewing.html. */
function dhVrManage_(p) {
  const id = String(p.id || ''), op = String(p.op || '');
  if (!/^VR-\d{4}-\d{4}$/.test(id) || ['get', 'cancel', 'feedback', 'visit'].indexOf(op) < 0) fail('INVALID_REQUEST', 422);
  const found = dhVrFind_(id), col = dhVrCol_;
  if (!found || !equal(p.key, found.r[col('Manage Key')])) fail('LINK_INVALID', 403);
  const r = found.r, listing = dhOwnerListingRow_(r[col('Reference')]) || { title: r[col('Reference')] };
  const open = () => DH_VR_OPEN.indexOf(r[col('Status')]) >= 0 && Date.parse(r[col('Slot UTC')]) > Date.now();
  const state = () => Object.assign({ httpStatus: 200, ok: true, status: r[col('Status')], title: listing.title, reference: r[col('Reference')], slot: r[col('Slot UTC')],
    zone: r[col('Time Zone')], meet: r[col('Status')] === 'approved' && r[col('Confirmed At')] ? r[col('Meet Link')] : '', canCancel: open(),
    kind: dhVrKind_(r), address: r[col('Status')] === 'approved' ? r[col('Address')] : '',
    // Stage 6: feedback once the viewing has started (ViewingFeedback.gs).
    canFeedback: ['approved', 'completed', 'no-show'].indexOf(r[col('Status')]) >= 0 && dhVrStarted_(r) && !r[col('Feedback At')],
    feedbackDone: !!r[col('Feedback At')] }, visitState());
  // After a video call: the in-person times this buyer may book, or the visit they already asked for.
  const visitState = () => {
    if (dhVrKind_(r) !== 'video' || !r[col('Feedback At')]) return { canBookVisit: false, visitSlots: [], visitBooked: '' };
    const offer = dhVrVisitOffer_(r, dhVrRows_(dhVrSheet_()));
    return { canBookVisit: offer.can, visitSlots: offer.can ? dhVrFreeSlots_(r[col('Reference')], 'visit') : [], visitBooked: offer.booked, feedbackNext: offer.next };
  };
  if (op === 'get') return state();
  if (!dhAvailLive_()) fail('NOT_OPEN', 409);
  if (op === 'feedback') { dhVrFeedback_(found, p); return state(); }
  if (op === 'visit') { const made = dhVrVisitAfterVideo_(found, String(p.slot || '')); return Object.assign(state(), { visitId: made.booking_id }); }
  if (!open()) fail('CANNOT_CANCEL', 409);
  const was = r[col('Status')], h = dhLeadHtml_, when = dhVrSlText_(r[col('Slot UTC')]), name = dhVrFirstName_(r), what = dhVrWhat_(dhVrKind_(r));
  dhVrSet_(found, { Status: 'cancelled', Decision: 'buyer cancelled ' + now(), 'Updated At': now() });
  dhOwnerNotify_(r[col('Reference')], was === 'approved'
    ? '❌ <b>' + h(name) + ' cancelled the ' + what + '</b> on ' + h(when) + '. That time is open again for other buyers.'
    : 'ℹ️ ' + h(name) + ' withdrew the request for ' + h(when) + '. Nothing to do.');
  dhAdminSend_('❌ <b>Buyer cancelled ' + (what === 'video viewing' ? 'a video viewing' : 'an in-person visit') + '</b> · ' + h(id) + ' · ' + h(r[col('Reference')]) + ' (' + h(was) + ')\n' + h(when) + ' · ' + h(r[col('Name')]));
  if (!dhVrDevSkip_(r)) {
    try { MailApp.sendEmail({ to: r[col('Email')], subject: 'Cancelled: ' + what + ' of ' + listing.title, name: 'DwellHunt',
      body: 'Hi ' + name + ',\n\nYour ' + what + ' of ' + listing.title + ' on ' + dhVrBuyerTime_(r[col('Slot UTC')], r[col('Time Zone')]) + ' is cancelled. The owner has been told.\n\nYou can book another time on the listing: ' +
        cfg('WEBSITE_URL', 'https://mfds824.github.io/DwellHunt/').replace(/\/?$/, '/') + '#owner-listing=' + r[col('Reference')] + '\n\nDwellHunt' }); }
    catch (e) { log(id, 'VR_EMAIL_FAILED'); }
  }
  return state();
}

/** Admin bot: /vrdemo [VR-2611-0001] sends every remaining step of a confirmed viewing now, as it would arrive for real:
 * the buyer's "tomorrow" reminder, the owner's morning tips, the 10-minute join nudge, then the owner's rating buttons
 * and the buyer's feedback email (open early for this request only). Each step is marked sent, so none comes twice. */
function dhVrDemoCommand_(text) {
  const h = dhLeadHtml_, m = /^\/vrdemo(?:@\w+)?(?:\s+(VR-\d{4}-\d{4}))?\s*$/i.exec(text);
  if (!m) { dhAdminSend_('⚠️ Use /vrdemo or /vrdemo VR-2611-0001'); return { status: 'admin_missing_text' }; }
  if (!dhAvailLive_()) { dhAdminSend_('⚠️ Video viewings are switched off (OWNER_AVAILABILITY_LIVE).'); return { status: 'availability_off' }; }
  const col = dhVrCol_, rows = dhVrRows_(dhVrSheet_());
  const r = m[1] ? rows.find(x => x[col('Request ID')] === m[1].toUpperCase())
    : rows.filter(x => x[col('Status')] === 'approved' && x[col('Confirmed At')]).pop();
  if (!r || r[col('Status')] !== 'approved' || !r[col('Confirmed At')] || !dhAvailListing_(r[col('Reference')])) {
    dhAdminSend_('⚠️ No confirmed video viewing to run' + (m[1] ? ' for ' + h(m[1]) : '') + '. Accept a request first.'); return { status: 'admin_vr_refused' };
  }
  const id = r[col('Request ID')], steps = [];
  const mark = values => dhVrSet_(dhVrFind_(id), values);
  if (!r[col('Buyer Reminded')]) { dhVrBuyerReminder_(r); mark({ 'Buyer Reminded': now() }); steps.push('📧 Buyer: "Tomorrow" reminder email'); }
  if (!r[col('Owner Reminded')]) { dhVrOwnerReminder_(r); mark({ 'Owner Reminded': now() }); steps.push('🏠 Owner: morning message with the safety and camera tips'); }
  if (!r[col('Join Sent')]) { dhVrJoinNow_(r); mark({ 'Join Sent': now() }); steps.push('⏰ Owner and buyer: "starts in about 10 minutes" with Join'); }
  mark({ Decision: r[col('Decision')] + ' · demo ' + now() });
  const fresh = dhVrFind_(id).r;
  if (!fresh[col('Feedback Asked')]) { dhVrAskFeedback_(fresh); mark({ 'Feedback Asked': now() }); steps.push('📝 Owner: "How did it go?" buttons · Buyer: feedback email'); }
  dhAdminSend_('🎬 <b>Demo run</b> · ' + h(id) + '\n' + (steps.length ? steps.map(x => '• ' + h(x)).join('\n') : 'Every step was already sent.') +
    '\n\nNext: tap a rating in the Owners bot, then open the feedback link in the buyer email and send it. The owner gets a summary and you get both sides.');
  return { status: 'admin_vrdemo', steps: steps.length };
}
