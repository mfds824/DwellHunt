/* Buyer video viewing requests on owner listings (virtual viewing system, Stage 2).
 * The listing page shows the owner's free times (OwnerAvailability.gs) in the buyer's own time zone; the buyer picks one,
 * answers three short questions and accepts two rules (no recording; DwellHunt never asks for an advance before an
 * in-person visit and deed check). The request is saved here and the buyer gets a "request received" email.
 * Stage 3 adds the score and the owner's Telegram approval; until then the team sees each request in the admin chat.
 *  - gateway "owner_slots_public" { reference }: the free 30-minute times, as UTC ISO start times.
 *  - gateway "viewing_request" (Worker checks the human check first): saves one request.
 * Free = inside a saved week of this or next week, starting at least DH_VR_LEAD_HOURS from now, and not already
 * approved for someone else. Several buyers may ask for the same time; the owner chooses (Stage 3). */
var DH_VR_SHEET = 'DwellHunt_Viewing_Requests';
var DH_VR_COLUMNS = ['Request ID', 'Created At', 'Reference', 'Slot UTC', 'Slot Sri Lanka', 'Name', 'Email', 'WhatsApp', 'Time Zone',
  'Answers', 'Message', 'Status', 'Score', 'Manage Key', 'Updated At', 'Answer By', 'Decision', 'Meet Link', 'Confirmed At', 'Buyer Reminded', 'Owner Reminded', 'Join Sent', 'Feedback Asked', 'Owner Rating', 'Feedback', 'Feedback At',
  'Kind', 'Address', 'Address At', 'Feedback Reminded'];
/* Kind: '' or 'video' = a 30-minute video call; 'visit' = a 1-hour in-person visit. Address / Address At: the address and
 * directions the owner sent for an accepted visit (phone numbers and emails removed), forwarded to the buyer. */
var DH_VR_OPEN = ['requested', 'approved'];
var DH_VR_LEAD_HOURS = 12; // the owner has up to 12 hours to answer, so nothing sooner is offered
var DH_VR_ANSWERS = {
  timeline: ['now', '1-3', '3-6', 'later'],            // when they plan to move or buy
  payment: ['cash', 'loan-approved', 'loan-applying', 'not-yet'], // sale listings
  occupants: ['family', 'couple', 'single', 'sharing', 'company'], // rentals
  budget: ['yes', 'close', 'no'],                       // does the price fit
};

