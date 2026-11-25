/* After a video viewing (virtual viewing system, Stage 6).
 * About 35 minutes after the start (the call is 30 minutes):
 *  - the owner is asked on the Owners bot how it went: 👍 Good / 🤔 Moderate / ❓ Not sure / 🚫 Buyer didn't join
 *    (R|requestId|g|m|u|n);
 *  - the buyer gets an email with a link to their viewing page, which shows four tick boxes, a short note, and
 *    "The call did not happen" (gateway viewing_manage op "feedback").
 * Both answers are recorded on the request's row (Owner Rating, Feedback, Feedback At). When the buyer answers, the owner
 * gets a short Telegram summary (what to improve, or that the buyer was happy), and the team gets both sides. */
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
      'Tell us how it went (four tick boxes, under a minute): ' + page, '',
      visit ? 'If you are still interested, we can help with next steps, such as a lawyer\'s deed check before any agreement.'
        : 'If you are still interested, we can help with next steps, such as an in-person visit by you or someone you trust.', '',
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

/** The buyer's answer from their viewing page: { ticks: [...], comment, missed }. Returns the state again. */
function dhVrFeedback_(found, p) {
  const col = dhVrCol_, r = found.r, h = dhLeadHtml_, id = r[col('Request ID')];
  if (['approved', 'completed', 'no-show'].indexOf(r[col('Status')]) < 0 || !dhVrStarted_(r)) fail('NOT_YET', 409);
  if (r[col('Feedback At')]) fail('ALREADY_SENT', 409);
  const ticks = (Array.isArray(p.ticks) ? p.ticks : []).filter((t, i, a) => DH_VR_FEEDBACK[t] && a.indexOf(t) === i);
  const missed = p.missed === true, comment = clean(p.comment, 500);
  dhVrSet_(found, { Feedback: JSON.stringify({ ticks: missed ? [] : ticks, missed, comment }), 'Feedback At': now(), 'Updated At': now(),
    Status: r[col('Status')] === 'approved' ? 'completed' : r[col('Status')] });
  const name = dhVrFirstName_(r), has = t => ticks.indexOf(t) >= 0, visit = dhVrKind_(r) === 'visit';
  // The owner's summary: what to improve, or that the buyer was happy. Never the buyer's comment word for word.
  const lines = missed ? ['ℹ️ ' + h(name) + ' says the ' + (visit ? 'visit' : 'video call') + ' did not happen. If you were there, just reply here and DwellHunt will sort it out.']
    : [has('interested') ? '🙂 <b>' + h(name) + ' is still interested in your home.</b>' : 'ℹ️ ' + h(name) + ' is not taking this home further. Thank you for showing it.',
      has('visit') ? (visit ? '📍 They would like to talk about next steps. DwellHunt will arrange it with you.' : '📍 They would like to visit in person or talk about next steps. DwellHunt will arrange it with you.') : null,
      has('shown') && has('clear') ? (visit ? '✅ They found the visit easy and complete. Well done!' : '✅ They found the call clear and complete. Well done!') : null,
      !has('shown') ? '💡 Next time: walk slowly through every room and the outside, and ask if they want to see anything again.' : null,
      !has('clear') ? (visit ? '💡 Next time: send clear directions with a landmark and where to park.' : '💡 Next time: use Wi-Fi if you can and hold the phone sideways and steady.') : null].filter(Boolean);
  dhOwnerNotify_(r[col('Reference')], '📝 <b>Feedback on your ' + (visit ? 'in-person visit' : 'video viewing') + '</b> · ' + h(dhVrSlText_(r[col('Slot UTC')])) + '\n\n' + lines.join('\n'));
  dhAdminSend_(['📝 <b>Buyer feedback</b> · ' + h(id) + ' · ' + h(r[col('Reference')]), h(r[col('Name')]) + ' · ' + h(r[col('Email')]) + ' · ' + h(r[col('WhatsApp')]),
    missed ? (visit ? '🚫 Says the visit did not happen' : '🚫 Says the call did not happen') : ticks.map(t => '✔ ' + h(DH_VR_FEEDBACK[t])).join('\n') || '(no boxes ticked)',
    comment ? '💬 "' + h(comment) + '"' : null, 'Owner rating: ' + h(r[col('Owner Rating')] || 'not yet'),
    has('visit') && !missed ? '👉 Follow up about an in-person visit.' : null].filter(Boolean).join('\n'));
  return true;
}
