/* Confirmation of an accepted video viewing (virtual viewing system, Stage 4).
 * When the owner accepts, DwellHunt makes a Google Meet that anyone with the link can join without being admitted
 * (Meet API, accessType OPEN, the same call as dhOpenMeet_ in Code.gs), then:
 *  - emails the buyer the time in their own time zone, the link, an "Add to Google Calendar" link and the rules;
 *  - sends the owner the link on the Owners bot with "Open video call" and "Add to Google Calendar" buttons;
 *  - tells the team.
 * Nobody's phone number or email is shared: both join the same link. If Meet cannot make a link, the buyer gets the
 * "accepted, link to follow" email, the team is told, and the cron (viewing_requests_tick) or /vrconfirm retries. */
var DH_VR_CALL_MINUTES = 30;

function dhVrMeet_(id) {
  try {
    const r = UrlFetchApp.fetch('https://meet.googleapis.com/v2/spaces', { method: 'post', contentType: 'application/json',
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, payload: JSON.stringify({ config: { accessType: 'OPEN', entryPointAccess: 'ALL' } }), muteHttpExceptions: true });
    const code = r.getResponseCode();
    if (code < 200 || code >= 300) { log(id, 'VR_MEET_FAILED:GOOGLE_' + code); return ''; }
    const uri = String(JSON.parse(r.getContentText()).meetingUri || '');
    if (!/^https:\/\/meet\.google\.com\/[a-z0-9-]+$/.test(uri)) { log(id, 'VR_MEET_INVALID'); return ''; }
    return uri;
  } catch (e) { log(id, 'VR_MEET_FAILED'); return ''; }
}
/** A Google Calendar "add event" link (no account access needed). */
function dhVrCalendarUrl_(title, slot, details, minutes) {
  const stamp = iso => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const end = new Date(Date.parse(slot) + (minutes || DH_VR_CALL_MINUTES) * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + stamp(slot) + '/' + stamp(end) +
    '&details=' + encodeURIComponent(details);
}

/** Sends the link to both sides once. Returns true when the viewing is confirmed. */
function dhVrConfirm_(id) {
  const found = dhVrFind_(id), col = dhVrCol_;
  if (!found || found.r[col('Status')] !== 'approved') return false;
  if (found.r[col('Confirmed At')]) return true;
  if (dhVrKind_(found.r) === 'visit') return false; // visits are confirmed when the owner accepts (dhVrVisitAccepted_)
  const r = found.r, listing = dhAvailListing_(r[col('Reference')]);
  if (!listing) { log(id, 'VR_CONFIRM_NO_LISTING'); return false; }
  const uri = r[col('Meet Link')] || dhVrMeet_(id);
  if (!uri) return false;
  dhVrSet_(found, { 'Meet Link': uri, 'Confirmed At': now(), 'Updated At': now() });
  dhVrConfirmEmail_(found.r, listing, uri);
  const h = dhLeadHtml_, slot = r[col('Slot UTC')], name = dhVrFirstName_(r);
  const calendar = dhVrCalendarUrl_('DwellHunt video viewing: ' + listing.title, slot, 'Video viewing with ' + name + '. Join: ' + uri);
  dhTgSendVerified_(listing.contact.chat, ['📹 <b>Video viewing confirmed</b>', '🏠 ' + h(listing.title) + ' (' + h(listing.reference) + ')',
    '🕑 <b>' + h(dhVrSlText_(slot)) + '</b> with ' + h(name), '',
    '🎥 Video call link: ' + h(uri), '',
    'Open it about 10 minutes early on your phone (the Google Meet app works best) and walk ' + h(name) + ' through the home.',
    'DwellHunt will send you a reminder with tips on the morning of the viewing.'].join('\n'),
    { inline_keyboard: [[{ text: '🎥 Open video call', url: uri }], [{ text: '📅 Add to Google Calendar', url: calendar }]] }, 'owner');
  dhAdminSend_('📹 <b>Video viewing confirmed</b> · ' + h(id) + ' · ' + h(listing.reference) + '\n' + h(dhVrSlText_(slot)) + ' · ' + h(r[col('Name')]) + '\n' + h(uri));
  return true;
}
function dhVrConfirmEmail_(r, listing, uri) {
  const col = dhVrCol_, id = r[col('Request ID')], email = r[col('Email')], slot = r[col('Slot UTC')], zone = r[col('Time Zone')];
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && email !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(id, 'DEV_VR_EMAIL_SKIPPED'); return 'skipped'; }
  try {
    const when = dhVrBuyerTime_(slot, zone);
    const calendar = dhVrCalendarUrl_('DwellHunt video viewing: ' + listing.title, slot, 'Join the video call: ' + uri + '\nRequest ' + id);
    const text = ['Hi ' + dhVrFirstName_(r) + ',', '',
      'Your video viewing of ' + listing.title + ' is confirmed.', '',
      'When: ' + when + ' (30 minutes)', 'Join the video call: ' + uri, 'Add it to your calendar: ' + calendar, '',
      'The link opens in your browser or the Google Meet app. You do not need a Google account, and you will not need to be let in.',
      'Join a few minutes early. The owner will walk you through the home; ask to see anything you want, such as the water, the view or the road outside.', '',
      'Please remember:', '- Do not record the call.',
      '- Never pay an advance or deposit before you or someone you trust has visited in person and a lawyer has checked the deed. DwellHunt never asks for one.', '',
      'Need to cancel or change the time? ' + dhVrManageUrl_(id, r[col('Manage Key')]), '',
      'Request: ' + id, '', 'DwellHunt'].join('\n');
    const html = '<p>Hi ' + esc(dhVrFirstName_(r)) + ',</p><p>Your video viewing of <b>' + esc(listing.title) + '</b> is confirmed.</p>' +
      '<p><b>When:</b> ' + esc(when) + ' (30 minutes)</p>' +
      '<p><a href="' + esc(uri) + '" style="display:inline-block;background:#0b2a4a;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Join the video call</a>' +
      ' &nbsp; <a href="' + esc(calendar) + '">Add to calendar</a></p>' +
      '<p>The link opens in your browser or the Google Meet app. You do not need a Google account, and you will not need to be let in. Join a few minutes early; the owner will walk you through the home.</p>' +
      '<p>Please remember:</p><ul><li>Do not record the call.</li><li>Never pay an advance or deposit before you or someone you trust has visited in person and a lawyer has checked the deed. DwellHunt never asks for one.</li></ul>' +
      '<p>Need to cancel or change the time? <a href="' + esc(dhVrManageUrl_(id, r[col('Manage Key')])) + '">Manage your viewing</a>.</p>' +
      '<p style="color:#666;font-size:12px">Request ' + esc(id) + '</p><p>DwellHunt</p>';
    MailApp.sendEmail({ to: email, subject: 'Confirmed: video viewing of ' + listing.title, body: text, htmlBody: html, name: 'DwellHunt' });
    return now();
  } catch (e) { log(id, 'VR_EMAIL_FAILED'); return 'failed'; }
}
/** Accepted but not yet confirmed (no Meet link yet), for viewings still ahead. */
function dhVrRetryConfirmations_() {
  const col = dhVrCol_;
  let confirmed = 0;
  dhVrRows_(dhVrSheet_()).filter(r => r[col('Status')] === 'approved' && !r[col('Confirmed At')] && Date.parse(r[col('Slot UTC')]) > Date.now())
    .slice(0, 10).forEach(r => { if (dhVrConfirm_(r[col('Request ID')])) confirmed++; });
  return confirmed;
}
/** Admin bot: /vrconfirm VR-2611-0001 makes the link again now. */
function dhVrConfirmCommand_(text) {
  const h = dhLeadHtml_, m = /^\/vrconfirm(?:@\w+)?\s+(VR-\d{4}-\d{4})\s*$/i.exec(text);
  if (!m) { dhAdminSend_('⚠️ Use /vrconfirm VR-2611-0001'); return { status: 'admin_missing_text' }; }
  if (!dhAvailLive_()) { dhAdminSend_('⚠️ Video viewings are switched off in Production (OWNER_AVAILABILITY_LIVE).'); return { status: 'availability_off' }; }
  const id = m[1].toUpperCase(), found = dhVrFind_(id);
  if (!found || found.r[dhVrCol_('Status')] !== 'approved') { dhAdminSend_('⚠️ ' + h(id) + ' is not an accepted request.'); return { status: 'admin_vr_refused' }; }
  const ok = dhVrConfirm_(id);
  if (!ok) dhAdminSend_('⚠️ Still could not make a video call link for ' + h(id) + '. Check the Meet API in Apps Script.');
  return { status: ok ? 'admin_vr_confirmed' : 'admin_vr_failed' };
}

