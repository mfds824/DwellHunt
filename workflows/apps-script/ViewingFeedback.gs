/* After a video viewing (virtual viewing system, Stage 6).
 * About 35 minutes after the start (the call is 30 minutes):
 *  - the owner is asked on the Owners bot how it went: 👍 Good / 🤔 Moderate / ❓ Not sure / 🚫 Buyer didn't join
 *    (R|requestId|g|m|u|n);
 *  - the buyer gets an email with a link to their viewing page, which shows four tick boxes, a short note, and
 *    "The call did not happen" (gateway viewing_manage op "feedback").
 * Both answers are recorded on the request's row (Owner Rating, Feedback, Feedback At). When the buyer answers, the owner
 * gets a short Telegram summary (what to improve, or that the buyer was happy), and the team gets both sides. */
/* The buyer's feedback form (required before any in-person visit): how the call was (satisfaction), what they want next
 * (next: visit = book an in-person visit, thinking = still deciding, no = not interested), two optional ticks and a note.
 * After a video call, "visit" or "thinking" lets the buyer book one of the owner's 1-hour in-person times on the same page
 * for 14 days (dhVrVisitAfterVideo_). The owner is told the answer either way. One reminder email after 24 hours. */
var DH_VR_SATISFACTION = { great: 'Very good', good: 'Good', poor: 'Not good' };
var DH_VR_NEXT = { visit: 'Book an in-person visit', thinking: 'Still thinking', no: 'Not interested' };
var DH_VR_VISIT_DAYS = 14;
var DH_VR_FEEDBACK = {
  shown: 'The owner showed me everything I asked to see',
  clear: 'The video and sound were clear',
  interested: 'I am still interested in this home',
  visit: 'I would like to visit in person or talk about next steps',
};
var DH_VR_RATINGS = { g: '👍 Good', m: '🤔 Moderate', u: '❓ Not sure', n: '🚫 Buyer didn\'t join' };
var DH_VR_ASK_AFTER_MS = 35 * 60000; // video calls; visits are asked 70 minutes after the start
function dhVrAskAfter_(r) { return dhVrKind_(r) === 'visit' ? 70 * 60000 : DH_VR_ASK_AFTER_MS; }
/** The rating label, "Buyer didn't come" for a visit. */
function dhVrRatingText_(r, op) { return dhVrKind_(r) === 'visit' ? DH_VR_RATINGS[op].replace('join', 'come') : DH_VR_RATINGS[op]; }
/** The viewing has started, or the team ran /vrdemo for this request (the after-call steps are then open early). */
function dhVrStarted_(r) { return Date.now() >= Date.parse(r[dhVrCol_('Slot UTC')]) || / demo /.test(' ' + r[dhVrCol_('Decision')] + ' '); }

