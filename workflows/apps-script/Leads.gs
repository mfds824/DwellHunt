/* DwellHunt website enquiries (replaces the archived n8n lead workflow).
 * Reached only through the authenticated gateway: action "lead" (new enquiry), "lead_digest" (lead
 * maintenance every fifth minute: daily outcome check, evening COLD digest, Monday learning report)
 * and Telegram button presses arriving through action "telegram".
 * The Cloudflare Worker has already checked the origin, Turnstile, the honeypot field and contact details.
 * Leads live in DwellHunt_Leads of the context's spreadsheet (LIVE_SPREADSHEET_ID in production).
 * Notification failures never lose the lead. */
var DH_LEAD_SHEET = 'DwellHunt_Leads';
var DH_LEAD_SCORE_VERSION = 'v5';
var DH_LEAD_COLUMNS = ['Date', 'Lead ID', 'Customer Name', 'Phone', 'Email', 'Customer Type', 'Property', 'Property ID',
  'Preferred Location', 'Budget', 'Preferred Date', 'Message', 'Source', 'Consent At', 'Lead Status',
  'Ai lead score', 'Ai lead priority', 'Ai lead reason', 'Ai next action', 'Ai analyzed at',
  'Telegram Sent', 'Confirmation Email Sent', 'Score Version', 'Alert Key', 'Status Updated At', 'Outcome', 'Outcome At',
  'Consent Version', 'Marketing Consent At', 'Redacted At', 'Timeline',
  // Test: 'yes' for our own enquiries. Experiment: the split test version the buyer saw (Experiments.gs). Success At: first viewing done or deal.
  // Preferred Time: the agent's free time the buyer chose, Sri Lanka time, such as '10:00 am'.
  // Time Zone: where the buyer's device said it was, such as 'Europe/London'; the buyer can change it on the form.
  'Test', 'Experiment', 'Success At', 'Preferred Time', 'Time Zone'];
// Buttons on lead alerts: op -> [button text, Lead Status, Outcome or '' when the press is not an outcome].
var DH_LEAD_OPS = { c: ['✅ Contacted', 'contacted', ''], n: ['❌ Not interested', 'not interested', 'not interested'],
  v: ['🏠 Viewing done', 'viewing done', 'viewing done'], d: ['🤝 Deal done', 'deal', 'deal'],
  m: ['🚫 Did not come', 'did not come', 'did not come'], p: ['💰 Offer made', 'offer made', 'offer made'],
  x: ['📵 No answer', 'no answer', ''] }; // x is offered on the Agents bot only (AgentReminders.gs)
// Which buttons still make sense after each status.
var DH_LEAD_NEXT_OPS = { 'new': ['c', 'n', 'v', 'd'], 'follow-up': ['c', 'n', 'v', 'd'], contacted: ['v', 'm', 'd', 'n'], 'no answer': ['c', 'v', 'd', 'n'],
  'viewing booked': ['v', 'm'], 'did not come': ['c', 'n'], 'viewing done': ['p', 'd', 'n'], 'offer made': ['d', 'n'], deal: [], 'not interested': [] };
var DH_LEAD_POSITIVE = ['viewing booked', 'viewing done', 'offer made', 'deal'];
var DH_LEAD_NO_RESPONSE_DAYS = 14;
// Success is a viewing done (an offer means there was one) or a deal within this many days of the enquiry (user's decision, 2026-12-20). An answered lead with
// no outcome by then gets "no result"; a later viewing or deal still replaces it.
var DH_LEAD_SUCCESS = ['viewing done', 'offer made', 'deal'], DH_LEAD_SUCCESS_DAYS = 28;
var DH_LEAD_REPORT_HOUR = 9; // Monday, Sri Lanka time
var DH_LEAD_DISPOSABLE = /@(mailinator|guerrillamail|10minutemail|temp-?mail|yopmail|trashmail|sharklasers|getnada|dispostable|maildrop|fakeinbox)\./i;
var DH_LEAD_LOW_INTENT = /\b(just (browsing|looking|curious|checking)|not urgent|no rush|not in a (hurry|rush)|maybe (later|next year|someday)|next year)\b/i;
// The same in Sinhala, Tamil, Singlish and Tanglish ("no hurry", "just looking", "next year").
var DH_LEAD_LOW_INTENT_LOCAL = new RegExp(['හදි(?:ස්)?සියක්\\s*(?:නැ|නෑ)', '(?:නිකන්|නිකම්)\\s*(?:බල|බැලු)', 'ලබන\\s*(?:අවුරුද්දේ|වසරේ)',
  'அவசர(?:ம்\\s*இல்ல|மில்ல)', 'சும்மா\\s*(?:பார்|பாக்)', 'அடுத்த\\s*(?:வருட|வருஷ|ஆண்டு)',
  '\\bhad(?:h)?iss?iyak\\s*(?:na|ne)', '\\bnika[nm]\\s*bal', '\\blabana\\s*a[vw]urud', '\\ba[vw]asaram\\s*ill', '\\bsumma\\s*pa(?:a)?[rk]', '\\bad[ud]th?a\\s*var[uo]'].join('|'), 'i');
// Stored as HOT, WARM and COLD; people see COLD as "Later", so nobody reads it as "do not bother".
var DH_LEAD_STYLE = { HOT: ['🔥', 'HOT LEAD', 'Reply within 2 hours (daytime)'], WARM: ['🟡', 'WARM LEAD', 'Reply today'],
  COLD: ['🔵', 'LATER', 'Reply within 2 days'] };
var DH_LEAD_HOT = 55, DH_LEAD_WARM = 20, DH_LEAD_SOON_DAYS = 14;
// The optional "How soon are you hoping to find a home?" answer: [plain words, points]. Easy to say, so it earns less than an action.
var DH_LEAD_TIMELINES = { now: ['Hoping to find a place within a month', 10], '1-3': ['Hoping to find a place in 1 to 3 months', 5], later: ['Just starting to look', 0] };
// Country code -> time zone; '' where the country has several.
var DH_LEAD_ZONES = { '1': '', '7': '', '61': '', '44': 'Europe/London', '33': 'Europe/Paris', '39': 'Europe/Rome', '41': 'Europe/Zurich', '46': 'Europe/Stockholm',
  '47': 'Europe/Oslo', '49': 'Europe/Berlin', '31': 'Europe/Amsterdam', '60': 'Asia/Kuala_Lumpur', '64': 'Pacific/Auckland', '65': 'Asia/Singapore', '81': 'Asia/Tokyo',
  '82': 'Asia/Seoul', '86': 'Asia/Shanghai', '91': 'Asia/Kolkata', '357': 'Asia/Nicosia', '852': 'Asia/Hong_Kong', '960': 'Indian/Maldives', '965': 'Asia/Kuwait',
  '966': 'Asia/Riyadh', '968': 'Asia/Muscat', '971': 'Asia/Dubai', '973': 'Asia/Bahrain', '974': 'Asia/Qatar' };
var DH_LEAD_DIGEST_HOUR = 18; // Sri Lanka time
var DH_LEAD_DIGEST_PENDING = 'digest pending';
// Only a viewing that was accepted or took place counts towards the score; a request, cancellation or expiry does not.
var DH_LEAD_BOOKED = ['approved', 'awaiting_meeting_setup', 'confirmed', 'completed'];
// Retention is off until a period is set in Script Properties; shorter values are ignored so a typo cannot wipe recent records.
var DH_RETENTION_MIN_DAYS = 90;
var DH_LEAD_PERSONAL = ['Customer Name', 'Phone', 'Email', 'Preferred Location', 'Budget', 'Message', 'Alert Key', 'Time Zone'];

