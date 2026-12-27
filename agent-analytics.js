/* The Analytics tab on the agent dashboard: a guide in four short steps instead of a page of charts.
 *   Today        what to do now, one task at a time, with how to do it
 *   Report card  a grade for each step of a sale, and the one weak step to fix first
 *   Buyers       how far buyers get, when they ask, and which ones go on to a viewing
 *   Homes        one card per listing with a plain verdict
 * The numbers are worked out first (clean, join, group, grade) in plain functions with no screen or network, so they can be
 * tested alone. Nothing here is stored or sent anywhere: leads come from the dashboard's shared store, listings from
 * agents/me, similar homes from the public feed. */
import { LEAD_STAGES, priorityLabel, todayColombo, nextSteps, isOld, leadType, waitText } from './agent-leads.js?v=20261228-ag10';

const DAY = 864e5, SQFT_PER_SQM = 10.764;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const DAY_PARTS = [['Morning', '6 am to noon'], ['Afternoon', 'noon to 5 pm'], ['Evening', '5 to 10 pm'], ['Night', '10 pm to 6 am']];
export const FUNNEL = ['Enquiries', 'Contacted', 'Viewing confirmed', 'Viewing done', 'Offer made', 'Deal done'];
/** Below these counts a grade or a pattern says more about luck than about buyers, so it is not shown. */
export const MIN_SHARE = 5, MIN_PATTERN = 10, MIN_SIMILAR = 3;
/** The backend sends every open lead, but only this many closed or erased ones, the latest (DH_AGENT_LEADS_SHOWN in AgentLeads.gs). */
export const CLOSED_LIMIT = 200;
const isClosed = r => !!r.lead.erased || r.status === 'deal' || r.status === 'not interested';
export const closedCut = rows => rows.filter(isClosed).length >= CLOSED_LIMIT;
const PROFILE = 'Your profile';

const dayStart = day => Date.parse(day + 'T00:00:00Z');
const addDays = (day, n) => new Date(dayStart(day) + n * DAY).toISOString().slice(0, 10);
const weekdayOf = day => (new Date(dayStart(day)).getUTCDay() + 6) % 7;
const shortDay = day => Number(day.slice(8)) + ' ' + MONTHS[Number(day.slice(5, 7)) - 1];
const text = v => String(v ?? '').trim();
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;

/* ---------- 1. Clean ---------- */

// How far each stage is along the way. A lead now at "Offer made" has also been contacted and has viewed.
const REACHED = { new: 0, 'follow-up': 0, 'no answer': 1, contacted: 1, 'not interested': 1, 'viewing booked': 2, 'did not come': 2, 'viewing done': 3, 'offer made': 4, deal: 5 };
/** The furthest step a lead got to. A confirmed viewing counts even if the buyer later said no. */
export const stepReached = l => Math.max(REACHED[l.status || 'new'] ?? 0, l.time && l.time.confirmed ? 2 : 0);

/** The hour in Sri Lanka, or null when only a date was saved (it then reads as exactly midnight). */
function colomboHour(raw) {
  const t = Date.parse(raw);
  if (!/\d:\d{2}/.test(raw) || !Number.isFinite(t)) return null;
  const local = new Date(t + 5.5 * 36e5);
  if (t % DAY === 0 || local.getTime() % DAY === 0) return null;
  return local.getUTCHours();
}
const partOf = hour => hour === null ? -1 : hour >= 6 && hour < 12 ? 0 : hour >= 12 && hour < 17 ? 1 : hour >= 17 && hour < 22 ? 2 : 3;
const TYPE_WORDS = { visit: 'Visit', video: 'Video viewing', question: 'Question' };

/** One tidy row per lead, matched to its listing by reference, or by title when only one listing has that title. */
export function leadRows(leads, listings = []) {
  const byRef = new Map(listings.map(l => [l.reference, l])), byTitle = new Map();
  listings.forEach(l => { const k = text(l.title).toLowerCase(); if (k) byTitle.set(k, byTitle.has(k) ? null : l); });
  return leads.map(lead => {
    const raw = text(lead.date), t = Date.parse(raw), named = text(lead.about).split(' · ')[0];
    const listing = byRef.get(lead.reference) || byTitle.get(named.toLowerCase()) || null, hour = colomboHour(raw);
    const day = Number.isFinite(t) ? todayColombo(new Date(t)) : '';
    return {
      lead, day, hour, part: partOf(hour), weekday: day ? weekdayOf(day) : -1,
      status: lead.status || 'new', step: stepReached(lead), type: TYPE_WORDS[leadType(lead)],
      score: priorityLabel(lead.priority || 'COLD'), listing,
      key: listing ? listing.reference : lead.reference || named || PROFILE,
      home: listing ? text(listing.title) || listing.reference : named || lead.reference || PROFILE,
      area: listing ? text(listing.city) : '',
    };
  });
}

/** A listing from the public feed with one unit for size (sqft, or perches for land) and one basis for price. */
export function cleanHome(f) {
  const loc = f.location || {}, price = Number(f.price) || 0, beds = Number(f.bedrooms) || 0, area = Number(f.floorArea) || 0;
  const sqft = area > 0 ? (f.floorUnit === 'sqm' ? area * SQFT_PER_SQM : area) : 0;
  const land = Number(f.landArea) || 0;
  const perches = land > 0 ? land * ({ acres: 160, sqft: 1 / 272.25, sqm: SQFT_PER_SQM / 272.25 }[f.landUnit] || 1) : 0;
  const sale = f.purpose === 'buy', nightly = f.billingPeriod === 'night';
  // The same limits as the listing form's size warning (owner-listing-model.js).
  const oddSize = sqft > 0 && (sqft < 150 || sqft / Math.max(1, beds) > 2500);
  const months = { year: 12, quarter: 3 }[f.billingPeriod] || 1;
  let basis = '', value = 0;
  if (price > 0 && sale && f.category === 'land' && perches) { basis = 'perch'; value = price / perches; }
  else if (price > 0 && sale && sqft && !oddSize) { basis = 'sqft'; value = price / sqft; }
  else if (price > 0 && !sale) { basis = nightly ? 'night' : 'month'; value = price / (nightly ? 1 : months); }
  return { reference: f.reference, purpose: f.purpose, category: f.category, currency: f.currency || 'LKR', beds, sqft: Math.round(sqft), oddSize,
    sizeText: area ? `${area.toLocaleString('en-US')} ${f.floorUnit || 'sqft'}` : '', city: text(loc.city), district: text(loc.district),
    published: text(f.publishedAt), basis, value };
}

