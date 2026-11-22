/* Owner weekly availability for video viewings (virtual viewing system, Stage 1).
 * Owners whose live listing offers video viewings (public listing videoViewing = true) and who are connected to the
 * Owners bot choose, each week, the 30-minute times (08:00-20:00 Sri Lanka time) when buyers may book a video viewing.
 *  - Sunday from 18:00: the Owners bot sends a link to the slot page for next week, with "Same as last week" and
 *    "Pause this week" buttons. Monday from 12:30: one reminder to owners who have done neither.
 *  - The slot page (owner-availability.html) reads and saves through gateway action "owner_availability" using the link's
 *    key, one key per listing and week. Owners can ask for their link any time with /times.
 *  - The schedule runs only when the Worker calls "owner_availability_tick" (OWNER_AVAILABILITY_SCHEDULE=on there).
 *  - In Production nothing is sent or saved until the script property OWNER_AVAILABILITY_LIVE is "on".
 * Slots are stored as "d-HHMM": d = 0 (Monday) to 6 (Sunday) of the week that starts on Week Start. */
var DH_AVAIL_SHEET = 'DwellHunt_Owner_Availability';
var DH_AVAIL_COLUMNS = ['Reference', 'Week Start', 'Link Key', 'Slots', 'Status', 'Invited At', 'Reminded At', 'Updated At'];
var DH_AVAIL_TIMES = (function () { const t = []; for (let m = 8 * 60; m < 20 * 60; m += 30) t.push(('0' + Math.floor(m / 60)).slice(-2) + ('0' + m % 60).slice(-2)); return t; })();
var DH_AVAIL_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
var DH_AVAIL_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var DH_AVAIL_SEND_LIMIT = 25; // per run; the next run carries on