/** Website message templates, and older ones, which carry no buyer intent of their own. */
function dhLeadIsTemplate_(message, title) {
  const n = s => String(s || '').toLowerCase().replace(/[‘’“”"'`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const m = n(message);
  if (!m) return true;
  return ['Hello, I am interested in "' + title + '". Please send more details regarding title deeds and schedule a viewing.',
    'Hello, I\'m interested in "' + title + '". Please send me more details.',
    'Hello, I\'d like to arrange a viewing of "' + title + '".',
    'Hello, I\'m interested in renting "' + title + '". Is it still available?'].some(t => n(t) === m);
}

/** Days from today (Sri Lanka) to a YYYY-MM-DD viewing date; null when absent or in the past. */
function dhLeadDaysAhead_(date) {
  if (!date) return null;
  const today = Date.parse(Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyyy-MM-dd') + 'T00:00:00Z');
  const days = Math.round((Date.parse(date + 'T00:00:00Z') - today) / 86400000);
  return Number.isFinite(days) && days >= 0 ? days : null;
}

/** A web link that is not a page of our own site. Buyers often paste the listing they are asking about. */
function dhLeadForeignLink_(message) {
  let site = '';
  try { site = cfg('WEBSITE_URL', ''); } catch (e) { site = ''; }
  const own = ['https://mfds824.github.io/DwellHunt', site].filter(Boolean)
    .map(u => u.replace(/^https?:\/\//i, '').replace(/\/+$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const rest = String(message || '').replace(new RegExp('(?:https?:\\/\\/)?(?:' + own.join('|') + ')(?=[\\/#?\\s]|$)\\S*', 'gi'), ' ');
  return /(https?:\/\/|www\.)/i.test(rest);
}
/** "Just looking", "no rush" or "next year" in English, Singlish, Tanglish, Sinhala or Tamil. */
function dhLeadLowIntent_(message) {
  const text = String(message || '').replace(/[\u200b-\u200d]/g, '');
  return DH_LEAD_LOW_INTENT.test(text) || DH_LEAD_LOW_INTENT_LOCAL.test(text);
}

/** Why a lead matters, in plain words for the agent. Works for a new lead and, through dhLeadRowWhy_, for a saved one. */
function dhLeadWhy_(f) {
  const days = dhLeadDaysAhead_(f.date), video = f.type === 'video_viewing', out = [];
  if (video || f.type === 'schedule_tour') out.push((video ? 'Wants a video viewing' : 'Wants to view') +
    (days === null ? '' : days === 0 ? ' today' : days === 1 ? ' tomorrow' : ' in ' + days + ' days'));
  if (DH_LEAD_TIMELINES[f.timeline]) out.push(DH_LEAD_TIMELINES[f.timeline][0]);
  if (f.returning) out.push('Returning buyer');
  if (f.phone) out.push('Gave phone');
  if (f.own) out.push('Wrote own message');
  if (f.lowIntent) out.push('Says no rush');
  if (f.link) out.push('⚠️ Check the link before opening it');
  return out;
}
function dhLeadRowWhy_(r) {
  const g = name => String(r[dhLeadCol_(name)] || ''), reason = g('Ai lead reason');
  return dhLeadWhy_({ type: g('Customer Type'), date: g('Preferred Date'), timeline: g('Timeline'), phone: g('Phone'), own: /own message/.test(reason),
    returning: /Already booked|Earlier enquiry led/.test(reason), lowIntent: /low urgency/.test(reason), link: /web link/i.test(reason) });
}
/** "Overseas number (+44) · 3:20 am there now", or '' for a Sri Lankan number. It says nothing about who the buyer is:
 * many are Sri Lankans abroad. Shown only, never scored. The time is left out where one code covers several zones. */
function dhLeadOverseas_(phone, zone) {
  // The time zone from the form is better than a guess from the phone number.
  if (zone && !dhLeadSameTime_(Date.now(), zone)) return dhLeadPlace_(zone) + ' time · ' + dhLeadLocal_(Date.now(), zone).time + ' there now';
  const digits = dhLeadPhoneKey_(phone);
  if (!digits || digits.indexOf('94') === 0 || !/^\s*(\+|00)/.test(String(phone))) return '';
  const code = Object.keys(DH_LEAD_ZONES).sort((a, b) => b.length - a.length).find(k => digits.indexOf(k) === 0);
  if (!code) return 'Overseas number';
  if (zone) return 'Overseas number (+' + code + ') · in Sri Lanka time now';
  const guess = DH_LEAD_ZONES[code];
  return 'Overseas number (+' + code + ')' + (guess ? ' · ' + Utilities.formatDate(new Date(), guess, 'h:mm a') + ' there now' : '');
}

/* The buyer's own time. The same rules as the website's time-zones.js. */
var DH_LEAD_CLOCKS = {};
/** A moment on the clock of a time zone: { day: '2026-12-26', date: 'Sat 26 Dec', time: '9:00 am', minutes }, or null for an unknown zone. */
function dhLeadLocal_(ms, zone) {
  try {
    const clock = DH_LEAD_CLOCKS[zone] = DH_LEAD_CLOCKS[zone] || new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = {}; clock.formatToParts(ms).forEach(x => { p[x.type] = x.value; });
    const h = Number(p.hour) % 24, day = p.year + '-' + p.month + '-' + p.day;
    return { day, time: (h % 12 || 12) + ':' + p.minute + (h < 12 ? ' am' : ' pm'), minutes: h * 60 + Number(p.minute),
      date: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(day + 'T00:00:00Z').getUTCDay()] + ' ' + Number(p.day) + ' ' +
        ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(p.month) - 1] };
  } catch (e) { return null; }
}
/** The time zone a form sent, or '' when it is not a real place's. */
function dhLeadZone_(v) {
  const zone = String(v == null ? '' : v).trim();
  return zone.length <= 40 && /^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+){1,2})$/.test(zone) && !/^Etc\/GMT/.test(zone) && dhLeadLocal_(Date.now(), zone) ? zone : '';
}
function dhLeadPlace_(zone) { return ({ 'Asia/Colombo': 'Sri Lanka', 'Asia/Kolkata': 'India', 'Asia/Calcutta': 'India' })[zone] || String(zone).split('/').pop().replace(/_/g, ' '); }
function dhLeadSameTime_(ms, zone) {
  const a = zone ? dhLeadLocal_(ms, zone) : null, b = dhLeadLocal_(ms, 'Asia/Colombo');
  return !a || (a.day === b.day && a.time === b.time);
}
/** "9:00 am in London", with the day in front when it is another day there; '' when it is the same time as in Sri Lanka or not known. */
function dhLeadTheirs_(ms, zone) {
  if (!Number.isFinite(ms) || dhLeadSameTime_(ms, zone)) return '';
  const a = dhLeadLocal_(ms, zone);
  return (a.day === dhLeadLocal_(ms, 'Asia/Colombo').day ? '' : a.date + ', ') + a.time + ' in ' + dhLeadPlace_(zone);
}
/** The moment of a chosen Sri Lanka day and time ('2026-12-26', '2:30 pm'), or NaN. */
function dhLeadAt_(date, time) {
  const m = /^(\d{1,2}):(00|30) (am|pm)$/.exec(String(time || ''));
  return m ? Date.parse(date + 'T00:00:00+05:30') + ((Number(m[1]) % 12 + (m[3] === 'pm' ? 12 : 0)) * 60 + Number(m[2])) * 60000 : NaN;
}
/** The time a buyer asked for, for the agent: Sri Lanka time, then the buyer's own time when it differs. */
function dhLeadWhenBoth_(date, time, zone) {
  const theirs = time ? dhLeadTheirs_(dhLeadAt_(date, time), zone) : '';
  return dhLeadWhen_(date, time) + (theirs ? ' in Sri Lanka · ' + theirs : '');
}

/** Scores only what the buyer did; property details sent automatically by the page earn nothing. The points are our own
 *  judgement (panel decisions, 2026-12-19 and 2026-12-20): compare them with real outcomes once about 50 are recorded.
 *  `reason` (with points) is kept in the sheet; `labels` (plain words) are shown to the agent. */
function dhLeadScore_(lead, signals) {
  if (DH_LEAD_DISPOSABLE.test(lead.email))
    return { score: 0, priority: 'SPAM', reason: 'Disposable email address', labels: [], next: 'No follow-up; review only if it looks genuine.' };
  let score = 0;
  const reasons = [];
  const add = (points, reason) => { score += points; reasons.push(reason + ' (' + (points > 0 ? '+' : '') + points + ')'); };
  const video = lead.enquiryType === 'video_viewing', tour = lead.enquiryType === 'schedule_tour' || video;
  const link = dhLeadForeignLink_(lead.message), own = !signals.template && !link;
  const lowIntent = !signals.template && dhLeadLowIntent_(lead.message), returning = !!(signals.hasBooking || signals.earlierGood);
  const timeline = DH_LEAD_TIMELINES[lead.timeline];
  if (tour) add(30, video ? 'Chose Schedule Tour (video call)' : 'Chose Schedule Tour');
  if (tour && signals.daysAhead !== null && signals.daysAhead <= DH_LEAD_SOON_DAYS) add(15, 'Viewing date in ' + signals.daysAhead + ' day(s)');
  if (timeline && timeline[1]) add(timeline[1], timeline[0]);
  if (own) add(10, 'Wrote their own message');
  if (lead.phone) add(10, 'Gave a phone/WhatsApp number');
  if (returning) add(10, signals.hasBooking ? 'Already booked a virtual viewing' : 'Earlier enquiry led to a viewing or deal');
  // "Just looking" is honest and costs nothing (panel decision, 2026-12-20); the agent still sees it.
  if (lowIntent) reasons.push('Message signals low urgency, not scored');
  if (link) reasons.push('Web link in the message, not scored');
  score = Math.max(0, Math.min(100, score));
  // Someone who viewed or booked before is never left for later.
  // A message with an unknown web link is shown, with a warning, but never as HOT.
  const priority = score >= DH_LEAD_HOT && !link ? 'HOT' : score >= DH_LEAD_WARM || returning ? 'WARM' : 'COLD';
  const next = priority === 'HOT' ? (tour ? 'Call or WhatsApp now and confirm the viewing.' : 'Call or WhatsApp now.')
    : priority === 'WARM' ? (tour ? 'Reply today and agree a time to view.' : 'Reply today with the details they asked for.') : 'Send the property details within 2 days.';
  const labels = dhLeadWhy_({ type: lead.enquiryType, date: lead.preferredDate, timeline: lead.timeline, phone: lead.phone, own, returning, lowIntent, link });
  return { score, priority, reason: reasons.join('; ') || 'Default message only, no extra signals', labels, next };
}

/** Opens DwellHunt_Leads, adding any newer header columns to a tab created by an earlier version. */
function dhLeadSheet_() {
  const existing = SpreadsheetApp.openById(cfg('SPREADSHEET_ID')).getSheetByName(DH_LEAD_SHEET);
  if (existing) {
    const width = existing.getLastColumn();
    if (width >= 20 && width < DH_LEAD_COLUMNS.length &&
        JSON.stringify(existing.getRange(1, 1, 1, width).getDisplayValues()[0]) === JSON.stringify(DH_LEAD_COLUMNS.slice(0, width))) {
      // Writing past the sheet's last column is an error, which would lose the enquiry: make room first.
      const room = existing.getMaxColumns();
      if (room < DH_LEAD_COLUMNS.length) existing.insertColumnsAfter(room, DH_LEAD_COLUMNS.length - room);
      existing.getRange(1, width + 1, 1, DH_LEAD_COLUMNS.length - width).setValues([DH_LEAD_COLUMNS.slice(width)]);
    }
  }
  return sheet(DH_LEAD_SHEET, DH_LEAD_COLUMNS);
}

function dhLeadCol_(name) { return DH_LEAD_COLUMNS.indexOf(name); }

/** One comparable form for a phone number: "077 015 3678", "+94 77 015 3678" and "0094770153678" all become 94770153678. */
function dhLeadPhoneKey_(phone) {
  let digits = String(phone || '').replace(/[^0-9]/g, '');
  if (digits.indexOf('00') === 0) digits = digits.slice(2);
  if (digits.length === 10 && digits.charAt(0) === '0') digits = '94' + digits.slice(1);
  // A Sri Lankan mobile whose leading 0 Sheets dropped (rows saved before phones were stored as text).
  if (digits.length === 9 && digits.charAt(0) === '7') digits = '94' + digits;
  return digits.length >= 8 ? digits : '';
}

/** True when two enquiry messages say the same thing (any website templates count as the same). */
function dhLeadSameMessage_(a, b, title) {
  if (dhLeadIsTemplate_(a, title) && dhLeadIsTemplate_(b, title)) return true;
  const n = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  return n(a) === n(b);
}
/** Our own enquiries: an email or phone in Script Property TEST_CONTACTS (separated by commas). */
function dhLeadTestContact_(email, phone) {
  const list = String(cfg('TEST_CONTACTS', '')).split(/[,;\n]/).map(x => x.trim().toLowerCase()).filter(Boolean), key = dhLeadPhoneKey_(phone);
  return list.some(x => x.indexOf('@') >= 0 ? x === String(email || '').toLowerCase() : !!key && dhLeadPhoneKey_(x) === key);
}
/** Left out of every report: marked as a test, or older than Script Property REAL_LEADS_FROM (YYYY-MM-DD, Sri Lanka time). */
function dhLeadIsTest_(r) {
  const from = String(cfg('REAL_LEADS_FROM', '')).trim();
  return r[dhLeadCol_('Test')] === 'yes' || (/^\d{4}-\d{2}-\d{2}$/.test(from) && Date.parse(r[dhLeadCol_('Date')]) < Date.parse(from + 'T00:00:00+05:30'));
}
/** A viewing done or a deal within DH_LEAD_SUCCESS_DAYS of the enquiry. */
function dhLeadSuccess_(r) {
  // An outcome typed into the sheet by hand has no Success At.
  const won = Date.parse(r[dhLeadCol_('Success At')] || (DH_LEAD_SUCCESS.indexOf(r[dhLeadCol_('Outcome')]) >= 0 ? r[dhLeadCol_('Outcome At')] : ''));
  return won - Date.parse(r[dhLeadCol_('Date')]) <= DH_LEAD_SUCCESS_DAYS * 86400000;
}
/** Sheet rows as text, without the apostrophe added in front of phones and values such as "+94…". */
function dhLeadRows_(s) {
  return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, DH_LEAD_COLUMNS.length).getDisplayValues()
    .map(r => r.map(v => String(v).replace(/^'/, ''))) : [];
}

/** "14:30" from the form becomes "2:30 pm"; '' without a date or for anything else. */
function dhLeadTime_(p) {
  const m = /^([01]\d|2[0-3]):(00|30)$/.exec(String(p.preferred_time || ''));
  return m && p.preferred_date ? (Number(m[1]) % 12 || 12) + ':' + m[2] + (Number(m[1]) < 12 ? ' am' : ' pm') : '';
}
/** "Mon, 21 Dec 2026, 10:00 am" (the time only when the buyer chose one). */
function dhLeadWhen_(date, time) { return dhLeadNiceDate_(date) + (time ? ', ' + time : ''); }

function dhLead_(p) {
  const lead = {
    name: clean(p.customer_name || p.name, 120), email: clean(p.email, 254).toLowerCase(), phone: clean(p.phone, 32),
    enquiryType: clean(p.enquiry_type, 40) || 'general', property: clean(p.property, 200), propertyId: clean(p.property_id, 80),
    location: clean(p.location, 120), budget: clean(p.budget, 40), preferredDate: clean(p.preferred_date, 10), preferredTime: dhLeadTime_(p), zone: dhLeadZone_(p.time_zone),
    timeline: Object.prototype.hasOwnProperty.call(DH_LEAD_TIMELINES, String(p.timeline)) ? String(p.timeline) : '',
    message: clean(p.message, 1500), source: clean(p.source, 60) || 'DwellHunt Website',
    // The form's hidden box was filled in. Browsers do this too, so the enquiry is kept and the team is told to check it.
    hiddenBox: p.hidden_box === true,
  };
  // Which consent wording the form showed, so consent can be shown later. Pages that send none are marked as such.
  const wording = clean(p.consent_version, 40);
  const consentVersion = /^[a-z0-9._-]+$/.test(wording) ? wording : 'unversioned';
  const invalid = [];
  if (!lead.name) invalid.push('customer_name');
  if (!lead.email && !lead.phone) invalid.push('email', 'phone');
  if (lead.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email)) invalid.push('email');
  if (lead.preferredDate && !/^\d{4}-\d{2}-\d{2}$/.test(lead.preferredDate)) invalid.push('preferred_date');
  if (p.consent !== true) invalid.push('consent');
  if (invalid.length) fail('INVALID_REQUEST', 422, invalid);

  const s = dhLeadSheet_();
  const col = dhLeadCol_;
  const dayAgo = Date.now() - 86400000;
  const phoneKey = dhLeadPhoneKey_(lead.phone);
  // The same person: same email, or the same phone number however it was typed.
  const mine = dhLeadRows_(s).filter(r => (lead.email && r[col('Email')].toLowerCase() === lead.email) ||
    (phoneKey && dhLeadPhoneKey_(r[col('Phone')]) === phoneKey));
  const recent = mine.filter(r => Date.parse(r[col('Date')]) > dayAgo);
  const sameProperty = recent.filter(r => r[col('Property ID')] === lead.propertyId);
  // Only an exact repeat (same property and same message) within a day is dropped; a new message is a follow-up.
  // Asking for a viewing, another kind of viewing or another date is new too, even with the same message.
  const wantsViewing = lead.enquiryType === 'video_viewing' || lead.enquiryType === 'schedule_tour';
  if (sameProperty.some(r => dhLeadSameMessage_(r[col('Message')], lead.message, lead.property) &&
      (!wantsViewing || (r[col('Customer Type')] === lead.enquiryType && (!lead.preferredDate || (r[col('Preferred Date')] === lead.preferredDate && r[col('Preferred Time')] === lead.preferredTime))))))
    return { httpStatus: 200, status: 'received', duplicate: true };
  if (recent.length >= 5) fail('RATE_LIMITED', 429);
  const followUp = sameProperty.length > 0;

  let hasBooking = false;
  if (lead.email) {
    try { hasBooking = all().some(b => String(b.email || '').toLowerCase() === lead.email && DH_LEAD_BOOKED.indexOf(b.booking_status) >= 0); }
    catch (e) { log('', 'LEAD_HISTORY_UNAVAILABLE'); }
  }
  const signals = { template: dhLeadIsTemplate_(lead.message, lead.property), daysAhead: dhLeadDaysAhead_(lead.preferredDate),
    hasBooking, earlierEnquiry: mine.length > 0,
    // A returning customer scores only when an earlier enquiry was marked good in the sheet (Outcome or Lead Status).
    earlierGood: mine.some(r => DH_LEAD_POSITIVE.indexOf(r[col('Outcome')]) >= 0 || DH_LEAD_POSITIVE.indexOf(r[col('Lead Status')]) >= 0) };
  const scored = dhLeadScore_(lead, signals);
  const spam = scored.priority === 'SPAM';
  // Enquiries on a private owner's live listing always alert at once: only the alert has Forward to owner.
  const cold = scored.priority === 'COLD' && !dhLeadOwnerRef_(lead.propertyId) && !lead.hiddenBox;
  const at = now();
  const id = 'lead' + Utilities.getUuid().replace(/-/g, '').slice(0, 16);
  const key = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  const record = {
    'Date': at, 'Lead ID': id, 'Customer Name': lead.name, 'Phone': lead.phone, 'Email': lead.email,
    'Customer Type': lead.enquiryType, 'Property': lead.property, 'Property ID': lead.propertyId,
    'Preferred Location': lead.location, 'Budget': lead.budget, 'Preferred Date': lead.preferredDate,
    'Message': lead.message, 'Source': lead.source, 'Consent At': at, 'Lead Status': spam ? 'spam' : followUp ? 'follow-up' : 'new',
    'Ai lead score': scored.score, 'Ai lead priority': scored.priority, 'Ai lead reason': scored.reason + (lead.hiddenBox ? '; Hidden box filled, check' : ''),
    'Ai next action': scored.next, 'Ai analyzed at': at,
    'Telegram Sent': spam ? 'not sent (spam)' : cold && !followUp ? DH_LEAD_DIGEST_PENDING : '',
    'Confirmation Email Sent': spam ? 'not sent (spam)' : followUp ? 'not sent (follow-up)' : '', 'Score Version': DH_LEAD_SCORE_VERSION,
    'Alert Key': spam ? '' : key, 'Status Updated At': '', 'Outcome': '', 'Outcome At': '',
    'Consent Version': consentVersion, 'Marketing Consent At': !spam && p.marketing_consent === true ? at : '', 'Redacted At': '', 'Timeline': lead.timeline,
    'Test': p.test === true || dhLeadTestContact_(lead.email, lead.phone) ? 'yes' : '',
    'Experiment': typeof dhExperimentTag_ === 'function' ? dhExperimentTag_(p.experiment) : '', 'Success At': '', 'Preferred Time': lead.preferredTime ? "'" + lead.preferredTime : '', 'Time Zone': lead.zone,
  };
  // A leading apostrophe keeps phone numbers as text, so Sheets cannot drop the leading 0.
  if (record['Phone']) record['Phone'] = "'" + record['Phone'];
  s.appendRow(DH_LEAD_COLUMNS.map(k => safeCell(record[k])));
  if (spam) return { httpStatus: 200, status: 'received', duplicate: false };
  if (typeof dhAgentForwardLead_ === 'function') dhAgentForwardLead_(lead, scored, id, key); // Agents.gs: email (and Telegram) agent-listing leads to the agent
  const row = s.getLastRow();
  const mark = (column, value) => { try { s.getRange(row, col(column) + 1).setValue(value); } catch (e) { log(id, 'LEAD_MARK_FAILED'); } };

  // A follow-up message is always shown at once, without a second confirmation email.
  // Other COLD leads wait for the evening digest instead of an instant ping.
  if (followUp) {
    mark('Telegram Sent', dhLeadTelegram_(lead, scored, signals, id, key, true));
    return { httpStatus: 200, status: 'received', duplicate: false, follow_up: true };
  }
  if (!cold) mark('Telegram Sent', dhLeadTelegram_(lead, scored, signals, id, key));
  mark('Confirmation Email Sent', dhLeadEmail_(lead, id));
  return { httpStatus: 200, status: 'received', duplicate: false };
}

/** The chat that receives lead alerts in this context. */
function dhLeadChat_() {
  return DH_VIEWING_CONTEXT_ === 'production' ? cfg('LIVE_TELEGRAM_ID')
    : dhIsDevelopment_() ? cfg('DEV_TEST_TELEGRAM_ID') : cfg('OPS_CHAT_ID');
}
function dhLeadHtml_(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
function dhLeadWhatsApp_(phone) {
  const digits = String(phone || '').replace(/[^0-9]/g, '');
  return digits.length >= 8 && digits.length <= 15 ? ' · <a href="https://wa.me/' + digits + '">WhatsApp ↗</a>' : '';
}
function dhLeadNiceDate_(date) {
  try { return Utilities.formatDate(new Date(date + 'T12:00:00+05:30'), 'Asia/Colombo', 'EEE, d MMM yyyy'); } catch (e) { return date; }
}

/** Tidy HTML alert for HOT and WARM leads: priority first, then property, customer, message and next step. */
function dhLeadAlertText_(lead, scored, signals) {
  const style = DH_LEAD_STYLE[scored.priority];
  const h = dhLeadHtml_;
  const message = signals.template ? '💬 <i>Sent the standard message only</i>'
    : '💬 "' + h(lead.message.length > 300 ? lead.message.slice(0, 297) + '…' : lead.message) + '"';
  const video = lead.enquiryType === 'video_viewing', tour = lead.enquiryType === 'schedule_tour' || video;
  const sections = [
    [style[0] + ' <b>' + style[1] + '</b> · ' + style[2]],
    ['🏠 <b>' + h(lead.property || 'General enquiry') + '</b>',
      tour ? (video ? '🎥 Wants a video viewing (' + (dhLeadOwnerRef_(lead.propertyId) ? 'owner' : 'agent') + ' hosts the call)' : '📅 Wants a viewing') + (lead.preferredDate ? ': ' + h(dhLeadWhenBoth_(lead.preferredDate, lead.preferredTime, lead.zone)) : ' (no date chosen)') : '',
      signals.hasBooking ? '🔁 Returning customer · has a virtual viewing booked'
        : signals.earlierGood ? '🔁 Returning customer · an earlier enquiry led to a viewing or deal'
        : signals.earlierEnquiry ? '🔁 Returning customer · enquired before' : ''],
    ['👤 ' + h(lead.name), lead.phone ? '📱 ' + h(lead.phone) + dhLeadWhatsApp_(lead.phone) : '',
      dhLeadOverseas_(lead.phone, lead.zone) ? '🌍 ' + h(dhLeadOverseas_(lead.phone, lead.zone)) : '', lead.email ? '✉️ ' + h(lead.email) : ''],
    [message],
    [scored.labels.length ? '✅ ' + h(scored.labels.join(' · ')) : '', '👉 ' + h(scored.next)],
    ['🕒 ' + Utilities.formatDate(new Date(), 'Asia/Colombo', 'd MMM, h:mm a')],
  ];
  return sections.map(lines => lines.filter(Boolean).join('\n')).filter(Boolean).join('\n\n').slice(0, 4000);
}

/** The owner listing (OL-…, listed by a private owner, live) a lead is about, or '' for any other lead. */
function dhLeadOwnerRef_(propertyId) {
  if (!/^OL-\d{4}-\d{4}$/.test(String(propertyId || ''))) return '';
  try {
    const oc = dhOwnerCol_, r = dhOwnerRows_(dhOwnerSheet_()).find(x => x[oc('Reference')] === propertyId);
    return r && !r[oc('Agent ID')] && r[oc('Listed By')] !== 'agent' && r[oc('Status')] === 'published' ? propertyId : '';
  } catch (e) { return ''; }
}

/** Buttons for a lead: the status reached so far (if any), then the next sensible steps, two per row.
 * ownerRef adds "Forward to owner" for enquiries on a private owner's listing (forwarded = already sent). */
function dhLeadButtons_(id, key, status, ownerRef, forwarded) {
  const b = op => ({ text: DH_LEAD_OPS[op][0], callback_data: 'L|' + id + '|' + key + '|' + op });
  const ops = DH_LEAD_NEXT_OPS[status || 'new'] || DH_LEAD_NEXT_OPS['new'];
  const rows = [];
  if (status && status !== 'new' && status !== 'follow-up')
    rows.push([{ text: dhLeadStatusLabel_(status), callback_data: 'L|' + id + '|' + key + '|s' }]);
  for (let i = 0; i < ops.length; i += 2) rows.push(ops.slice(i, i + 2).map(b));
  if (ownerRef) rows.push([forwarded ? { text: '📩 Sent to the owner', callback_data: 'L|' + id + '|' + key + '|s' }
    : { text: '📩 Forward to owner', callback_data: 'L|' + id + '|' + key + '|f' }]);
  return { inline_keyboard: rows };
}
function dhLeadStatusLabel_(status) {
  return { contacted: '✅ Marked as contacted', 'not interested': '❌ Marked as not interested',
    'viewing done': '🏠 Marked: viewing done', 'viewing booked': '📅 Viewing confirmed', 'did not come': '🚫 Marked: did not come', 'offer made': '💰 Marked: offer made', deal: '🤝 Marked: deal done' }[status] || 'Status: ' + status;
}

/** Short note for a new message from someone who already enquired about the same property today. */
function dhLeadFollowUpText_(lead, scored) {
  const h = dhLeadHtml_;
  const style = DH_LEAD_STYLE[scored.priority] || DH_LEAD_STYLE.COLD;
  const viewing = lead.enquiryType === 'video_viewing' ? '🎥 Wants a video viewing' : lead.enquiryType === 'schedule_tour' ? '📅 Wants a viewing' : '';
  return ['💬 <b>Follow-up from ' + h(lead.name) + '</b> · ' + style[0] + ' ' + (scored.priority === 'COLD' ? 'Later' : scored.priority),
    '🏠 ' + h(lead.property || 'General enquiry') + (viewing ? '\n' + viewing + (lead.preferredDate ? ': ' + h(dhLeadWhenBoth_(lead.preferredDate, lead.preferredTime, lead.zone)) : '') : ''),
    lead.phone ? '📱 ' + h(lead.phone) + dhLeadWhatsApp_(lead.phone) : '✉️ ' + h(lead.email),
    '', '💬 "' + h(lead.message.length > 300 ? lead.message.slice(0, 297) + '…' : lead.message) + '"',
    '', '🕒 ' + Utilities.formatDate(new Date(), 'Asia/Colombo', 'd MMM, h:mm a')].join('\n').slice(0, 4000);
}

function dhLeadTelegram_(lead, scored, signals, id, key, followUp) {
  if (dhTelegramDisabled_()) { log(id, 'DEV_LEAD_TELEGRAM_SKIPPED'); return 'skipped'; }
  try {
    const ownerRef = dhLeadOwnerRef_(lead.propertyId);
    const text = (followUp ? dhLeadFollowUpText_(lead, scored) : dhLeadAlertText_(lead, scored, signals)) +
      (lead.hiddenBox ? '\n\n⚠️ The form’s hidden anti-spam box was filled in. Some browsers do this by themselves, so check if this is a real person.' : '') +
      (ownerRef ? '\n\n🏠 Owner listing ' + dhLeadHtml_(ownerRef) + '. Check the enquiry, then tap Forward to owner: they get the first name and message, not the phone or email.' : '');
    tg('sendMessage', { chat_id: dhLeadChat_(), text: text.slice(0, 4000), parse_mode: 'HTML',
      disable_web_page_preview: true, reply_markup: dhLeadButtons_(id, key, '', ownerRef) });
    return now();
  } catch (e) { log(id, 'LEAD_TELEGRAM_FAILED'); return 'failed'; }
}

/** Handles the status buttons on a lead alert (callback data L|leadId|key|op; op c, n, v, d or s). */
function dhLeadAction_(q) {
  const parts = String(q.data || '').split('|'), id = parts[1], key = parts[2], op = parts[3];
  const chat = String(dhLeadChat_());
  const fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  // Private chats must be pressed by that same person; group chats by any member of that group.
  if (fromChat !== chat || (Number(chat) > 0 && String(q.from && q.from.id) !== chat)) fail('UNAUTHORIZED_AGENT', 403);
  const s = dhLeadSheet_(), col = dhLeadCol_;
  const rows = dhLeadRows_(s);
  const index = rows.findIndex(r => r[col('Lead ID')] === id);
  if (index < 0 || !rows[index][col('Alert Key')] || !equal(key, rows[index][col('Alert Key')])) fail('UNAUTHORIZED_AGENT', 403);
  const current = rows[index][col('Lead Status')];
  if (op === 's') { ack(q, 'Already saved: ' + current); return { ignored: true }; }
  const ownerRef = dhLeadOwnerRef_(rows[index][col('Property ID')]);
  if (op === 'f') return dhLeadForwardToOwner_(q, rows[index], id, key, current, ownerRef);
  if (!DH_LEAD_OPS[op]) fail('INVALID_AGENT_ACTION', 400);
  const status = dhLeadRecordStatus_(s, index, rows[index], op);
  if (!status) { ack(q, 'Already saved.'); return { ignored: true }; }
  try {
    tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id,
      reply_markup: dhLeadButtons_(id, key, status, ownerRef, /📩 Sent to the owner/.test(JSON.stringify(q.message.reply_markup || ''))) });
  } catch (e) { log(id, 'LEAD_BUTTON_UPDATE_FAILED'); }
  ack(q, 'Saved: ' + status);
  return { status: 'lead_' + status.replace(/ /g, '_') };
}

/** Saves a lead status button press (DH_LEAD_OPS op) on sheet row index; returns the new status, or '' if unchanged. */
function dhLeadRecordStatus_(s, index, r, op) {
  const col = dhLeadCol_, status = DH_LEAD_OPS[op][1], outcome = DH_LEAD_OPS[op][2];
  if (r[col('Lead Status')] === status) return '';
  const row = index + 2, at = now();
  s.getRange(row, col('Lead Status') + 1).setValue(status);
  // Keeps the first press, so the weekly report can measure how fast the agent replied.
  if (!r[col('Status Updated At')]) s.getRange(row, col('Status Updated At') + 1).setValue(at);
  if (outcome) {
    s.getRange(row, col('Outcome') + 1).setValue(outcome);
    s.getRange(row, col('Outcome At') + 1).setValue(at);
    if (DH_LEAD_SUCCESS.indexOf(outcome) >= 0 && !r[col('Success At')]) s.getRange(row, col('Success At') + 1).setValue(at);
  }
  return status;
}

/** Sends a screened enquiry to the owner's connected Telegram: first name, message and preferred date only.
 * The owner answers Still available / Not available (M| buttons in OwnerTelegram.gs); DwellHunt then connects them. */
function dhLeadForwardToOwner_(q, r, id, key, current, ownerRef) {
  const col = dhLeadCol_, h = dhLeadHtml_;
  if (!ownerRef) { ack(q, 'This enquiry is not about a live owner listing.'); return { ignored: true }; }
  const contact = dhListingContact_(ownerRef), chat = contact ? contact.chat : '';
  if (!chat) { ack(q, 'The owner has not connected Telegram yet. Send /link ' + ownerRef + ' to make a link for them.'); return { ignored: true }; }
  const listing = dhOwnerListingRow_(ownerRef);
  const purpose = listing && listing.pub ? listing.pub.purpose : '';
  const first = String(r[col('Customer Name')] || '').trim().split(/\s+/)[0] || (purpose === 'buy' ? 'A buyer' : purpose === 'rent' ? 'A tenant' : 'Someone');
  const date = r[col('Preferred Date')], video = r[col('Customer Type')] === 'video_viewing';
  const message = String(r[col('Message')] || '').slice(0, 1200);
  const b = (label, op) => ({ text: label, callback_data: 'M|' + ownerRef + '|' + op });
  const sent = dhTgSendVerified_(chat, ['📩 <b>New enquiry</b> · ' + h(listing ? listing.title : ownerRef), '',
    '👤 ' + h(first) + (video ? ' · 🎥 asks for a video viewing' + (date ? ' on ' + h(dhLeadNiceDate_(date)) : '')
      : date ? ' · 📅 would like to view on ' + h(dhLeadNiceDate_(date)) : ''), '',
    message ? '💬 "' + h(message) + '"' : '💬 (no message)', '',
    video ? 'DwellHunt has checked this enquiry. Is the property still available? If you say yes, we will agree a time with them and send you both a Google Meet link, so your phone number stays private. You then show them around on your phone.'
      : 'DwellHunt has checked this enquiry. Is the property still available? We will connect you if you say yes.'].join('\n'),
    { inline_keyboard: [[b('✅ Still available', 'a'), b('❌ Not available', 'u')]] }, contact.bot);
  if (!sent) { ack(q, 'Could not reach the owner on Telegram. Try WhatsApp.'); return { ignored: true }; }
  try { tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: dhLeadButtons_(id, key, current, ownerRef, true) }); }
  catch (e) { log(id, 'LEAD_BUTTON_UPDATE_FAILED'); }
  ack(q, 'Sent to the owner.');
  return { status: 'lead_forwarded_to_owner' };
}