/* ---------- 2. Join ---------- */

const median = list => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
/** How a home is priced next to similar live homes: same kind and price basis, and for rent the same bedrooms. The same
 * city first, then the district (wide: true, a looser guide). Needs MIN_SIMILAR others, otherwise it only says how many there are. */
export function priceCheck(home, homes) {
  if (!home || !home.basis) return null;
  const like = homes.filter(o => o.reference !== home.reference && o.purpose === home.purpose && o.category === home.category &&
    o.currency === home.currency && o.basis === home.basis && (home.purpose === 'buy' || o.beds === home.beds));
  const inCity = home.city ? like.filter(o => o.city === home.city) : [], inDistrict = home.district ? like.filter(o => o.district === home.district) : [];
  const useCity = inCity.length >= MIN_SIMILAR, set = useCity ? inCity : inDistrict, place = useCity ? home.city : home.district + ' district';
  if (set.length < MIN_SIMILAR) return { basis: home.basis, value: home.value, similar: Math.max(set.length, inCity.length), place };
  const values = set.map(o => o.value), middle = median(values);
  return { basis: home.basis, value: home.value, currency: home.currency, similar: set.length, place, wide: !useCity, middle, values,
    low: Math.min(home.value, ...values), high: Math.max(home.value, ...values), gap: Math.round((home.value / middle - 1) * 100) };
}

/* ---------- 3. Group ---------- */

/** The rows in the period and listing chosen, and the same-length period before it. */
export function pick(rows, { days = 0, home = '' } = {}, now = Date.now()) {
  const today = todayColombo(new Date(now)), mine = home ? rows.filter(r => r.key === home) : rows;
  if (!days) return { now: mine, before: null };
  const from = addDays(today, 1 - days), earlier = addDays(from, -days);
  // With the closed-lead limit reached, the period before may be missing some, so there is nothing fair to compare with.
  const oldest = rows.reduce((m, r) => isClosed(r) && r.day && (!m || r.day < m) ? r.day : m, '');
  const cut = closedCut(rows) && oldest > earlier;
  return { now: mine.filter(r => r.day >= from), before: cut ? null : mine.filter(r => r.day >= earlier && r.day < from) };
}
const reached = (rows, step) => rows.filter(r => r.step >= step).length;

/** Buyers in the period, the change from the period before, and how many got at least as far as each step. */
export function summary(rows, before) {
  return { total: rows.length, change: before ? rows.length - before.length : null, funnel: FUNNEL.map((label, step) => ({ label, n: reached(rows, step) })) };
}

/* The report card grades four steps of a sale. goal = the share that earns an A. These are DwellHunt's own starting goals,
 * not market averages: change them here. The grade is how close the agent is to the goal. */
export const SUBJECTS = [
  { key: 'reply', goal: 0.95, name: 'Answering buyers', said: (n, of) => `You answered ${n} of ${of} buyers.` },
  { key: 'viewing', goal: 0.35, name: 'Getting viewings', said: (n, of) => `${n} of the ${of} buyers you answered agreed to a viewing.` },
  { key: 'show', goal: 0.8, name: 'Buyers turning up', said: (n, of) => `${n} of ${of} viewings went ahead.` },
  { key: 'offer', goal: 0.25, name: 'Getting offers', said: (n, of) => `${n} of the ${of} buyers who viewed made an offer.` },
];
export const GRADES = [['A', 'Great', 1], ['B', 'Good', 0.75], ['C', 'Getting there', 0.5], ['D', 'Needs work', 0]];
export const gradeOf = score => GRADES.find(g => score >= g[2]);

/** Grades for the four steps, the overall grade, and focus: the weakest step, to fix first. A step is graded once
 * MIN_SHARE buyers count towards it. Buyers who may still move on are left out, so new leads never lower a grade. */
export function reportCard(rows, now = Date.now()) {
  const today = todayColombo(new Date(now)), week = addDays(today, -7);
  const settling = (r, step) => r.step === step && r.day > week && r.status !== 'not interested';
  const sets = {
    reply: [rows.filter(r => r.day && r.day < today), 1],
    viewing: [rows.filter(r => r.step >= 1 && !settling(r, 1)), 2],
    // Only viewings with a known result: the buyer viewed, or did not come.
    show: [rows.filter(r => r.step >= 3 || r.status === 'did not come'), 3],
    offer: [rows.filter(r => r.step >= 3 && !settling(r, 3)), 4],
  };
  const list = SUBJECTS.map(s => {
    const [set, step] = sets[s.key], of = set.length, n = reached(set, step), graded = of >= MIN_SHARE;
    const score = graded ? Math.min(1, n / of / s.goal) : null;
    return { key: s.key, name: s.name, goal: s.goal, n, of, score, need: Math.max(0, MIN_SHARE - of), target: Math.ceil(s.goal * of - 1e-9),
      grade: graded ? gradeOf(score)[0] : '', word: graded ? gradeOf(score)[1] : 'Not graded yet', said: of ? s.said(n, of) : '' };
  });
  const graded = list.filter(x => x.score !== null), low = graded.reduce((m, x) => !m || x.score < m.score ? x : m, null);
  const overall = graded.length > 1 ? graded.reduce((t, x) => t + x.score, 0) / graded.length : null;
  return { list, focus: low && low.score < 1 ? low.key : '', overall, grade: overall === null ? '' : gradeOf(overall)[0], word: overall === null ? '' : gradeOf(overall)[1] };
}