function dhAvailSheet_() { return sheet(DH_AVAIL_SHEET, DH_AVAIL_COLUMNS); }
function dhAvailCol_(name) { return DH_AVAIL_COLUMNS.indexOf(name); }
function dhAvailRows_(s) {
  return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, DH_AVAIL_COLUMNS.length).getDisplayValues().map(r => r.map(v => String(v).replace(/^'/, ''))) : [];
}
/** OWNER_AVAILABILITY_LIVE in Production: "on" opens video viewings for every listing; a list of references
 * ("OL-2611-0003" or "OL-2611-0003, OL-2611-0007") opens them only for those listings (a pilot). null = all. */
function dhAvailPilot_() {
  const v = String(cfg('OWNER_AVAILABILITY_LIVE', 'off')).trim();
  return v === 'on' ? null : (v.match(/OL-\d{4}-\d{4}/g) || []);
}
function dhAvailLive_() {
  if (DH_VIEWING_CONTEXT_ !== 'production') return true;
  const pilot = dhAvailPilot_();
  return pilot === null || pilot.length > 0;
}

/** Sri Lanka time (UTC+05:30, no daylight saving): { dow: 0 Mon .. 6 Sun, hm: 'HHMM', date: 'yyyy-mm-dd' }. */
function dhAvailSl_(ms) {
  const d = new Date((ms === undefined ? Date.now() : ms) + 330 * 60000);
  return { dow: (d.getUTCDay() + 6) % 7, hm: ('0' + d.getUTCHours()).slice(-2) + ('0' + d.getUTCMinutes()).slice(-2), date: d.toISOString().slice(0, 10) };
}
function dhAvailAddDays_(date, n) { return new Date(Date.parse(date + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10); }
/** The Monday of the week to plan: next week on Sunday, otherwise this week. */
function dhAvailUpcoming_(ms) { const t = dhAvailSl_(ms); return t.dow === 6 ? dhAvailAddDays_(t.date, 1) : dhAvailAddDays_(t.date, -t.dow); }
function dhAvailThisMonday_(ms) { const t = dhAvailSl_(ms); return dhAvailAddDays_(t.date, -t.dow); }
function dhAvailDayText_(date) { const d = new Date(Date.parse(date + 'T00:00:00Z')); return DH_AVAIL_DAYS[(d.getUTCDay() + 6) % 7] + ' ' + d.getUTCDate() + ' ' + DH_AVAIL_MONTHS[d.getUTCMonth()]; }
function dhAvailWeekText_(week) { return dhAvailDayText_(week) + ' to ' + dhAvailDayText_(dhAvailAddDays_(week, 6)); }
function dhAvailCleanSlots_(list) {
  const ok = {};
  (Array.isArray(list) ? list.slice(0, 7 * DH_AVAIL_TIMES.length) : []).forEach(s => {
    s = String(s); if (/^[0-6]-\d{4}$/.test(s) && DH_AVAIL_TIMES.indexOf(s.slice(2)) >= 0) ok[s] = true;
  });
  return Object.keys(ok).sort();
}
function dhAvailParse_(v) { try { return dhAvailCleanSlots_(JSON.parse(v || '[]')); } catch (e) { return []; } }

/** Listings that can take video viewings: live, a private owner's, offering video viewings, owner on the Owners bot. */
function dhAvailListing_(reference) {
  if (DH_VIEWING_CONTEXT_ === 'production') { const pilot = dhAvailPilot_(); if (pilot && pilot.indexOf(reference) < 0) return null; }
  const l = dhOwnerListingRow_(reference), oc = dhOwnerCol_;
  if (!l || l.status !== 'published' || !l.pub || l.pub.videoViewing !== true) return null;
  const row = dhOwnerRows_(dhOwnerSheet_()).find(x => x[oc('Reference')] === reference);
  if (!row || row[oc('Agent ID')]) return null;
  const contact = dhListingContact_(reference);
  return contact && contact.bot === 'owner' ? { reference, title: l.title, contact } : null;
}
function dhAvailEligible_() {
  const oc = dhOwnerCol_;
  return dhOwnerRows_(dhOwnerSheet_()).filter(r => r[oc('Status')] === 'published' && !r[oc('Agent ID')])
    .map(r => dhAvailListing_(r[oc('Reference')])).filter(Boolean);
}

/** The row for a listing and week, created (with a new link key) if missing. */
function dhAvailRow_(reference, week, create) {
  const s = dhAvailSheet_(), col = dhAvailCol_, rows = dhAvailRows_(s);
  let index = rows.findIndex(r => r[col('Reference')] === reference && r[col('Week Start')] === week);
  if (index < 0 && create) {
    s.appendRow([reference, "'" + week, token(), '[]', 'new', '', '', now()].map(safeCell));
    index = rows.length; rows.push(dhAvailRows_(s)[index]);
  }
  return index < 0 ? null : { s, index, row: index + 2, r: rows[index] };
}
function dhAvailSet_(found, values) {
  Object.keys(values).forEach(k => found.s.getRange(found.row, dhAvailCol_(k) + 1).setValue(safeCell(values[k])));
  Object.keys(values).forEach(k => { found.r[dhAvailCol_(k)] = String(values[k]).replace(/^'/, ''); });
}
function dhAvailPageUrl_(reference, week, key) {
  const site = cfg('WEBSITE_URL', 'https://mfds824.github.io/DwellHunt/').replace(/\/?$/, '/');
  // Opened as a Telegram Mini App, which adds its own launch data to the # part, so the listing, week and key travel in
  // the query instead. The page sends no referrer, and the key works only for this listing and week.
  return cfg('OWNER_AVAILABILITY_PAGE', site + 'owner-availability.html') + '?r=' + encodeURIComponent(reference) + '&w=' + week + '&k=' + key +
    (dhIsDevelopment_() ? '&api=dev' : '');
}
function dhAvailLastWeek_(reference, week) {
  const last = dhAvailRow_(reference, dhAvailAddDays_(week, -7), false);
  return last && last.r[dhAvailCol_('Status')] === 'saved' ? dhAvailParse_(last.r[dhAvailCol_('Slots')]) : [];
}
function dhAvailButtons_(reference, week, key, done) {
  // A Mini App button (web_app) opens the page inside Telegram, and the page closes itself after saving.
  const rows = [[{ text: '🗓 ' + (done ? 'Change my times' : 'Choose my times'), web_app: { url: dhAvailPageUrl_(reference, week, key) } }]];
  if (!done) {
    const b = (text, op) => ({ text, callback_data: 'A|' + reference + '|' + week + '|' + op });
    rows.push(dhAvailLastWeek_(reference, week).length ? [b('🔁 Same as last week', 's'), b('⏸ Pause this week', 'p')] : [b('⏸ Pause this week', 'p')]);
  }
  return { inline_keyboard: rows };
}
function dhAvailSummary_(slots) {
  if (!slots.length) return 'no times';
  const byDay = {}; slots.forEach(s => { (byDay[s[0]] = byDay[s[0]] || []).push(s.slice(2)); });
  return slots.length + ' time' + (slots.length === 1 ? '' : 's') + ' (' + Object.keys(byDay).sort().map(d => DH_AVAIL_DAYS[+d] + ' ' + byDay[d].length).join(', ') + ')';
}

/** Sends the owner the link for a week. kind: 'invite' (Sunday), 'reminder' (Monday) or 'manual' (/times). */
function dhAvailSend_(listing, week, kind) {
  const found = dhAvailRow_(listing.reference, week, true), col = dhAvailCol_, h = dhLeadHtml_;
  const status = found.r[col('Status')], done = status === 'saved' || status === 'paused';
  const head = kind === 'reminder' ? '⏰ <b>Reminder: choose your video viewing times</b>' : '📅 <b>Video viewing times for ' + (week === dhAvailThisMonday_() ? 'this week' : 'next week') + '</b>';
  const body = done ? (status === 'paused' ? 'You paused video viewings for ' : 'Your times for ') + h(dhAvailWeekText_(week)) + (status === 'paused' ? '.' : ': ' + h(dhAvailSummary_(dhAvailParse_(found.r[col('Slots')]))) + '.') + ' Tap below to change them.'
    : ['Which times from ' + h(dhAvailWeekText_(week)) + ' can you show your home on a video call?', '',
      'Buyers can only ask for the times you choose, and you approve every request before anything is booked.',
      kind === 'reminder' ? 'Until you choose, buyers cannot book a video viewing this week. Busy? Tap Pause this week.' : 'It takes about a minute.'].join('\n');
  const sent = dhTgSendVerified_(listing.contact.chat, [head, '🏠 ' + h(listing.title) + ' (' + h(listing.reference) + ')', '', body].join('\n'),
    dhAvailButtons_(listing.reference, week, found.r[col('Link Key')], done), 'owner');
  if (sent) dhAvailSet_(found, kind === 'reminder' ? { 'Reminded At': now() } : { 'Invited At': found.r[col('Invited At')] || now(), Status: status === 'new' ? 'invited' : status });
  return sent;
}

/** Gateway action "owner_availability_tick" (Worker cron every five minutes, only when its schedule flag is on). */
function dhAvailTick_() {
  if (!dhAvailLive_()) return { httpStatus: 200, status: 'availability_off', processed: 0 };
  const t = dhAvailSl_(), col = dhAvailCol_;
  let processed = 0, errors = 0;
  const run = (week, kind, wanted) => dhAvailEligible_().forEach(l => {
    if (processed >= DH_AVAIL_SEND_LIMIT) return;
    const found = dhAvailRow_(l.reference, week, false);
    if (!wanted(found ? found.r : null)) return;
    processed++;
    try { if (!dhAvailSend_(l, week, kind)) errors++; } catch (e) { errors++; log(l.reference, 'AVAILABILITY_SEND_FAILED'); }
  });
  // Sunday 18:00 onwards: the link for next week. Monday 12:30 onwards: one reminder for this week.
  if (t.dow === 6 && t.hm >= '1800') run(dhAvailAddDays_(t.date, 1), 'invite', r => !r || !r[col('Invited At')]);
  if (t.dow === 0 && t.hm >= '1230') run(t.date, 'reminder', r => !r || (['saved', 'paused'].indexOf(r[col('Status')]) < 0 && !r[col('Reminded At')]));
  return { httpStatus: 200, status: 'availability_checked', processed, errors };
}

/** Applies "same as last week", "pause" or a saved list. Returns the slots now saved, or null if last week had none. */
function dhAvailApply_(found, reference, week, op, slots) {
  if (op === 's') { const last = dhAvailLastWeek_(reference, week); if (!last.length) return null; slots = last; }
  const values = op === 'p' ? { Slots: '[]', Status: 'paused' } : { Slots: JSON.stringify(slots), Status: 'saved' };
  dhAvailSet_(found, Object.assign(values, { 'Updated At': now() }));
  return op === 'p' ? [] : slots;
}
function dhAvailTold_(listing, week, op, slots) {
  const h = dhLeadHtml_, line = op === 'p' ? '⏸ Paused' : '✅ ' + h(dhAvailSummary_(slots));
  dhAdminSend_('📅 <b>Owner viewing times</b> · ' + h(listing.reference) + ' · ' + h(dhAvailWeekText_(week)) + '\n' + line);
}

/** Owners bot buttons: A|reference|week|op (s = same as last week, p = pause). Only the listing's own chat may use them. */
function dhAvailTgAction_(q) {
  const parts = String(q.data || '').split('|'), reference = parts[1], week = parts[2], op = parts[3];
  const fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  const listing = /^OL-\d{4}-\d{4}$/.test(reference || '') && /^\d{4}-\d{2}-\d{2}$/.test(week || '') ? dhAvailListing_(reference) : null;
  if (!listing || listing.contact.bot !== DH_TG_BOT_ || fromChat !== listing.contact.chat || String(q.from && q.from.id) !== fromChat) fail('UNAUTHORIZED_AGENT', 403);
  if (op !== 's' && op !== 'p') fail('INVALID_AGENT_ACTION', 400);
  if (!dhAvailLive_()) { ack(q, 'Video viewing times are not open yet.'); return { ignored: true }; }
  if (week < dhAvailThisMonday_()) { ack(q, 'That week has passed.'); return { ignored: true }; }
  const found = dhAvailRow_(reference, week, true);
  const slots = dhAvailApply_(found, reference, week, op, []);
  if (!slots) { ack(q, 'No times were saved last week. Tap Choose my times.'); return { ignored: true }; }
  const h = dhLeadHtml_;
  try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: dhAvailButtons_(reference, week, found.r[dhAvailCol_('Link Key')], true) }); }
  catch (e) { log(reference, 'AVAILABILITY_BUTTON_UPDATE_FAILED'); }
  dhTgSendVerified_(fromChat, op === 'p' ? '⏸ Video viewings are paused for ' + h(dhAvailWeekText_(week)) + '. Buyers will not see any times that week.'
    : '✅ Same as last week: ' + h(dhAvailSummary_(slots)) + ' for ' + h(dhAvailWeekText_(week)) + '.');
  dhAvailTold_(listing, week, op, slots);
  ack(q, op === 'p' ? 'Paused.' : 'Saved.');
  return { status: op === 'p' ? 'availability_paused' : 'availability_same' };
}

/** Gateway action "owner_availability" from the slot page: { reference, week, key, op: get | save | same | pause, slots }. */
function dhAvailPage_(p) {
  const reference = String(p.reference || ''), week = String(p.week || ''), op = String(p.op || '');
  if (!/^OL-\d{4}-\d{4}$/.test(reference) || !/^\d{4}-\d{2}-\d{2}$/.test(week) || ['get', 'save', 'same', 'pause'].indexOf(op) < 0) fail('INVALID_REQUEST', 422);
  const found = dhAvailRow_(reference, week, false);
  if (!found || !equal(p.key, found.r[dhAvailCol_('Link Key')])) fail('LINK_INVALID', 403);
  const listing = dhAvailListing_(reference);
  if (!listing) fail('LISTING_NOT_AVAILABLE', 409);
  const col = dhAvailCol_;
  const state = () => ({ httpStatus: 200, ok: true, status: found.r[col('Status')], title: listing.title, week,
    slots: dhAvailParse_(found.r[col('Slots')]), paused: found.r[col('Status')] === 'paused', lastWeek: dhAvailLastWeek_(reference, week).length,
    editable: week >= dhAvailThisMonday_() });
  if (op === 'get') return state();
  if (!dhAvailLive_()) fail('NOT_OPEN', 409);
  if (week < dhAvailThisMonday_()) fail('WEEK_PASSED', 409);
  const code = op === 'same' ? 's' : op === 'pause' ? 'p' : 'save';
  const slots = dhAvailApply_(found, reference, week, code, dhAvailCleanSlots_(p.slots));
  if (!slots) fail('NO_LAST_WEEK', 409);
  const h = dhLeadHtml_;
  dhTgSendVerified_(listing.contact.chat, code === 'p' ? '⏸ Video viewings are paused for ' + h(dhAvailWeekText_(week)) + '.'
    : '✅ Saved: ' + h(dhAvailSummary_(slots)) + ' for ' + h(dhAvailWeekText_(week)) + '.', undefined, 'owner');
  dhAvailTold_(listing, week, code, slots);
  return state();
}

/** /times on the Owners bot (owner) or /times OL-2611-0001 [next] on the admin bot: sends the link now. */
function dhAvailOwnerCommand_(chat, mine) {
  if (!dhAvailLive_()) { dhTgSendVerified_(chat, 'Video viewing times are not open yet. We will let you know.'); return { status: 'availability_off' }; }
  const listings = mine.map(l => dhAvailListing_(l.reference)).filter(l => l && l.contact.chat === chat);
  if (!listings.length) { dhTgSendVerified_(chat, 'Video viewing times are only for live listings that offer video viewings. To offer them, message us here.'); return { status: 'availability_not_offered' }; }
  if (!dhAvailLive_()) { dhTgSendVerified_(chat, 'Video viewing times are not open yet. We will let you know.'); return { status: 'availability_off' }; }
  listings.forEach(l => dhAvailSend_(l, dhAvailUpcoming_(), 'manual'));
  return { status: 'availability_link_sent' };
}
function dhAvailAdminCommand_(text) {
  const h = dhLeadHtml_, m = /^\/times(?:@\w+)?\s+(OL-\d{4}-\d{4})(?:\s+(next))?\s*$/i.exec(text);
  if (!m) { dhAdminSend_('⚠️ Use /times OL-2611-0001 (this week, or next week on Sundays) or /times OL-2611-0001 next'); return { status: 'admin_missing_text' }; }
  if (!dhAvailLive_()) { dhAdminSend_('⚠️ Video viewing times are switched off in Production (OWNER_AVAILABILITY_LIVE).'); return { status: 'availability_off' }; }
  const reference = m[1].toUpperCase(), listing = dhAvailListing_(reference);
  if (!listing) { dhAdminSend_('⚠️ ' + h(reference) + ' cannot take video viewing times: it must be live, offer video viewings, and its owner must be connected to the Owners bot.'); return { status: 'admin_availability_refused' }; }
  if (!dhAvailLive_()) { dhAdminSend_('⚠️ Video viewing times are switched off in Production (OWNER_AVAILABILITY_LIVE).'); return { status: 'availability_off' }; }
  const week = m[2] ? dhAvailAddDays_(dhAvailThisMonday_(), 7) : dhAvailUpcoming_();
  const sent = dhAvailSend_(listing, week, 'manual');
  dhAdminSend_(sent ? '✅ Sent ' + h(reference) + ' the viewing-times link for ' + h(dhAvailWeekText_(week)) + '.' : '⚠️ Could not reach the owner of ' + h(reference) + ' on Telegram.');
  return { status: sent ? 'admin_availability_sent' : 'admin_send_failed' };
}