function dhVrFeedbackDue_() {
  const col = dhVrCol_, t = Date.now();
  let sent = 0;
  // One reminder 24 hours after the feedback email, if the buyer has not answered.
  dhVrRows_(dhVrSheet_()).filter(r => r[col('Feedback Asked')] && !r[col('Feedback At')] && !r[col('Feedback Reminded')] &&
    ['approved', 'completed', 'no-show'].indexOf(r[col('Status')]) >= 0 && t >= Date.parse(r[col('Feedback Asked')]) + 86400000 &&
    t < Date.parse(r[col('Slot UTC')]) + 7 * 86400000).slice(0, 25).forEach(r => {
    const id = r[col('Request ID')];
    try { dhVrFeedbackReminder_(r); dhVrSet_(dhVrFind_(id), { 'Feedback Reminded': now() }); sent++; } catch (e) { log(id, 'VR_FEEDBACK_REMIND_FAILED'); }
  });
  dhVrRows_(dhVrSheet_()).filter(r => r[col('Status')] === 'approved' && r[col('Confirmed At')] && !r[col('Feedback Asked')] &&
    t >= Date.parse(r[col('Slot UTC')]) + dhVrAskAfter_(r) && t < Date.parse(r[col('Slot UTC')]) + 7 * 86400000).slice(0, 25).forEach(r => {
    const id = r[col('Request ID')];
    try { dhVrAskFeedback_(r); dhVrSet_(dhVrFind_(id), { 'Feedback Asked': now() }); sent++; } catch (e) { log(id, 'VR_FEEDBACK_ASK_FAILED'); }
  });
  return sent;
}
function dhVrAskFeedback_(r) {
  const col = dhVrCol_, h = dhLeadHtml_, id = r[col('Request ID')], listing = dhAvailListing_(r[col('Reference')]);
  const visit = dhVrKind_(r) === 'visit';
  if (listing && !r[col('Owner Rating')]) {
    const b = op => ({ text: dhVrRatingText_(r, op), callback_data: 'R|' + id + '|' + op });
    dhTgSendVerified_(listing.contact.chat, '📝 <b>How did the ' + (visit ? 'visit' : 'video viewing') + ' with ' + h(dhVrFirstName_(r)) + ' go?</b>\n' + h(dhVrSlText_(r[col('Slot UTC')])) +
      '\n\nOne tap helps DwellHunt follow up with the buyer.', { inline_keyboard: [[b('g'), b('m')], [b('u'), b('n')]] }, 'owner');
  }
  if (dhVrDevSkip_(r)) return;
  const title = (dhOwnerListingRow_(r[col('Reference')]) || { title: '' }).title, page = dhVrManageUrl_(id, r[col('Manage Key')]);
  MailApp.sendEmail({ to: r[col('Email')], subject: 'How was your ' + (visit ? 'visit to ' : 'video viewing of ') + title + '?', name: 'DwellHunt',
    body: ['Hi ' + dhVrFirstName_(r) + ',', '', 'Thank you for viewing ' + title + ' with DwellHunt.', '',
      (visit ? 'Tell us how it went and what you would like to do next (under a minute): ' : 'Tell us how the call went and choose your next step (under a minute): ') + page, '',
      visit ? 'If you are still interested, we can help with next steps, such as a lawyer\'s deed check before any agreement.'
        : 'If you would like to see the home in person, you can book a visit at one of the owner\'s times on that page.', '',
      'Remember: never pay an advance or deposit before an in-person visit and a lawyer\'s deed check.', '', 'DwellHunt'].join('\n') });
}

/** Owners bot rating buttons g / m / u / n, after the viewing has started. */
function dhVrOwnerRating_(q, found, listing, op, chat) {
  const col = dhVrCol_, r = found.r, h = dhLeadHtml_, id = r[col('Request ID')], name = dhVrFirstName_(r);
  if (['approved', 'completed', 'no-show'].indexOf(r[col('Status')]) < 0 || !dhVrStarted_(r)) { ack(q, 'This viewing has not happened yet.'); return { ignored: true }; }
  if (r[col('Owner Rating')]) { ack(q, 'Already saved: ' + r[col('Owner Rating')]); return { ignored: true }; }
  const label = dhVrRatingText_(r, op).replace(/^\S+ /, '');
  dhVrSet_(found, { 'Owner Rating': label, Status: op === 'n' ? 'no-show' : 'completed', 'Updated At': now() });
  try { tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '💾 ' + dhVrRatingText_(r, op), callback_data: 'R|' + id + '|s' }]] } }); }
  catch (e) { log(id, 'VR_BUTTON_UPDATE_FAILED'); }
  dhTgSendVerified_(chat, op === 'n' ? 'Thanks for telling us. DwellHunt will check with ' + h(name) + '.' : 'Thanks! DwellHunt will follow up with ' + h(name) + ' and let you know what they thought.');
  dhAdminSend_('📝 <b>Owner rated ' + (dhVrKind_(r) === 'visit' ? 'an in-person visit' : 'a video viewing') + '</b> · ' + h(id) + ' · ' + h(listing.reference) + '\n' + h(dhVrRatingText_(r, op)) + ' · ' + h(r[col('Name')]) +
    (op === 'n' ? '\nThe owner says the buyer did not ' + (dhVrKind_(r) === 'visit' ? 'come' : 'join') + '. Check with them: ' + h(r[col('Email')]) + ' · ' + h(r[col('WhatsApp')]) : ''));
  ack(q, 'Saved.');
  return { status: 'vr_rated_' + op };
}