/* In-person visits. When the owner accepts, the visit is confirmed at once (no video link): the buyer is emailed that the
 * address follows, and the owner is asked on the Owners bot to reply with the address and directions. DwellHunt removes
 * phone numbers and email addresses from the reply and emails it to the buyer; it is repeated in the day-before reminder. */
var DH_VR_ADDRESS_PROMPT = 'Please reply to this message with the address and directions for ';
function dhVrVisitAccepted_(found, listing, chat) {
  const col = dhVrCol_, r = found.r, h = dhLeadHtml_, id = r[col('Request ID')], name = dhVrFirstName_(r), slot = r[col('Slot UTC')];
  dhVrSet_(found, { 'Confirmed At': now(), 'Updated At': now() });
  dhVrVisitAcceptedEmail_(found.r, listing);
  const calendar = dhVrCalendarUrl_('DwellHunt visit: ' + listing.title, slot, 'In-person visit with ' + name + '. Request ' + id, 60);
  dhTgSendVerified_(chat, ['🏠 <b>In-person visit confirmed</b>', '🏠 ' + h(listing.title) + ' (' + h(listing.reference) + ')',
    '🕑 <b>' + h(dhVrSlText_(slot)) + '</b> (1 hour) with ' + h(name), '',
    'DwellHunt will send you tips and a reminder on the morning of the visit.'].join('\n'),
    { inline_keyboard: [[{ text: '📅 Add to Google Calendar', url: calendar }]] }, 'owner');
  dhVrAskAddress_(r, listing, chat);
  dhAdminSend_('🏠 <b>Owner accepted an in-person visit</b> · ' + h(id) + ' · ' + h(listing.reference) + '\n' + h(dhVrSlText_(slot)) + ' · ' + h(r[col('Name')]) +
    '\nThe owner was asked for the address; it goes to the buyer as soon as they reply.');
}
/** Asks the owner for the address with Telegram's reply box. The request number in the text links the reply to the visit. */
function dhVrAskAddress_(r, listing, chat) {
  const col = dhVrCol_, id = r[col('Request ID')];
  return dhTgSendVerified_(chat, '📍 ' + DH_VR_ADDRESS_PROMPT + dhVrFirstName_(r) + ' (' + id + ').\n\nFor example: the house number and road, a landmark, ' +
    'where to park, and which gate or floor. Do not add phone numbers; DwellHunt removes them so contacts stay private.',
    { force_reply: true, input_field_placeholder: 'Address and directions' }, 'owner');
}
/** Phone numbers and email addresses are removed, so the owner's and buyer's contacts stay private. */
function dhVrCleanAddress_(text) {
  return clean(String(text || ''), 600).replace(/[^\s@]+@[^\s@]+\.[^\s@]+/g, '[email removed]')
    .replace(/(?:\+?\d[\d\s().-]{7,}\d)/g, m => m.replace(/\D/g, '').length >= 9 ? '[number removed]' : m).trim();
}
/** An Owners bot message that replies to an address prompt. Returns a result, or null when it is not an address reply. */
function dhVrAddressReply_(chat, replyTo, text) {
  const m = /\((VR-\d{4}-\d{4})\)/.exec(String((replyTo && replyTo.text) || ''));
  if (!m || String((replyTo && replyTo.text) || '').indexOf(DH_VR_ADDRESS_PROMPT.trim()) < 0) return null;
  const found = dhVrFind_(m[1]), col = dhVrCol_, h = dhLeadHtml_;
  const listing = found ? dhAvailListing_(found.r[col('Reference')]) : null;
  if (!found || !listing || listing.contact.chat !== chat) return null;
  if (found.r[col('Status')] !== 'approved' || dhVrKind_(found.r) !== 'visit' || Date.parse(found.r[col('Slot UTC')]) + 3600000 < Date.now()) {
    dhTgSendVerified_(chat, 'That visit is no longer booked, so the address was not sent.'); return { status: 'vr_address_closed' };
  }
  const address = dhVrCleanAddress_(text);
  if (address.length < 8) { dhTgSendVerified_(chat, 'Please reply with the full address and directions.'); return { status: 'vr_address_short' }; }
  const again = !!found.r[col('Address At')];
  dhVrSet_(found, { Address: address, 'Address At': now(), 'Updated At': now() });
  dhVrAddressEmail_(found.r, listing, again);
  dhTgSendVerified_(chat, '✅ Sent to ' + h(dhVrFirstName_(found.r)) + '. To change it, reply to the address message again.');
  dhAdminSend_('📍 <b>Visit address sent</b> · ' + h(m[1]) + ' · ' + h(listing.reference) + '\n' + h(address));
  return { status: again ? 'vr_address_updated' : 'vr_address_sent' };
}
function dhVrVisitAcceptedEmail_(r, listing) {
  if (dhVrDevSkip_(r)) return 'skipped';
  const col = dhVrCol_, id = r[col('Request ID')];
  try {
    const when = dhVrBuyerTime_(r[col('Slot UTC')], r[col('Time Zone')]);
    const calendar = dhVrCalendarUrl_('DwellHunt visit: ' + listing.title, r[col('Slot UTC')], 'In-person visit. Request ' + id, 60);
    MailApp.sendEmail({ to: r[col('Email')], subject: 'Confirmed: visit to ' + listing.title, name: 'DwellHunt', body: ['Hi ' + dhVrFirstName_(r) + ',', '',
      'Good news: the owner accepted your in-person visit to ' + listing.title + '.', '',
      'When: ' + when + ' (1 hour)', 'Add it to your calendar: ' + calendar, '',
      'The owner is sending the address and directions through DwellHunt. We will email them to you as soon as they arrive.', '',
      'Please remember:', '- Bring someone with you if you can.', '- Never pay an advance, deposit or "holding fee" at the visit, and not before a lawyer has checked the deed. DwellHunt never asks for one.', '',
      'Need to cancel or change the time? ' + dhVrManageUrl_(id, r[col('Manage Key')]), '', 'Request: ' + id, '', 'DwellHunt'].join('\n') });
    return now();
  } catch (e) { log(id, 'VR_EMAIL_FAILED'); return 'failed'; }
}
function dhVrAddressEmail_(r, listing, again) {
  if (dhVrDevSkip_(r)) return 'skipped';
  const col = dhVrCol_, id = r[col('Request ID')];
  try {
    MailApp.sendEmail({ to: r[col('Email')], subject: (again ? 'Updated directions: ' : 'Address for your visit: ') + listing.title, name: 'DwellHunt', body: ['Hi ' + dhVrFirstName_(r) + ',', '',
      (again ? 'The owner updated the directions for your visit to ' : 'Here is the address for your visit to ') + listing.title + ':', '',
      r[col('Address')], '',
      'When: ' + dhVrBuyerTime_(r[col('Slot UTC')], r[col('Time Zone')]) + ' (1 hour)', '',
      'Bring someone with you if you can, and never pay anything at the visit. If anything feels wrong, leave and message DwellHunt on WhatsApp.', '',
      'Need to cancel or change the time? ' + dhVrManageUrl_(id, r[col('Manage Key')]), '', 'DwellHunt'].join('\n') });
    return now();
  } catch (e) { log(id, 'VR_EMAIL_FAILED'); return 'failed'; }
}