/** Once a day after 18:00 Sri Lanka time, sends one summary of COLD leads waiting for the digest. */
function dhLeadDigest_() {
  const props = PropertiesService.getScriptProperties();
  const flag = (DH_VIEWING_CONTEXT_ === 'production' ? 'LIVE_' : '') + 'LEAD_DIGEST_DATE';
  const today = Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyyy-MM-dd');
  if (Number(Utilities.formatDate(new Date(), 'Asia/Colombo', 'H')) < DH_LEAD_DIGEST_HOUR || props.getProperty(flag) === today)
    return { processed: 0, errors: 0, skipped: true };
  const s = dhLeadSheet_(), col = dhLeadCol_;
  const pending = dhLeadRows_(s).map((r, i) => ({ r, row: i + 2 })).filter(x => x.r[col('Telegram Sent')] === DH_LEAD_DIGEST_PENDING);
  if (!pending.length) { props.setProperty(flag, today); return { processed: 0, errors: 0 }; }
  const at = now();
  if (dhTelegramDisabled_()) {
    pending.forEach(x => s.getRange(x.row, col('Telegram Sent') + 1).setValue('skipped'));
    props.setProperty(flag, today); log('', 'DEV_LEAD_DIGEST_SKIPPED'); return { processed: pending.length, errors: 0 };
  }
  const h = dhLeadHtml_, shown = pending.slice(0, 25);
  const entries = shown.map(x => {
    const r = x.r;
    const contact = r[col('Phone')] ? '📱 ' + h(r[col('Phone')]) + dhLeadWhatsApp_(r[col('Phone')]) : '✉️ ' + h(r[col('Email')]);
    return '• <b>' + h(r[col('Customer Name')]) + '</b> — ' + h(r[col('Property')] || 'General enquiry') + '\n   ' + contact;
  });
  const more = pending.length > shown.length ? '\n\n…and ' + (pending.length - shown.length) + ' more in the DwellHunt_Leads sheet.' : '';
  const text = '🔵 <b>Leads for later</b> · ' + pending.length + ' new\n\n' + entries.join('\n\n') + more
    + '\n\n👉 Reply within 2 days. Update Lead Status in the DwellHunt_Leads sheet.';
  try {
    tg('sendMessage', { chat_id: dhLeadChat_(), text: text.slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true });
  } catch (e) { log('', 'LEAD_DIGEST_FAILED'); return { processed: 0, errors: 1 }; }
  pending.forEach(x => s.getRange(x.row, col('Telegram Sent') + 1).setValue('in digest ' + at));
  props.setProperty(flag, today);
  return { processed: pending.length, errors: 0 };
}