/** The buyer's answer from their viewing page: { satisfaction, next, ticks: [shown, clear], comment, missed }. */
function dhVrFeedback_(found, p) {
  const col = dhVrCol_, r = found.r, h = dhLeadHtml_, id = r[col('Request ID')];
  if (['approved', 'completed', 'no-show'].indexOf(r[col('Status')]) < 0 || !dhVrStarted_(r)) fail('NOT_YET', 409);
  if (r[col('Feedback At')]) fail('ALREADY_SENT', 409);
  const missed = p.missed === true, comment = clean(p.comment, 500);
  const satisfaction = DH_VR_SATISFACTION[p.satisfaction] ? p.satisfaction : '', next = DH_VR_NEXT[p.next] ? p.next : '';
  if (!missed && (!satisfaction || !next)) fail('INVALID_REQUEST', 422, Object.assign(satisfaction ? {} : { satisfaction: 'required' }, next ? {} : { next: 'required' }));
  const ticks = missed ? [] : (Array.isArray(p.ticks) ? p.ticks : []).filter((t, i, a) => (t === 'shown' || t === 'clear') && a.indexOf(t) === i);
  dhVrSet_(found, { Feedback: JSON.stringify({ satisfaction: missed ? '' : satisfaction, next: missed ? '' : next, ticks, missed, comment }), 'Feedback At': now(), 'Updated At': now(),
    Status: r[col('Status')] === 'approved' ? 'completed' : r[col('Status')] });
  // The answers drive the owner's summary: interested = not "no"; visit = wants an in-person visit (or next steps after a visit).
  if (!missed) { if (next !== 'no') ticks.push('interested'); if (next === 'visit') ticks.push('visit'); }
  const name = dhVrFirstName_(r), has = t => ticks.indexOf(t) >= 0, visit = dhVrKind_(r) === 'visit';
  // The owner's summary: what to improve, or that the buyer was happy. Never the buyer's comment word for word.
  const lines = missed ? ['ℹ️ ' + h(name) + ' says the ' + (visit ? 'visit' : 'video call') + ' did not happen. If you were there, just reply here and DwellHunt will sort it out.']
    : [next === 'no' ? 'ℹ️ ' + h(name) + ' is not taking this home further. Thank you for showing it.'
        : next === 'thinking' ? '🤔 <b>' + h(name) + ' is still deciding.</b>' + (visit ? '' : ' They can book an in-person visit within ' + DH_VR_VISIT_DAYS + ' days.')
        : visit ? '🙂 <b>' + h(name) + ' is still interested in your home.</b>'
        : '🏠 <b>' + h(name) + ' would like to visit in person.</b> They are choosing one of your in-person times now, and you will get the request to accept.' +
          (dhVrFreeSlots_(r[col('Reference')], 'visit').length ? '' : '\n⚠️ You have no in-person times this week. Send /times and add some 1-hour visits so they can book.'),
      '⭐ They rated the ' + (visit ? 'visit' : 'call') + ': ' + h(DH_VR_SATISFACTION[satisfaction]),
      has('visit') && visit ? '📍 They would like to talk about next steps. DwellHunt will arrange it with you.' : null,
      has('shown') && has('clear') ? (visit ? '✅ They found the visit easy and complete. Well done!' : '✅ They found the call clear and complete. Well done!') : null,
      !has('shown') ? '💡 Next time: walk slowly through every room and the outside, and ask if they want to see anything again.' : null,
      !has('clear') ? (visit ? '💡 Next time: send clear directions with a landmark and where to park.' : '💡 Next time: use Wi-Fi if you can and hold the phone sideways and steady.') : null].filter(Boolean);
  dhOwnerNotify_(r[col('Reference')], '📝 <b>Feedback on your ' + (visit ? 'in-person visit' : 'video viewing') + '</b> · ' + h(dhVrSlText_(r[col('Slot UTC')])) + '\n\n' + lines.join('\n'));
  dhAdminSend_(['📝 <b>Buyer feedback</b> · ' + h(id) + ' · ' + h(r[col('Reference')]), h(r[col('Name')]) + ' · ' + h(r[col('Email')]) + ' · ' + h(r[col('WhatsApp')]),
    missed ? (visit ? '🚫 Says the visit did not happen' : '🚫 Says the call did not happen')
      : ['Satisfaction: ' + h(DH_VR_SATISFACTION[satisfaction]), 'Next step: ' + h(DH_VR_NEXT[next])].concat(ticks.filter(t => t === 'shown' || t === 'clear').map(t => '✔ ' + h(DH_VR_FEEDBACK[t]))).join('\n'),
    comment ? '💬 "' + h(comment) + '"' : null, 'Owner rating: ' + h(r[col('Owner Rating')] || 'not yet'),
    has('visit') && !missed ? (visit ? '👉 Follow up about next steps.' : '👉 They can book an in-person visit from their feedback page.') : null].filter(Boolean).join('\n'));
  return true;
}

