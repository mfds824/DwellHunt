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
function dhVrCalendarUrl_(title, slot, details) {
  const stamp = iso => iso.replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const end = new Date(Date.parse(slot) + DH_VR_CALL_MINUTES * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');
  return 'https://calendar.google.com/calendar/render?action=TEMPLATE&text=' + encodeURIComponent(title) + '&dates=' + stamp(slot) + '/' + stamp(end) +
    '&details=' + encodeURIComponent(details);
}

/** Sends the link to both sides once. Returns true when the viewing is confirmed. */
function dhVrConfirm_(id) {
  const found = dhVrFind_(id), col = dhVrCol_;
  if (!found || found.r[col('Status')] !== 'approved') return false;
  if (found.r[col('Confirmed At')]) return true;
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
      '<p><a href="' + esc(uri) + '" style="display:inline-block;background:#064e3b;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Join the video call</a>' +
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