function dhVrSheet_() { dhAddNewColumns_(DH_VR_SHEET, DH_VR_COLUMNS, DH_VR_COLUMNS.length - 4); return sheet(DH_VR_SHEET, DH_VR_COLUMNS); }
function dhVrKind_(r) { return r[DH_VR_COLUMNS.indexOf('Kind')] === 'visit' ? 'visit' : 'video'; }
function dhVrMinutes_(kind) { return kind === 'visit' ? 60 : 30; }
/** "in-person visit" or "video viewing", for messages. */
function dhVrWhat_(kind) { return kind === 'visit' ? 'in-person visit' : 'video viewing'; }
function dhVrCol_(name) { return DH_VR_COLUMNS.indexOf(name); }
function dhVrRows_(s) {
  return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, DH_VR_COLUMNS.length).getDisplayValues().map(r => r.map(v => String(v).replace(/^'/, ''))) : [];
}
/** "d-HHMM" of the week starting on week (Sri Lanka time) as a UTC ISO time. */
function dhVrSlotIso_(week, slot) {
  const d = Number(slot[0]), h = Number(slot.slice(2, 4)), m = Number(slot.slice(4, 6));
  return new Date(Date.parse(week + 'T00:00:00Z') + d * 86400000 + (h * 60 + m - 330) * 60000).toISOString().replace('.000Z', 'Z');
}
function dhVrSlText_(iso) {
  const t = new Date(Date.parse(iso) + 330 * 60000);
  return DH_AVAIL_DAYS[(t.getUTCDay() + 6) % 7] + ' ' + t.getUTCDate() + ' ' + DH_AVAIL_MONTHS[t.getUTCMonth()] + ', ' +
    ('0' + t.getUTCHours()).slice(-2) + ':' + ('0' + t.getUTCMinutes()).slice(-2) + ' Sri Lanka time';
}

/** The free start times for a listing, soonest first. kind 'video' (30 minutes, only if the listing offers video viewings)
 * or 'visit' (1 hour). A time is taken when it overlaps an accepted viewing of either kind. */
function dhVrFreeSlots_(reference, kind) {
  kind = kind === 'visit' ? 'visit' : 'video';
  const listing = dhAvailLive_() ? dhAvailListing_(reference) : null;
  if (!listing || (kind === 'video' && !listing.video)) return [];
  const col = dhAvailCol_, vc = dhVrCol_, first = dhAvailThisMonday_(), weeks = [first, dhAvailAddDays_(first, 7)], length = dhVrMinutes_(kind) * 60000;
  const busy = dhVrRows_(dhVrSheet_()).filter(r => r[vc('Reference')] === reference && r[vc('Status')] === 'approved')
    .map(r => { const start = Date.parse(r[vc('Slot UTC')]); return [start, start + dhVrMinutes_(dhVrKind_(r)) * 60000]; });
  const earliest = Date.now() + DH_VR_LEAD_HOURS * 3600000, out = [];
  dhAvailRows_(dhAvailSheet_()).forEach(r => {
    if (r[col('Reference')] !== reference || weeks.indexOf(r[col('Week Start')]) < 0 || r[col('Status')] !== 'saved') return;
    (kind === 'visit' ? dhAvailVisits_(r) : dhAvailParse_(r[col('Slots')])).forEach(s => {
      const iso = dhVrSlotIso_(r[col('Week Start')], s), start = Date.parse(iso);
      if (start >= earliest && !busy.some(b => start < b[1] && start + length > b[0])) out.push(iso);
    });
  });
  return out.sort();
}
function dhVrSlotsPublic_(p) {
  const reference = String((p && p.reference) || '');
  if (!/^OL-\d{4}-\d{4}$/.test(reference)) fail('INVALID_REQUEST', 422);
  // An agent's listing: the free times that agent chose to share (AgentTimes.gs).
  const agent = typeof dhAgentSlotsPublic_ === 'function' ? dhAgentSlotsPublic_(reference) : null;
  if (agent) return { httpStatus: 200, ok: true, slots: agent.slots, visitSlots: agent.visitSlots };
  // On an owner's listing in-person visit times are never public: a buyer sees them only on their feedback page after a video call.
  return { httpStatus: 200, ok: true, slots: dhVrFreeSlots_(reference, 'video'), visitSlots: [] };
}

function dhVrClean_(p) {
  const fields = {};
  const reference = String(p.reference || ''), slot = String(p.slot || '');
  const name = clean(p.name, 80), email = clean(p.email, 120).toLowerCase(), digits = String(p.whatsapp || '').replace(/[^\d]/g, '');
  const zone = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(String(p.timezone || '')) ? String(p.timezone).slice(0, 60) : 'Asia/Colombo';
  if (!/^OL-\d{4}-\d{4}$/.test(reference)) fields.reference = 'invalid';
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00Z$/.test(slot)) fields.slot = 'invalid';
  if (name.length < 2) fields.name = 'required';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = 'invalid';
  if (digits.length < 8 || digits.length > 15) fields.whatsapp = 'invalid';
  const a = p.answers && typeof p.answers === 'object' ? p.answers : {}, answers = {};
  ['timeline', 'budget'].forEach(k => { if (DH_VR_ANSWERS[k].indexOf(a[k]) >= 0) answers[k] = a[k]; else fields[k] = 'required'; });
  if (DH_VR_ANSWERS.payment.indexOf(a.payment) >= 0) answers.payment = a.payment;
  if (DH_VR_ANSWERS.occupants.indexOf(a.occupants) >= 0) answers.occupants = a.occupants;
  if (p.rules !== true) fields.rules = 'required';
  if (p.consent !== true) fields.consent = 'required';
  return { fields, reference, slot, name, email, whatsapp: '+' + digits, zone, answers, message: clean(p.message, 600), kind: p.kind === 'visit' ? 'visit' : 'video' };
}

/** Gateway action "viewing_request". */
function dhViewingRequest_(p) {
  const v = dhVrClean_(p || {});
  if (Object.keys(v.fields).length) fail('INVALID_REQUEST', 422, v.fields);
  if (!dhAvailLive_()) fail('NOT_OPEN', 409);
  // In-person visits follow a completed video call (dhVrVisitAfterVideo_), never a public request.
  if (v.kind === 'visit') fail('VIDEO_FIRST', 409);
  const listing = dhAvailListing_(v.reference);
  if (!listing || (v.kind === 'video' && !listing.video)) fail('LISTING_NOT_AVAILABLE', 409);
  const sale = (dhOwnerListingRow_(v.reference).pub || {}).purpose === 'buy';
  if (sale ? !v.answers.payment : !v.answers.occupants) fail('INVALID_REQUEST', 422, sale ? { payment: 'required' } : { occupants: 'required' });
  if (sale) delete v.answers.occupants; else delete v.answers.payment;
  if (dhVrFreeSlots_(v.reference, v.kind).indexOf(v.slot) < 0) fail('SLOT_TAKEN', 409);
  const s = dhVrSheet_(), col = dhVrCol_, rows = dhVrRows_(s);
  const mine = rows.filter(r => r[col('Email')] === v.email && DH_VR_OPEN.indexOf(r[col('Status')]) >= 0);
  if (mine.some(r => r[col('Reference')] === v.reference && dhVrKind_(r) === v.kind)) fail('ALREADY_REQUESTED', 409);
  if (mine.length >= 3) fail('TOO_MANY_REQUESTS', 429);
  return dhVrCreate_(v, listing);
}
/** Saves a checked request, emails the buyer, tells the team and asks the owner. */
function dhVrCreate_(v, listing) {
  const s = dhVrSheet_(), col = dhVrCol_, rows = dhVrRows_(s);
  const n = rows.filter(r => r[col('Request ID')].indexOf('VR-' + Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyMM')) === 0).length + 1;
  const id = 'VR-' + Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyMM') + '-' + ('000' + n).slice(-4);
  const score = dhVrScore_(v.answers, v.message), answerBy = dhVrAnswerBy_(v.slot);
  s.appendRow([id, now(), v.reference, "'" + v.slot, dhVrSlText_(v.slot), v.name, v.email, "'" + v.whatsapp, v.zone, JSON.stringify(v.answers),
    v.message, 'requested', score.score, (v.key = token()), now(), answerBy, '', '', '', '', '', '', '', '', '', '', v.kind, '', '', ''].map(safeCell));
  dhVrBuyerEmail_(v, id, listing);
  dhVrAdminAlert_(v, id, listing, score);
  dhVrOwnerAsk_(id);
  return { httpStatus: 200, ok: true, status: 'requested', booking_id: id };
}

var DH_VR_LABELS = {
  timeline: { now: 'Within a month', '1-3': 'In 1-3 months', '3-6': 'In 3-6 months', later: 'Later / just looking' },
  payment: { cash: 'Cash / own funds', 'loan-approved': 'Home loan approved', 'loan-applying': 'Applying for a home loan', 'not-yet': 'Not decided yet' },
  occupants: { family: 'A family', couple: 'A couple', single: 'One person', sharing: 'Friends sharing', company: 'A company / staff' },
  budget: { yes: 'Price fits the budget', close: 'Close to the budget', no: 'Above the budget' },
};
function dhVrAnswerLines_(answers) {
  return ['timeline', 'payment', 'occupants', 'budget'].filter(k => answers[k]).map(k => DH_VR_LABELS[k][answers[k]]);
}
function dhVrAdminAlert_(v, id, listing, score) {
  const h = dhLeadHtml_;
  dhAdminSend_([(v.kind === 'visit' ? '🏠 <b>In-person visit request</b> · ' : '🎥 <b>Video viewing request</b> · ') + h(id), '🏠 ' + h(listing.title) + ' (' + h(listing.reference) + ')',
    '🕑 ' + h(dhVrSlText_(v.slot)) + (v.zone !== 'Asia/Colombo' ? ' · buyer in ' + h(v.zone) : ''), '',
    '👤 ' + h(v.name), '✉️ ' + h(v.email), '📱 ' + h(v.whatsapp) + dhLeadWhatsApp_(v.whatsapp), '',
    '⭐ ' + h(score.label) + ' · ' + score.score + '/100',
    dhVrAnswerLines_(v.answers).map(x => '• ' + h(x)).join('\n'),
    v.message ? '\n💬 "' + h(v.message) + '"' : '', '',
    'The owner was asked on the Owners bot and must answer by ' + h(dhVrSlText_(dhVrAnswerBy_(v.slot))) + '.'].filter(x => x !== '').join('\n'));
}
function dhVrBuyerEmail_(v, id, listing) {
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && v.email !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(id, 'DEV_VR_EMAIL_SKIPPED'); return 'skipped'; }
  try {
    const when = dhVrBuyerTime_(v.slot, v.zone), manage = dhVrManageUrl_(id, v.key);
    if (v.kind === 'visit') return dhVrVisitRequestEmail_(v, id, listing, when, manage);
    const text = ['Hi ' + v.name + ',', '',
      'Thank you for asking for a video viewing of ' + listing.title + ' (' + listing.reference + ').', '',
      'Requested time: ' + when + '.', 'Your request: ' + id, '',
      'The owner will answer within 12 hours. If they accept, we will email you the video call link. If that time does not work for them, we will suggest other times.', '',
      'Please remember:', '- Keep your camera on during the call, so the owner can see who they are showing their home to.', '- Do not record the call.',
      '- DwellHunt never asks for an advance or deposit before you or someone you trust has visited in person and a lawyer has checked the deed.', '',
      'After the call you can tell us how it went and, if you are interested, book an in-person visit.', '',
      'Change of plans? Cancel or choose another time here: ' + manage, '',
      'If you did not send this request, you can ignore this email.', '', 'DwellHunt'].join('\n');
    const html = '<p>Hi ' + esc(v.name) + ',</p><p>Thank you for asking for a video viewing of <b>' + esc(listing.title) + '</b> (' + esc(listing.reference) + ').</p>' +
      '<p>Requested time: <b>' + esc(when) + '</b><br>Your request: ' + esc(id) + '</p>' +
      '<p>The owner will answer within 12 hours. If they accept, we will email you the video call link. If that time does not work for them, we will suggest other times.</p>' +
      '<p>Please remember:</p><ul><li>Do not record the call.</li><li>DwellHunt never asks for an advance or deposit before you or someone you trust has visited in person and a lawyer has checked the deed.</li></ul>' +
      '<p>Change of plans? <a href="' + esc(manage) + '">Cancel or choose another time</a>.</p>' +
      '<p style="color:#666;font-size:12px">If you did not send this request, you can ignore this email.</p><p>DwellHunt</p>';
    MailApp.sendEmail({ to: v.email, subject: 'Video viewing request received: ' + listing.title, body: text, htmlBody: html, name: 'DwellHunt' });
    return now();
  } catch (e) { log(id, 'VR_EMAIL_FAILED'); return 'failed'; }
}

/** "Request received" for an in-person visit. */
function dhVrVisitRequestEmail_(v, id, listing, when, manage) {
  const text = ['Hi ' + v.name + ',', '',
    'Thank you for asking to visit ' + listing.title + ' (' + listing.reference + ') in person, after your video viewing.', '',
    'Requested time: ' + when + ' (1 hour).', 'Your request: ' + id, '',
    'The owner will answer within 12 hours. If they accept, we will email you the address and directions from the owner. If that time does not work for them, we will suggest other times.', '',
    'Please remember:', '- Bring someone with you if you can.', '- Never pay an advance, deposit or "holding fee" at the visit, and not before a lawyer has checked the deed. DwellHunt never asks for one.', '',
    'Change of plans? Cancel or choose another time here: ' + manage, '',
    'If you did not send this request, you can ignore this email.', '', 'DwellHunt'].join('\n');
  MailApp.sendEmail({ to: v.email, subject: 'Visit request received: ' + listing.title, body: text, name: 'DwellHunt' });
  return now();
}