/** Enquiries per week (Monday to Sunday), or per month for all time. The last bar is still running. */
export function trend(rows, days, now = Date.now()) {
  const today = todayColombo(new Date(now));
  if (!days) {
    const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1;
    return Array.from({ length: 12 }, (_, i) => {
      const d = new Date(Date.UTC(y, m - 11 + i, 1)).toISOString().slice(0, 7);
      return { label: MONTHS[Number(d.slice(5)) - 1], full: MONTHS[Number(d.slice(5)) - 1] + ' ' + d.slice(0, 4), n: rows.filter(r => r.day.slice(0, 7) === d).length };
    });
  }
  const monday = addDays(today, -weekdayOf(today)), weeks = days <= 30 ? 5 : 13;
  return Array.from({ length: weeks }, (_, i) => {
    const from = addDays(monday, -7 * (weeks - 1 - i)), to = addDays(from, 6);
    return { label: shortDay(from), full: 'Week of ' + shortDay(from), n: rows.filter(r => r.day >= from && r.day <= to).length };
  });
}

export const GROUPS = {
  type: ['What they asked for', r => r.type, ['Visit', 'Video viewing', 'Question']],
  score: ['Lead score', r => r.score, ['HOT', 'WARM', 'Later']],
  area: ['Area', r => r.area || 'No area'],
  week: ['Weekday or weekend', r => r.weekday < 0 ? '' : r.weekday > 4 ? 'Weekend' : 'Weekday', ['Weekday', 'Weekend']],
};
/** Counts per group and how many of each got a confirmed viewing. More than six groups fold into "Other". */
export function compareBy(rows, by) {
  const [, get, order] = GROUPS[by], m = new Map((order || []).map(k => [k, []]));
  rows.forEach(r => { const k = get(r); if (k) m.set(k, [...(m.get(k) || []), r]); });
  let list = [...m].map(([label, rs]) => ({ label, n: rs.length, viewings: reached(rs, 2) }));
  if (!order) {
    list.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
    if (list.length > 6) list = [...list.slice(0, 5), list.slice(5).reduce((o, x) => ({ ...o, n: o.n + x.n, viewings: o.viewings + x.viewings }), { label: 'Other', n: 0, viewings: 0 })];
  }
  const fair = list.filter(x => x.n >= MIN_PATTERN && x.label !== 'Other' && x.label !== 'No area').sort((a, b) => b.viewings / b.n - a.viewings / a.n);
  const best = fair.length > 1 && fair[0].viewings / fair[0].n - fair[fair.length - 1].viewings / fair[fair.length - 1].n >= 0.15 ? fair[0] : null;
  return { list, best, enough: fair.length > 1 };
}

/** When buyers ask: totals for the 4 parts of the day (enquiries saved with a time) and for the 7 weekdays. */
export function askingTimes(rows) {
  const parts = DAY_PARTS.map((_, i) => rows.filter(r => r.part === i).length), days = WEEKDAYS.map((_, i) => rows.filter(r => r.weekday === i).length);
  const timed = parts.reduce((a, b) => a + b, 0), dated = days.reduce((a, b) => a + b, 0);
  // Named only when it clearly leads: well above an even share, and no tie.
  const top = (list, total, over) => { const m = Math.max(...list); return total >= MIN_PATTERN && m / total >= over && list.filter(n => n === m).length === 1 ? list.indexOf(m) : -1; };
  return { parts, days, timed, dated, part: top(parts, timed, 0.35), day: top(days, dated, 0.2) };
}

/** One row per listing: live ones, and any that got an enquiry in the period. */
export function listingTable(rows, listings, homes, { home = '' } = {}, now = Date.now()) {
  const byRef = new Map(homes.map(x => [x.reference, x])), out = new Map();
  const add = (key, title, l) => { if (!out.has(key)) out.set(key, { key, title, listing: l || null, rows: [] }); return out.get(key); };
  listings.filter(l => l.status === 'published' && (!home || l.reference === home)).forEach(l => add(l.reference, text(l.title) || l.reference, l));
  rows.forEach(r => add(r.key, r.home, r.listing).rows.push(r));
  return [...out.values()].map(({ key, title, listing, rows: rs }) => {
    const pub = byRef.get(key), live = !!listing && listing.status === 'published';
    const since = live && pub ? Date.parse(pub.published) : NaN, ends = live ? Date.parse(listing.expiresAt) : NaN;
    return { key, title, listing, live, n: rs.length, hot: rs.filter(r => r.score === 'HOT').length, viewings: reached(rs, 2), offers: reached(rs, 4),
      days: Number.isFinite(since) ? Math.max(0, Math.floor((now - since) / DAY)) : null, left: Number.isFinite(ends) ? Math.ceil((ends - now) / DAY) : null,
      price: live ? priceCheck(pub, homes) : null, oddSize: live && pub && pub.oddSize ? pub.sizeText : '', beds: pub ? pub.beds : 0 };
  }).sort((a, b) => b.n - a.n || a.title.localeCompare(b.title));
}

/* ---------- 4. Rules ---------- */

/** What to do next, most urgent first, from all leads and live listings whatever period is on screen. The buyers come in
 * the order of "Reply next" on the Leads tab (nextSteps), so both name the same buyer first.
 * go = { lead } opens that lead, { tab } opens a dashboard tab. */