function dhVrFeedbackReminder_(r) {
  if (dhVrDevSkip_(r)) return;
  const col = dhVrCol_, title = (dhOwnerListingRow_(r[col('Reference')]) || { title: '' }).title, page = dhVrManageUrl_(r[col('Request ID')], r[col('Manage Key')]);
  MailApp.sendEmail({ to: r[col('Email')], subject: 'One minute: how was your ' + (dhVrKind_(r) === 'visit' ? 'visit to ' : 'video viewing of ') + title + '?', name: 'DwellHunt',
    body: ['Hi ' + dhVrFirstName_(r) + ',', '', 'Please tell us how your viewing went. It takes under a minute: ' + page, '',
      dhVrKind_(r) === 'visit' ? 'Your answer helps the owner and DwellHunt follow up.' : 'If you would like to see the home in person, you can book a visit on the same page.', '', 'DwellHunt'].join('\n') });
}
/** Whether this video viewing's buyer may now book an in-person visit, and the open visit they already booked. */
function dhVrVisitOffer_(r, rows) {
  const col = dhVrCol_;
  let fb = {};
  try { fb = JSON.parse(r[col('Feedback')] || '{}') || {}; } catch (e) { fb = {}; }
  const booked = rows.find(x => x[col('Reference')] === r[col('Reference')] && x[col('Email')] === r[col('Email')] && dhVrKind_(x) === 'visit' &&
    DH_VR_OPEN.indexOf(x[col('Status')]) >= 0);
  const can = dhVrKind_(r) === 'video' && !!r[col('Feedback At')] && !fb.missed && (fb.next === 'visit' || fb.next === 'thinking') &&
    Date.now() < Date.parse(r[col('Slot UTC')]) + DH_VR_VISIT_DAYS * 86400000 && !booked;
  return { can, booked: booked ? booked[col('Request ID')] : '', next: fb.next || '' };
}
/** Books an in-person visit from a completed video viewing's feedback page. The buyer's details come from that viewing. */
function dhVrVisitAfterVideo_(found, slot) {
  const col = dhVrCol_, r = found.r, rows = dhVrRows_(dhVrSheet_());
  const offer = dhVrVisitOffer_(r, rows);
  if (offer.booked) fail('ALREADY_REQUESTED', 409);
  if (!offer.can) fail('VISIT_NOT_OFFERED', 409);
  const reference = r[col('Reference')], listing = dhAvailListing_(reference);
  if (!listing) fail('LISTING_NOT_AVAILABLE', 409);
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/.test(String(slot)) || dhVrFreeSlots_(reference, 'visit').indexOf(slot) < 0) fail('SLOT_TAKEN', 409);
  let fb = {};
  try { fb = JSON.parse(r[col('Feedback')] || '{}') || {}; } catch (e) { fb = {}; }
  return dhVrCreate_({ reference, slot, name: r[col('Name')], email: r[col('Email')], whatsapp: r[col('WhatsApp')], zone: r[col('Time Zone')],
    answers: dhVrAnswers_(r), kind: 'visit',
    message: 'After the video viewing on ' + dhVrSlText_(r[col('Slot UTC')]) + ' (' + r[col('Request ID')] + '), rated ' + (DH_VR_SATISFACTION[fb.satisfaction] || 'not rated') + '.' }, listing);
}