function dhLeadEmail_(lead, id) {
  if (!lead.email) return 'no email';
  // Development may email only the verified test inbox.
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && lead.email !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) {
    log(id, 'DEV_LEAD_EMAIL_SKIPPED'); return 'skipped';
  }
  try {
    const about = lead.property ? ' about ' + lead.property : '';
    const text = 'Hi ' + lead.name + ',\n\nThank you for your enquiry' + about + '. The DwellHunt team has received it and will contact you shortly by email or WhatsApp.\n\n'
      + 'If you did not send this enquiry, you can ignore this email.\n\nDwellHunt';
    const html = '<p>Hi ' + esc(lead.name) + ',</p><p>Thank you for your enquiry' + esc(about) + '. The DwellHunt team has received it and will contact you shortly by email or WhatsApp.</p>'
      + '<p style="color:#666;font-size:12px">If you did not send this enquiry, you can ignore this email.</p><p>DwellHunt</p>';
    MailApp.sendEmail({ to: lead.email, subject: 'We received your DwellHunt enquiry', body: text, htmlBody: html, name: 'DwellHunt' });
    return now();
  } catch (e) { log(id, 'LEAD_EMAIL_FAILED'); return 'failed'; }
}

/** Fills Outcome from what happened later: a virtual-viewing booking by the same email or phone becomes
 *  "viewing booked" (or "viewing done" once completed), and so does a video viewing of the same owner listing once the owner
 *  accepts it; an untouched lead becomes "no response" after 14 days, an answered one "no result" after 28.
 *  Outcomes pressed by the agent (viewing done, deal, not interested) are never overwritten. */