export function nextActions(rows, table, now = Date.now()) {
  const today = todayColombo(new Date(now)), out = [];
  const steps = Object.fromEntries(nextSteps(rows.map(r => ({ ...r.lead, status: r.status })), today).steps.map(s => [s.key, s.leads]));
  const enquiries = n => n ? plural(n, 'enquiry', 'enquiries') : 'no enquiries';
  const name = l => text(l.name) || 'a buyer';
  const leadsRule = (kind, list, tone, title, why) => { if (list.length) { const top = list[0]; out.push({ kind, tone, title: title(list.length), why: why(top, list), go: { lead: top.id }, button: 'Open ' + name(top) }); } };

  leadsRule('today', steps.today || [], 'now', n => n === 1 ? 'A buyer wants to view today' : `${n} buyers want to view today`,
    top => top.time && top.time.confirmed ? `${name(top)} is first: ${top.time.when}.` : `${name(top)} asked for today, and you have not confirmed yet.`);
  const reply = steps.reply || [], fresh = reply.filter(l => !isOld(l, today)), old = reply.filter(l => isOld(l, today));
  leadsRule('reply', fresh, 'now', n => `Reply to ${plural(n, 'buyer')}`, (top, list) => {
    const wait = waitText(top, now), hot = list.filter(l => l.priority === 'HOT').length;
    return (wait ? `${name(top)} has waited ${wait}.` : `Start with ${name(top)}.`) + (!hot ? '' : list.length === 1 ? ' This is a HOT lead.' : ` ${hot} of them ${hot === 1 ? 'is' : 'are'} HOT.`);
  });
  const oldRule = tone => leadsRule('old', old, tone, n => `Clear ${plural(n, 'old enquiry', 'old enquiries')}`, () => 'They have waited over 2 weeks, and they lower your grade for answering buyers.');
  // With no fresh buyer waiting, "Reply next" opens on an old one, so it comes first here too.
  if (!fresh.length) oldRule('now');
  leadsRule('result', steps.result || [], 'now', n => `Say how ${plural(n, 'viewing')} went`, top => `Did ${name(top)} come? Until you say, this viewing is not in your grades.`);
  leadsRule('due', steps.due || [], 'now', n => `Follow up with ${plural(n, 'buyer')}`, top => `You set a reminder for ${name(top)}.`);
  const move = steps.offer || [], viewed = () => leadsRule('offer', move.filter(l => l.status === 'viewing done'), 'soon', n => `Ask ${plural(n, 'buyer')} about an offer`, () => 'They have seen the home, but no offer is recorded.');
  if (move[0] && move[0].status === 'viewing done') viewed();
  leadsRule('agree', move.filter(l => l.status === 'offer made'), 'soon', n => `Move ${plural(n, 'offer')} forward`, top => `${name(top)} made an offer. Help them and the owner agree.`);
  if (move[0] && move[0].status !== 'viewing done') viewed();

  table.filter(x => x.live).forEach(x => {
    const listing = (kind, tone, title, why) => out.push({ kind, tone, title, why, go: { tab: 'listings' }, button: 'Open listings' });
    if (x.left !== null && x.left >= 0 && x.left <= 7) listing('renew', 'soon', `Renew “${x.title}”`, `It ends ${x.left === 0 ? 'today' : 'in ' + plural(x.left, 'day')} and has had ${enquiries(x.n)}.`);
    if (x.oddSize) listing('size', 'check', `Check the floor area of “${x.title}”`, `It says ${x.oddSize}${x.beds ? ' for ' + plural(x.beds, 'bedroom') : ''}. If the unit is wrong, buyers see a wrong size.`);
    if (x.price && x.price.gap >= 25 && !x.price.wide && x.n < 3) listing('price', 'check', `Look again at the price of “${x.title}”`,
      `It is ${x.price.gap}% above the middle of ${x.price.similar} similar homes in ${x.price.place}, with ${enquiries(x.n)} so far.`);
    else if (x.days !== null && x.days >= 14 && x.n === 0) listing('quiet', 'check', `Wake up “${x.title}”`, `It has been live for ${x.days} days and nobody has asked about it yet.`);
  });
  if (fresh.length) oldRule('check');
  const order = { now: 0, soon: 1, check: 2 };
  return out.map((a, i) => [a, i]).sort((a, b) => order[a[0].tone] - order[b[0].tone] || a[1] - b[1]).map(a => a[0]);
}

/** The verdict on one listing: [tone, badge, what it means, what to do]. The first that fits wins. */
export function homeVerdict(x) {
  if (!x.live) return ['quiet', 'Not live', 'Buyers can’t see this home now, but some asked about it before.', 'If it is still available, list it again.'];
  if (x.left !== null && x.left >= 0 && x.left <= 7) return ['act', x.left ? `Ends in ${plural(x.left, 'day')}` : 'Ends today', 'After that, buyers can’t see it.', 'Renew it in your Listings tab.'];
  if (x.oddSize) return ['act', 'Check the size', `The floor area says ${x.oddSize}.`, 'If the unit is wrong, message DwellHunt to correct it.'];
  if (x.price && x.price.gap >= 25 && !x.price.wide && x.n < 3) return ['act', 'Price looks high', `It is ${x.price.gap}% above the middle of similar homes, and few buyers ask.`, 'Talk to the owner about the price.'];
  if (x.viewings) return ['good', 'Going well', `${plural(x.n, 'buyer')} asked and ${x.viewings} agreed to a viewing.`, x.offers ? 'Help the buyer and the owner agree.' : 'After each viewing, ask about an offer.'];
  if (x.n) return ['ok', 'Getting interest', `${plural(x.n, 'buyer')} asked, but nobody has agreed to a viewing yet.`, 'Offer each buyer two times to choose from.'];
  if (x.days !== null && x.days < 14) return ['ok', 'Just started', `It went live ${x.days ? plural(x.days, 'day') + ' ago' : 'today'}.`, 'Share the link on WhatsApp and Facebook to get the first buyers.'];
  return ['act', 'Too quiet', 'No buyers asked about it in this period.', 'Make the description clearer and share the link.'];
}

/* ---------- Export ---------- */