function dhLeadOutcomes_() {
  const s = dhLeadSheet_(), col = dhLeadCol_, rows = dhLeadRows_(s);
  if (!rows.length) return 0;
  let bookings = [];
  try { bookings = all(); } catch (e) { log('', 'LEAD_HISTORY_UNAVAILABLE'); }
  // Viewings of owners' listings have their own sheet (ViewingRequests.gs).
  let viewings = [];
  if (typeof dhVrSheet_ === 'function') { try { viewings = dhVrRows_(dhVrSheet_()); } catch (e) { log('', 'LEAD_VIEWINGS_UNAVAILABLE'); } }
  const v = (r, name) => r[dhVrCol_(name)];
  const nowMs = Date.now(), at = now();
  let changed = 0;
  rows.forEach((r, i) => {
    const status = r[col('Lead Status')], outcome = r[col('Outcome')];
    if (status === 'spam' || ['deal', 'not interested', 'viewing done', 'did not come', 'offer made'].indexOf(outcome) >= 0) return;
    const since = Date.parse(r[col('Date')]);
    const email = r[col('Email')].toLowerCase(), phone = dhLeadPhoneKey_(r[col('Phone')]);
    const match = bookings.filter(b => !b._redacted && Date.parse(b.created_at) >= since - 3600000 &&
      ['rejected', 'expired', 'reschedule_requested'].indexOf(b.booking_status) < 0 &&
      ((email && String(b.email || '').toLowerCase() === email) || (phone && dhLeadPhoneKey_(b.whatsapp) === phone)));
    const seen = viewings.filter(x => v(x, 'Reference') === r[col('Property ID')] && Date.parse(v(x, 'Created At')) >= since - 3600000 &&
      ((email && v(x, 'Email').toLowerCase() === email) || (phone && dhLeadPhoneKey_(v(x, 'WhatsApp')) === phone)));
    let next = '';
    if (match.some(b => b.booking_status === 'completed') || seen.some(x => v(x, 'Status') === 'completed')) next = 'viewing done';
    else if (match.length || seen.some(x => v(x, 'Status') === 'approved')) next = 'viewing booked';
    else if (!outcome && ['new', 'follow-up'].indexOf(status) >= 0 && nowMs - since > DH_LEAD_NO_RESPONSE_DAYS * 86400000) next = 'no response';
    else if (!outcome && ['contacted', 'no answer'].indexOf(status) >= 0 && nowMs - since > DH_LEAD_SUCCESS_DAYS * 86400000) next = 'no result';
    if (next && next !== outcome) {
      s.getRange(i + 2, col('Outcome') + 1).setValue(next);
      s.getRange(i + 2, col('Outcome At') + 1).setValue(at);
      if (next === 'viewing done' && !r[col('Success At')]) s.getRange(i + 2, col('Success At') + 1).setValue(at);
      changed++;
    }
  });
  return changed;
}

/** Weekly learning report: lead counts, outcomes, and the share of each kind of lead that became a viewing or deal. */
function dhLeadReportText_(all) {
  const rows = all.filter(r => !dhLeadIsTest_(r)), tests = all.length - rows.length; // our own test enquiries are never counted
  const col = dhLeadCol_;
  const weekAgo = Date.now() - 7 * 86400000;
  const inWeek = r => Date.parse(r[col('Date')]) > weekAgo;
  const leads = rows.filter(r => r[col('Lead Status')] !== 'spam');
  const week = leads.filter(inWeek), weekSpam = rows.filter(r => r[col('Lead Status')] === 'spam' && inWeek(r)).length;
  const priority = p => week.filter(r => r[col('Ai lead priority')] === p).length;
  const outcome = o => leads.filter(r => r[col('Outcome')] === o).length;
  const decided = leads.filter(r => r[col('Outcome')]);
  const positive = r => DH_LEAD_POSITIVE.indexOf(r[col('Outcome')]) >= 0;
  const reason = r => r[col('Ai lead reason')];
  const local = (r, fmt) => Utilities.formatDate(new Date(r[col('Date')]), 'Asia/Colombo', fmt);
  const hour = r => Number(local(r, 'H')), weekday = r => Number(local(r, 'u'));
  const price = r => Number(String(r[col('Budget')]).replace(/[^0-9.]/g, ''));
  const replied = r => r[col('Status Updated At')] ? (Date.parse(r[col('Status Updated At')]) - Date.parse(r[col('Date')])) / 3600000 : null;
  const phoneKey = r => dhLeadPhoneKey_(r[col('Phone')]);
  const groups = [
    ['What the buyer did', [
      ['Schedule Tour', r => /Schedule Tour/.test(reason(r))], ['Ask Question', r => !/Schedule Tour/.test(reason(r))],
      ['Wrote own message', r => /own message/.test(reason(r))], ['Standard message only', r => !/own message/.test(reason(r))],
      ['Viewing date within 14 days', r => /Viewing date in/.test(reason(r))],
      [DH_LEAD_TIMELINES.now[0], r => r[col('Timeline')] === 'now'], [DH_LEAD_TIMELINES['1-3'][0], r => r[col('Timeline')] === '1-3'], [DH_LEAD_TIMELINES.later[0], r => r[col('Timeline')] === 'later'],
      ['Says no rush', r => /low urgency/.test(reason(r))],
      ['Gave phone', r => /phone\/WhatsApp/.test(reason(r))],
      ['Returning customer', r => /Enquired before|Earlier enquiry led|Already booked/.test(reason(r))]]],
    // Only leads scored with today's rules: a HOT from an older version meant something else.
    ['Priority given', ['HOT', 'WARM', 'COLD'].map(p => [p === 'COLD' ? 'Later' : p, r => r[col('Ai lead priority')] === p && r[col('Score Version')] === DH_LEAD_SCORE_VERSION])],
    ['Situation', [
      ['Weekday', r => weekday(r) <= 5], ['Weekend', r => weekday(r) >= 6],
      ['Morning 6–12', r => hour(r) >= 6 && hour(r) < 12], ['Afternoon 12–18', r => hour(r) >= 12 && hour(r) < 18],
      ['Evening and night', r => hour(r) >= 18 || hour(r) < 6],
      ['Sri Lankan number', r => phoneKey(r).indexOf('94') === 0], ['Overseas number', r => !!phoneKey(r) && phoneKey(r).indexOf('94') !== 0],
      ['Price under 50M', r => price(r) > 0 && price(r) < 5e7], ['Price 50–150M', r => price(r) >= 5e7 && price(r) <= 1.5e8],
      ['Price over 150M', r => price(r) > 1.5e8],
      ['Agent replied within 1 hour', r => replied(r) !== null && replied(r) <= 1], ['Agent replied later', r => replied(r) !== null && replied(r) > 1]]],
  ];
  const line = item => {
    const group = decided.filter(item[1]);
    if (!group.length) return '';
    const won = group.filter(positive).length;
    return '• ' + item[0] + ': ' + Math.round(won * 100 / group.length) + '% (' + won + ' of ' + group.length + ')';
  };
  const sections = groups.map(g => { const lines = g[1].map(line).filter(Boolean); return lines.length ? '<b>' + g[0] + '</b>\n' + lines.join('\n') : ''; }).filter(Boolean);
  const parts = ['📊 <b>Weekly lead report</b>',
    'This week: ' + week.length + ' leads (🔥 ' + priority('HOT') + ' · 🟡 ' + priority('WARM') + ' · 🔵 ' + priority('COLD') + ')' + (weekSpam ? ' · 🚫 ' + weekSpam + ' spam' : ''),
    'All time: 🏠 ' + (outcome('viewing booked') + outcome('viewing done')) + ' viewings' + (outcome('offer made') ? ' · 💰 ' + outcome('offer made') + ' offers' : '') + ' · 🤝 ' + outcome('deal') + ' deals · ❌ ' + outcome('not interested')
      + ' not interested · 💤 ' + outcome('no response') + ' no response' + (outcome('did not come') ? ' · 🚫 ' + outcome('did not come') + ' did not come' : '') + (outcome('no result') ? ' · ➖ ' + outcome('no result') + ' no result' : '') + ' · ⏳ ' + (leads.length - decided.length) + ' open'];
  if (sections.length) parts.push('<b>Became a viewing or deal</b>\n\n' + sections.join('\n\n'));
  else parts.push('No outcomes yet. Use the buttons on lead alerts so this report can learn what works.');
  if (decided.length < 30) parts.push('⚠️ Early signs only: ' + decided.length + ' lead(s) with an outcome so far. Patterns become reliable after about 100.');
  if (tests) parts.push('🧪 ' + tests + ' test enquir' + (tests === 1 ? 'y' : 'ies') + ' left out.');
  return parts.join('\n\n').slice(0, 4000);
}