const CSV_HEAD = ['date', 'weekday', 'hour', 'listing_reference', 'listing', 'area', 'asked_for', 'score', 'stage', 'furthest_step', 'viewing_confirmed'];
/** The rows on screen as CSV, for Excel, Google Sheets, Tableau or Python. No names, phone numbers, emails or notes. */
export function toCsv(rows) {
  // A cell that starts like a formula gets an apostrophe, so a spreadsheet shows it as text.
  const cell = v => { const s = String(v ?? '').replace(/^(?=[=+\-@\t\r])/, "'"); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  return [CSV_HEAD, ...rows.map(r => [r.day, WEEKDAYS[r.weekday] || '', r.hour ?? '', r.listing ? r.listing.reference : r.lead.reference || '', r.home, r.area, r.type,
    r.score, LEAD_STAGES[r.status] || r.status, FUNNEL[r.step], r.step >= 2 ? 1 : 0])].map(line => line.map(cell).join(',')).join('\r\n');
}

/* ---------- 5. Show ---------- */

/** How to do each task and how to raise each grade: short steps, and a message to copy where one helps. */
const HOW = {
  today: [['Open the buyer and check the time.', 'Send the location, or the video link.', 'After the viewing, mark if they came.']],
  agree: [['Tell the owner about the offer the same day.', 'Give the buyer the owner’s answer.', 'When they agree, mark Deal done.']],
  reply: [['Open the buyer and press WhatsApp. A message is ready for you.', 'If they don’t answer, call once.', 'Then mark the lead as Contacted.']],
  result: [['Open the buyer.', 'Choose Viewing done or Did not come.']],
  due: [['Open the buyer and read your note.', 'Send a short message or call.', 'Set a new date if they need more time.']],
  offer: [['Message or call each buyer who has viewed.', 'Ask what they liked and what worries them.', 'If they are ready, mark Offer made.'],
    'Thank you for coming to see the home. How did you feel about it? If you like it, tell me the price you have in mind and I will speak to the owner.'],
  renew: [['Ask the owner if the home is still available.', 'Open Listings and renew it.']],
  size: [['Look at the floor area on your listing.', '1 square metre is about 10.8 square feet.', 'If the unit is wrong, message DwellHunt to correct it.']],
  price: [['Show the owner the similar homes.', 'Agree a new price, or what makes this home worth more.', 'Open Listings and change the price or the description.']],
  quiet: [['Open Listings and make the description clearer.', 'Share the link on WhatsApp and Facebook.', 'If it stays quiet, talk to the owner about the price.']],
  old: [['Open the oldest one and send one last message.', 'If you get no reply, mark it Not interested.']],
};
const IMPROVE = {
  reply: [['Check your leads morning, midday and evening.', 'Answer HOT buyers first.', 'Turn on Telegram in Account, so you hear about new buyers at once.']],
  viewing: [['Offer two times, not “when are you free?”', 'If they are far away, offer a video viewing.', 'No answer? Try again the next day, at another time.'],
    'Would you like to see the home this week? I can show it on Thursday at 5 pm or Saturday at 10 am. Which one suits you better?'],
  show: [['Send the location as soon as the viewing is confirmed.', 'Send a short message that morning.', 'If they can’t come, offer a new time straight away.'],
    'I look forward to showing you the home today. I will send you the location now. Please call me if you need help finding it.'],
  offer: [['Ask for their thoughts before they leave the home.', 'Message again the next day.', 'If this home is not right, suggest another one.'], HOW.offer[1]],
};
const money = (v, currency = 'LKR') => currency + ' ' + (v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '') + ' million' : Math.round(v).toLocaleString('en-US'));
const BASIS = { sqft: ' per sqft', perch: ' per perch', month: ' a month', night: ' a night' };
const RANGES = [[30, '30 days'], [90, '90 days'], [0, 'All time']];
const STEPS = [['today', 'Today'], ['grades', 'Report card'], ['buyers', 'Buyers'], ['homes', 'Homes']];
const PART_ICONS = [['M12 3v3', 'M4.6 8.6l2 2', 'M19.4 8.6l-2 2', 'M2 18h20', 'M7 18a5 5 0 0 1 10 0'], ['M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', 'M12 2v2', 'M12 20v2', 'M2 12h2', 'M20 12h2', 'm4.9 4.9 1.4 1.4', 'm17.7 17.7 1.4 1.4', 'm4.9 19.1 1.4-1.4', 'm17.7 6.3 1.4-1.4'],
  ['M3 21h18', 'M5 21V8l7-5 7 5v13', 'M10 21v-6h4v6', 'M9 10h.01', 'M15 10h.01'], ['M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z']];

let homesPromise = null;
/** Similar homes, from the same public feed the homepage uses. Fetched once, the first time the tab opens. */
function loadHomes() {
  const url = (globalThis.window?.DWELLHUNT_VIEWING || {}).ownerListingsFeedUrl;
  if (!url) return Promise.resolve([]);
  homesPromise ||= fetch(url, { headers: { Accept: 'application/json' } }).then(r => { if (!r.ok) throw new Error('feed'); return r.json(); })
    .then(d => (Array.isArray(d.listings) ? d.listings : []).map(cleanHome)).catch(() => { homesPromise = null; return []; });
  return homesPromise;
}