function dhLeadWeeklyReport_() {
  if (dhTelegramDisabled_()) { log('', 'DEV_LEAD_REPORT_SKIPPED'); return; }
  tg('sendMessage', { chat_id: dhLeadChat_(), text: dhLeadReportText_(dhLeadRows_(dhLeadSheet_())), parse_mode: 'HTML', disable_web_page_preview: true });
  if (typeof dhNudgeReport_ === 'function') try {
    const text = dhNudgeReport_();
    if (text) tg('sendMessage', { chat_id: dhLeadChat_(), text, parse_mode: 'HTML', disable_web_page_preview: true });
  } catch (e) { log('', 'NUDGE_REPORT_FAILED'); }
  if (typeof dhExperimentReports_ !== 'function') return;
  // The learning report is already sent; a problem here must not send it again.
  try { dhExperimentReports_().forEach(text => tg('sendMessage', { chat_id: dhLeadChat_(), text, parse_mode: 'HTML', disable_web_page_preview: true })); }
  catch (e) { log('', 'EXPERIMENT_REPORT_FAILED'); }
}

/** The retention period in days from a Script Property, or 0 when retention is off. */
function dhRetentionDays_(key) {
  const days = Number(cfg(key, ''));
  return Number.isInteger(days) && days >= DH_RETENTION_MIN_DAYS ? days : 0;
}

/** Removes personal details from enquiries with no activity for LEAD_RETENTION_DAYS. The row, dates, property,
 *  status, outcome and consent record stay for reporting and proof. Deals are kept: they may fall under
 *  the longer record-keeping rules for property transactions. */
function dhLeadRetention_(prefix) {
  const days = dhRetentionDays_(prefix + 'LEAD_RETENTION_DAYS');
  if (!days) return 0;
  const s = dhLeadSheet_(), col = dhLeadCol_, rows = dhLeadRows_(s), cutoff = Date.now() - days * 86400000, at = now();
  let n = 0;
  const erased = [];
  rows.forEach((r, i) => {
    if (r[col('Redacted At')] || r[col('Lead Status')] === 'deal' || r[col('Outcome')] === 'deal') return;
    const last = Math.max(...['Date', 'Status Updated At', 'Outcome At'].map(c => Date.parse(r[col(c)]) || 0));
    if (!last || last > cutoff) return;
    DH_LEAD_PERSONAL.forEach(c => s.getRange(i + 2, col(c) + 1).setValue(''));
    s.getRange(i + 2, col('Redacted At') + 1).setValue(at);
    erased.push(r[col('Lead ID')]);
    n++;
  });
  if (typeof dhAgentNotesErase_ === 'function') dhAgentNotesErase_(erased);
  if (n) log('', 'LEAD_RETENTION_REDACTED');
  return n;
}