export function createAgentAnalytics(React) {
  const h = React.createElement;
  const Icon = ({ d }) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', className: 'dh-an-icon' }, d.map(x => h('path', { key: x, d: x })));

  /** Numbered steps, and a message to copy where there is one. */
  function Guide({ how: [steps, message] }) {
    const [note, setNote] = React.useState('');
    const copy = () => Promise.resolve().then(() => navigator.clipboard.writeText(message)).then(() => setNote('Copied'), () => setNote('Press and hold the text to copy it.'));
    return h('div', { className: 'dh-an-guide' },
      h('ol', null, steps.map(x => h('li', { key: x }, x))),
      message && h('div', { className: 'dh-an-message' }, h('p', null, message),
        h('button', { type: 'button', onClick: copy }, 'Copy this message'), h('span', { role: 'status' }, note)));
  }

  /** Today: one task at a time. A task the agent has dealt with drops out when the leads reload. */
  function Today({ list, empty, onGo }) {
    const [pos, setPos] = React.useState(0), at = Math.min(pos, Math.max(0, list.length - 1)), a = list[at];
    if (!a && empty) return h('div', { className: 'dh-an-task is-clear' }, h('h3', null, 'Nothing to do yet'), h('p', { className: 'dh-an-why' }, 'Add your first listing. When buyers ask about it, your tasks show here.'));
    if (!a) return h('div', { className: 'dh-an-task is-clear' }, h('h3', null, 'You’re done for today'), h('p', { className: 'dh-an-why' }, 'Every buyer has an answer and your homes look fine.'));
    return h(React.Fragment, null,
      h('div', { className: 'dh-an-task', key: a.title, 'data-tone': a.tone },
        h('p', { className: 'dh-an-count' }, `Task ${at + 1} of ${list.length}`),
        h('h3', null, a.title), h('p', { className: 'dh-an-why' }, a.why),
        h(Guide, { how: HOW[a.kind] }),
        h('div', { className: 'dh-an-buttons' },
          h('button', { type: 'button', className: 'dh-agent-primary', onClick: () => onGo(a.go) }, a.button),
          at < list.length - 1 && h('button', { type: 'button', className: 'dh-agent-secondary', onClick: () => setPos(at + 1) }, 'Do this later'))),
      list.length > 1 && h('div', { className: 'dh-an-rest' }, h('h4', null, 'All tasks'),
        h('ol', null, list.map((x, i) => h('li', { key: x.title }, h('button', { type: 'button', 'aria-current': i === at ? 'step' : undefined, onClick: () => setPos(i) }, x.title))))));
  }

  /** A grade in a ring. The ring fills as the agent gets closer to the goal. */
  function Seal({ grade, score, big }) {
    const r = 26, round = 2 * Math.PI * r;
    return h('span', { className: big ? 'dh-an-seal is-big' : 'dh-an-seal', 'data-grade': grade || undefined },
      h('svg', { viewBox: '0 0 60 60', 'aria-hidden': 'true' }, h('circle', { cx: 30, cy: 30, r }), score > 0 && h('circle', { cx: 30, cy: 30, r, className: 'is-on', strokeDasharray: `${round * score} ${round}`, transform: 'rotate(-90 30 30)' })),
      h('b', null, grade || h('span', { 'aria-hidden': 'true' }, '?')));
  }

  function Grades({ card }) {
    const focus = card.list.find(x => x.key === card.focus);
    return h(React.Fragment, null,
      h('div', { className: 'dh-an-overall' }, h(Seal, { grade: card.grade, score: card.overall, big: true }),
        h('div', null, h('h3', null, card.grade ? `${card.word}: you have a ${card.grade}` : 'Your grade is on its way'),
          h('p', null, !card.grade ? 'We need a few more buyers before we can grade you fairly. Keep marking each lead’s stage.'
            : focus ? `Work on one thing first: ${focus.name.toLowerCase()}. It will help you most right now.` : 'You reached every goal. Keep doing what you do, and get more buyers.'))),
      h('ul', { className: 'dh-an-subjects' }, card.list.map(x => h('li', { key: x.key, 'data-focus': x.key === card.focus || undefined },
        h('div', { className: 'dh-an-subject' }, h(Seal, { grade: x.grade, score: x.score }),
          h('div', null, h('h4', null, x.name, x.key === card.focus && h('span', { className: 'dh-an-first' }, 'Fix this first')),
            h('p', null, x.said, ' ', x.grade ? (x.n >= x.target ? 'You reached the goal.' : `The goal is ${x.target}.`) : `${x.of ? '' : 'Nothing to grade yet. '}We grade this after ${plural(x.need, x.of ? 'more' : 'buyer', x.of ? 'more' : 'buyers')}.`))),
        h('details', { key: card.focus, open: x.key === card.focus }, h('summary', null, x.grade === 'A' ? 'How to keep it' : 'How to improve'), h(Guide, { how: IMPROVE[x.key] }))))),
      h('p', { className: 'dh-an-fine' }, 'A means you reached the goal. The goals are DwellHunt’s own, not market averages. Buyers who asked in the last few days are not counted against you.'));
  }

  /** Ten people; as many are coloured in as got this far. */
  const PERSON = 'M10 9.2a3.6 3.6 0 1 0 0-7.2 3.6 3.6 0 0 0 0 7.2zM3.6 21c0-6 2.4-10 6.4-10s6.4 4 6.4 10z';
  const crowd = fill => Array.from({ length: 10 }, (_, i) => h('path', { key: i, d: PERSON, transform: `translate(${i * 20} 0)`, className: fill }));
  const People = ({ part }) => h('svg', { className: 'dh-an-people', viewBox: '0 0 200 23', 'aria-hidden': 'true' }, crowd('is-off'), part > 0 && h('svg', { width: 200 * part, height: 23, overflow: 'hidden' }, crowd('is-on')));
  const WAY = [[0, 'Asked about a home'], [1, 'You answered'], [2, 'Agreed to a viewing'], [3, 'Saw the home'], [4, 'Made an offer'], [5, 'Deal done']];

  const Columns = ({ list, top, label }) => { const max = Math.max(1, ...list.map(x => x.n));
    return h('ol', { className: 'dh-an-columns', 'aria-label': label }, list.map((x, i) => h('li', { key: x.key || x.label, 'data-top': i === top || undefined, title: `${x.full || x.label}: ${plural(x.n, 'buyer')}` },
      h('b', null, x.n || ''), h('span', { style: { height: (x.n ? Math.max(6, x.n / max * 100) : 2) + '%' } }), x.icon && h(Icon, { d: x.icon }), h('small', null, x.label)))); };

  function Which({ rows }) {
    const [by, setBy] = React.useState('type'), { list, best, enough } = compareBy(rows, by), shown = list.filter(x => x.n), max = Math.max(1, ...shown.map(x => x.n));
    return h('section', null, h('h3', null, 'Which buyers agree to a viewing?'),
      h('p', { className: 'dh-an-why' }, best ? `${best.label} buyers do so most: ${best.viewings} of ${best.n}.` : enough ? 'No group stands out. Treat them all the same.' : `We tell you who stands out once two groups have ${MIN_PATTERN} buyers or more.`),
      h('div', { className: 'dh-an-pick', role: 'group', 'aria-label': 'Compare by' }, Object.entries(GROUPS).map(([key, [label]]) =>
        h('button', { key, type: 'button', 'aria-pressed': by === key, onClick: () => setBy(key) }, label))),
      h('ul', { className: 'dh-an-which' }, shown.map(x => h('li', { key: x.label }, h('span', null, x.label), h('b', null, `${x.viewings} of ${x.n}`),
        h('span', { className: 'dh-an-bar', style: { width: Math.max(4, x.n / max * 100) + '%' } }, h('i', { style: { width: x.viewings / x.n * 100 + '%' } }))))),
      h('p', { className: 'dh-an-legend' }, h('span', null, 'Agreed to a viewing'), h('span', null, 'Not yet')));
  }

  function Buyers({ rows, trendRows, days, before, canDownload }) {
    const s = summary(rows, before), t = askingTimes(rows), per = trend(trendRows, days), period = days ? `in the last ${days} days` : 'so far';
    const change = s.change === null ? '' : s.change === 0 ? `The same as in the ${days} days before. ` : `${Math.abs(s.change)} ${s.change > 0 ? 'more' : 'fewer'} than in the ${days} days before. `;
    const download = () => {
      const url = URL.createObjectURL(new Blob(['\ufeff' + toCsv(rows)], { type: 'text/csv;charset=utf-8' })), a = document.createElement('a');
      a.href = url; a.download = `dwellhunt-leads-${todayColombo()}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return h('div', { className: 'dh-an-buyers' },
      h('section', { className: 'is-wide' }, h('h3', null, `${plural(s.total, 'buyer')} asked ${period}`), h('p', { className: 'dh-an-why' }, change, 'If they were ten people, this is how far they got.'),
        h('ol', { className: 'dh-an-way' }, WAY.map(([step, label]) => h('li', { key: step }, h('span', null, label), h(People, { part: s.funnel[step].n / s.total }), h('b', null, s.funnel[step].n)))),
      ),
      h('section', null, h('h3', null, t.part >= 0 ? `Be ready in the ${DAY_PARTS[t.part][0].toLowerCase()}` : 'When do buyers ask?'),
        h('p', { className: 'dh-an-why' }, t.timed < MIN_PATTERN ? `We show a best time after ${MIN_PATTERN} buyers.` : t.part >= 0 ? `${t.parts[t.part]} of ${t.timed} asked from ${DAY_PARTS[t.part][1]}.${t.day >= 0 ? ` ${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][t.day]} is the busiest day.` : ''}` : 'They ask all through the day, so check often.'),
        h(Columns, { label: 'Buyers by time of day', top: t.part, list: DAY_PARTS.map(([label, hours], i) => ({ label, full: `${label}, ${hours}`, n: t.parts[i], icon: PART_ICONS[i] })) })),
      h('section', null, h('h3', null, 'Are more buyers asking?'),
        h('p', { className: 'dh-an-why' }, days ? 'Each column is one week. The dark one is this week so far.' : 'Each column is one month. The dark one is this month so far.'),
        h(Columns, { label: days ? 'Buyers per week' : 'Buyers per month', top: per.length - 1, list: per.map((x, i) => ({ ...x, key: x.full, label: per.length < 8 || (per.length - 1 - i) % 3 === 0 ? x.label : '' })) })),
      h('div', { className: 'is-wide' }, h(Which, { rows })),
      canDownload && h('p', { className: 'dh-an-fine is-wide' }, h('button', { type: 'button', className: 'dh-crm-more', onClick: download }, 'Download these numbers'), ' For Excel or Google Sheets, without names or phone numbers.'));
  }

  const House = () => h('svg', { viewBox: '0 1 24 21', 'aria-hidden': 'true' }, h('path', { d: 'M12 2 1.5 11.5H4V22h6v-6h4v6h6V11.5h2.5z' }));
  /** A street from lower to higher prices: this home stands above it, the similar homes are the small houses below. */
  function Price({ p }) {
    if (!p) return null;
    if (p.gap === undefined) return h('p', { className: 'dh-an-fine' }, `Price: we compare it once ${MIN_SIMILAR} similar homes are on DwellHunt. Now there ${p.similar === 1 ? 'is 1' : 'are ' + (p.similar || 'none')}.`);
    const at = v => (p.high === p.low ? 50 : (v - p.low) / (p.high - p.low) * 100) + '%', near = Math.abs(p.gap) < 5;
    return h('div', { className: 'dh-an-price' }, h('p', null, h(Icon, { d: near ? ['M5 9h14', 'M5 15h14'] : p.gap > 0 ? ['M12 19V5', 'M6 11l6-6 6 6'] : ['M12 5v14', 'M6 13l6 6 6-6'] }), h('b', null, near ? 'A middle price' : p.gap > 0 ? 'Priced higher than most' : 'Priced lower than most'),
      near ? '' : ` (${Math.abs(p.gap)}% ${p.gap > 0 ? 'above' : 'below'} the middle)`),
      h('p', { className: 'dh-an-why' }, near ? 'Similar homes cost about the same.' : p.gap > 0 ? 'Buyers may ask why. Show what makes it worth more.' : 'Buyers may see good value. Ask the owner if it could be higher.'),
      h('span', { className: 'dh-an-strip', 'aria-hidden': 'true' }, p.values.map((v, i) => h('i', { key: i, style: { left: at(v) } }, h(House))), h('b', { style: { left: at(p.value) } }, 'Yours', h(House))),
      h('p', { className: 'dh-an-ends', 'aria-hidden': 'true' }, h('span', null, 'Lowest'), h('span', null, 'Highest')),
      h('p', { className: 'dh-an-fine' }, `Yours is ${money(p.value, p.currency)}${BASIS[p.basis]}. The small houses are the ${p.similar} similar homes in ${p.place}${p.wide ? ', a wide area, so use it as a rough guide' : ''}.`));
  }

  function Homes({ table, onGo }) {
    const order = { act: 0, ok: 1, good: 2, quiet: 3 }, list = table.filter(x => x.key !== PROFILE).map(x => [x, homeVerdict(x)]).sort((a, b) => order[a[1][0]] - order[b[1][0]] || b[0].n - a[0].n);
    if (!list.length) return h('div', { className: 'dh-an-task is-clear' }, h('h3', null, 'No homes yet'), h('p', { className: 'dh-an-why' }, 'When a listing goes live, you see here how it is doing.'));
    return h('ul', { className: 'dh-an-homes' }, list.map(([x, [tone, badge, means, todo]]) => h('li', { key: x.key, 'data-tone': tone },
      h('span', { className: 'dh-an-badge' }, badge), h('h3', null, x.title), h('p', { className: 'dh-an-why' }, means, ' ', h('b', null, todo)),
      h('dl', null, [['Asked', x.n], ['Viewings', x.viewings], ['Offers', x.offers]].map(([k, v]) => h('div', { key: k }, h('dt', null, k), h('dd', null, v)))),
      h(Price, { p: x.price }),
      x.live && tone === 'act' && h('button', { type: 'button', className: 'dh-agent-secondary', onClick: () => onGo({ tab: 'listings' }) }, 'Open listings'))));
  }

  /** store = the dashboard's shared leads; listings = the agent's own; onGo opens a lead or a tab. */
  return function Analytics({ store, listings = [], onGo, canDownload = true, homes: given }) {
    const { data } = store;
    const [step, setStep] = React.useState(0), [days, setDays] = React.useState(90), [home, setHome] = React.useState(''), [homes, setHomes] = React.useState(given || []);
    const top = React.useRef(null), moved = React.useRef(false);
    React.useEffect(() => { if (given) return undefined; let live = true; loadHomes().then(x => { if (live) setHomes(x); }); return () => { live = false; }; }, []);
    // After a step change the page and the keyboard start at the new step's title.
    React.useEffect(() => { if (!moved.current) { moved.current = true; return; } const el = top.current; if (el) { el.focus({ preventScroll: true }); if (el.getBoundingClientRect().top < 120) el.scrollIntoView({ block: 'start' }); } }, [step]);
    const rows = React.useMemo(() => leadRows(data.leads, listings), [data.leads, listings]);
    const actions = React.useMemo(() => nextActions(rows, listingTable(rows, listings, homes)), [rows, listings, homes]);
    if (data.loading) return h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your guide…');
    if (data.message) return h('p', { role: 'alert', className: 'dh-agent-error' }, data.message);
    const { now, before } = pick(rows, { days, home: step === 3 ? '' : home }), key = STEPS[step][0];
    const options = [...new Map(rows.map(r => [r.key, r.home]))].sort((a, b) => a[1].localeCompare(b[1]));
    const [title, intro] = { today: ['What to do today', 'Start at the top. Each task tells you what to do and how.'], grades: ['Your report card', 'How well you do each step of a sale, and what to work on.'],
      buyers: ['Your buyers', 'Who asks, when they ask, and how far they get.'], homes: ['Your homes', 'How each home is doing. The ones that need you come first.'] }[key];
    return h('section', { className: 'dh-an', 'aria-label': 'Analytics' },
      h('ol', { className: 'dh-an-steps' }, STEPS.map(([k, label], i) => h('li', { key: k }, h('button', { type: 'button', 'aria-current': i === step ? 'step' : undefined, onClick: () => setStep(i) }, h('b', null, i + 1), h('span', null, label))))),
      h('div', { className: 'dh-an-head' }, h('div', null, h('h2', { ref: top, tabIndex: -1 }, title), h('p', null, intro)),
        step > 0 && h('div', { className: 'dh-an-filters' },
          h('div', { className: 'dh-crm-range', role: 'group', 'aria-label': 'Period' }, RANGES.map(([d, label]) => h('button', { key: d, type: 'button', 'aria-pressed': days === d, onClick: () => setDays(d) }, label))),
          step < 3 && options.length > 1 && h('select', { 'aria-label': 'Home', value: home, onChange: e => setHome(e.target.value) }, h('option', { value: '' }, 'All homes'), options.map(([k, label]) => h('option', { key: k, value: k }, label))))),
      h('div', { className: 'dh-an-body', key },
        key === 'today' ? h(Today, { list: actions, empty: !rows.length && !listings.length, onGo })
          : key === 'grades' ? h(Grades, { card: reportCard(now) })
          : key === 'homes' ? h(Homes, { table: listingTable(now, listings, homes), onGo })
          : now.length ? h(Buyers, { rows: now, trendRows: home ? rows.filter(r => r.key === home) : rows, days, before, canDownload })
          : h('div', { className: 'dh-an-task is-clear' }, h('h3', null, 'No buyers in this period'), h('p', { className: 'dh-an-why' }, 'Choose a longer period, or share your listings on WhatsApp and Facebook to get buyers asking.'))),
      h('div', { className: 'dh-an-onward' },
        step > 0 && h('button', { type: 'button', className: 'dh-agent-secondary', onClick: () => setStep(step - 1) }, 'Back'),
        step < 3 ? h('button', { type: 'button', className: 'dh-agent-primary', onClick: () => setStep(step + 1) }, 'Next: ' + STEPS[step + 1][1].toLowerCase())
          : h('button', { type: 'button', className: 'dh-agent-primary', onClick: () => setStep(0) }, 'Back to today')),
      step > 0 && closedCut(rows) && h('p', { className: 'dh-an-fine' }, `Counted from all your open leads and your latest ${CLOSED_LIMIT} closed ones.`));
  };
}