/** Removes number, name and text from WhatsApp messages older than WHATSAPP_RETENTION_DAYS. */
function dhWaRetention_(prefix) {
  const days = dhRetentionDays_(prefix + 'WHATSAPP_RETENTION_DAYS');
  if (!days || typeof DH_WA_SHEET === 'undefined') return 0;
  const s = SpreadsheetApp.openById(cfg('SPREADSHEET_ID')).getSheetByName(DH_WA_SHEET);
  if (!s || s.getLastRow() < 2) return 0;
  const col = dhWaCol_, cutoff = Date.now() - days * 86400000;
  let n = 0;
  s.getRange(2, 1, s.getLastRow() - 1, DH_WA_COLUMNS.length).getDisplayValues().forEach((r, i) => {
    const at = Date.parse(r[col('Time')]);
    if (!at || at > cutoff || r[col('Status')] === 'redacted') return;
    ['Number', 'Name', 'Text'].forEach(c => s.getRange(i + 2, col(c) + 1).setValue(''));
    s.getRange(i + 2, col('Status') + 1).setValue('redacted');
    n++;
  });
  if (n) log('', 'WHATSAPP_RETENTION_REDACTED');
  return n;
}

/** Runs every fifth minute via action "lead_digest": outcome check once a day, the evening COLD digest,
 *  and the learning report on Mondays from 09:00 Sri Lanka time. Each part runs once per period. */
function dhLeadMaintenance_() {
  const props = PropertiesService.getScriptProperties();
  const pre = DH_VIEWING_CONTEXT_ === 'production' ? 'LIVE_' : '';
  const today = Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyyy-MM-dd');
  let processed = 0, errors = 0;
  if (props.getProperty(pre + 'LEAD_OUTCOME_DATE') !== today) {
    try { processed += dhLeadOutcomes_(); props.setProperty(pre + 'LEAD_OUTCOME_DATE', today); }
    catch (e) { errors++; log('', 'LEAD_OUTCOMES_FAILED'); }
  }
  if (props.getProperty(pre + 'RETENTION_DATE') !== today) {
    try { processed += dhLeadRetention_(pre) + dhWaRetention_(pre); props.setProperty(pre + 'RETENTION_DATE', today); }
    catch (e) { errors++; log('', 'RETENTION_FAILED'); }
  }
  try { processed += dhOwnerMaintenance_(); } catch (e) { errors++; log('', 'OWNER_MAINTENANCE_FAILED'); }
  if (typeof dhAgentMorning_ === 'function') {
    try { processed += dhAgentMorning_(pre); } catch (e) { errors++; log('', 'AGENT_MORNING_FAILED'); }
  }
  // Reminders about buyers still waiting (AgentNudges.gs); off until AGENT_NUDGES is set.
  if (typeof dhAgentNudges_ === 'function') {
    try { processed += dhAgentNudges_(pre); } catch (e) { errors++; log('', 'AGENT_NUDGES_FAILED'); }
  }
  // Day-before questions to buyers and "how did it go?" to agents (AgentViewings.gs).
  if (typeof dhAvTick_ === 'function') {
    try { processed += dhAvTick_(); } catch (e) { errors++; log('', 'AGENT_VIEWINGS_FAILED'); }
  }
  const digest = dhLeadDigest_();
  processed += digest.processed; errors += digest.errors;
  const week = Utilities.formatDate(new Date(), 'Asia/Colombo', "YYYY-'W'ww");
  if (Utilities.formatDate(new Date(), 'Asia/Colombo', 'u') === '1' &&
      Number(Utilities.formatDate(new Date(), 'Asia/Colombo', 'H')) >= DH_LEAD_REPORT_HOUR && props.getProperty(pre + 'LEAD_REPORT_WEEK') !== week) {
    try { dhLeadWeeklyReport_(); props.setProperty(pre + 'LEAD_REPORT_WEEK', week); processed++; }
    catch (e) { errors++; log('', 'LEAD_REPORT_FAILED'); }
  }
  return { processed, errors };
}

/** The headings in row 1 that differ, e.g. "cell A1 should say Date". Read only; what is there now is never shown. A missing tail of newer
 *  columns is fine: dhLeadSheet_ adds it. */
function dhLeadWrongHeadings_(name, cols) {
  name = name || DH_LEAD_SHEET; cols = cols || DH_LEAD_COLUMNS;
  const s = SpreadsheetApp.openById(cfg('SPREADSHEET_ID')).getSheetByName(name);
  if (!s) return [];
  const width = s.getLastColumn(), n = Math.min(width, cols.length);
  if (!n) return ['row 1 is empty'];
  const row = s.getRange(1, 1, 1, n).getDisplayValues()[0];
  const letter = i => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + i % 26);
  return cols.slice(0, n).map((k, i) => row[i] === k ? '' : 'cell ' + letter(i) + '1 should say ' + k).filter(Boolean);
}

/** Run in the Apps Script editor when an agent's leads do not load. Checks the two sheets that page needs. The log names headings and
 *  counts rows; it never shows what is in them. */
function checkLeadsPage() {
  const before = DH_VIEWING_CONTEXT_, out = [];
  DH_VIEWING_CONTEXT_ = 'production';
  try {
    [[DH_LEAD_SHEET, DH_LEAD_COLUMNS, () => dhLeadRows_(dhLeadSheet_())], [DH_AGENT_NOTE_SHEET, DH_AGENT_NOTE_COLUMNS, () => dhAgentRows_(dhAgentNoteSheet_(), DH_AGENT_NOTE_COLUMNS)]].forEach(x => {
      let line;
      try {
        const wrong = dhLeadWrongHeadings_(x[0], x[1]);
        line = wrong.length ? 'FIX ROW 1: ' + wrong.join('; ') : 'OK, ' + x[2]().length + ' rows';
      } catch (e) { line = 'ERROR ' + String(e && e.message).slice(0, 120); }
      out.push(x[0] + ': ' + line);
    });
  } finally { DH_VIEWING_CONTEXT_ = before; }
  console.log(out.join('\n'));
  return out;
}

/** Run in the Apps Script editor when checkLeadsPage names cell A1 only. Puts the heading "Date" back, and only when every other heading is in
 *  place and A2 holds an enquiry's date, so a moved column is never covered up. Nothing else in the sheet is touched. */
function fixLeadsDateHeading() {
  const before = DH_VIEWING_CONTEXT_;
  DH_VIEWING_CONTEXT_ = 'production';
  try {
    const wrong = dhLeadWrongHeadings_();
    if (wrong.length) {
      const s = SpreadsheetApp.openById(cfg('SPREADSHEET_ID')).getSheetByName(DH_LEAD_SHEET);
      const only = wrong.length === 1 && wrong[0] === 'cell A1 should say Date';
      if (!only || !/^\d{4}-\d{2}-\d{2}T/.test(s.getRange(2, 1, 1, 1).getDisplayValues()[0][0])) {
        const stop = 'NOT FIXED, nothing changed. ' + wrong.join('; ') + (only ? ', but A2 does not hold a date' : '') + '.';
        console.log(stop);
        return stop;
      }
      s.getRange(1, 1).setValue('Date');
      SpreadsheetApp.flush();
    }
  } finally { DH_VIEWING_CONTEXT_ = before; }
  return checkLeadsPage();
}

/** Run once in the Apps Script editor (no publishing needed). Every enquiry so far was our own test (user, 2026-12-20), so this
 *  puts their emails and phones in TEST_CONTACTS, keeping any already there, and starts the reports at 21 December 2026.
 *  Running it again changes nothing: only enquiries before REAL_LEADS_FROM are read. The log shows counts only. */
function setupTestEnquiries() {
  const before = DH_VIEWING_CONTEXT_, props = PropertiesService.getScriptProperties();
  DH_VIEWING_CONTEXT_ = 'production';
  try {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cfg('REAL_LEADS_FROM', ''))) props.setProperty('REAL_LEADS_FROM', '2026-12-21');
    const wrong = dhLeadWrongHeadings_();
    if (wrong.length) { const stop = 'Stopped, nothing changed in the sheet. Fix row 1 of ' + DH_LEAD_SHEET + ': ' + wrong.join('; ') + '.'; console.log(stop); return stop; }
    const col = dhLeadCol_, old = dhLeadRows_(dhLeadSheet_()).filter(r => dhLeadIsTest_(r));
    const list = String(cfg('TEST_CONTACTS', '')).split(/[,;\n]/).map(x => x.trim()).filter(Boolean), have = x => list.some(y => y.toLowerCase() === x);
    old.forEach(r => [r[col('Email')].trim().toLowerCase(), dhLeadPhoneKey_(r[col('Phone')])].forEach(x => { if (x && !have(x)) list.push(x); }));
    props.setProperty('TEST_CONTACTS', list.join(', '));
    const text = 'Done. ' + old.length + ' old enquiries are left out of the reports. ' + list.length + ' test contacts saved. Real enquiries count from ' + cfg('REAL_LEADS_FROM') + '.';
    console.log(text);
    return text;
  } finally { DH_VIEWING_CONTEXT_ = before; }
}
