// Verified owner and agent listings on the homepage. Data comes from the Worker's read-only feed; contact always goes through DwellHunt.
// Agent listings (listedBy "agent") get an enquiry form: the lead is saved and scored by DwellHunt and emailed to the agent.
import { isExample, isDemoHome, asExample } from './demo-homes.js?v=20261229-sm1';
import { isChecked, VERIFIED_MEANING } from './verified-badge.js?v=20261126-sp3';
import { backToAgency, takeQuestion } from './agency-link.js?v=20261228-bm1';
import { loadAgent, loadAgents, initials } from './agent-profiles.js?v=20261229-sm1';
import { buyerTimeZone, placeName, sameTime, localTime, zoneChoices, dayAndNight, firstGoodDay, nextGoodTime } from './time-zones.js?v=20261223-tz1';
import { placeLine } from './place-line.js?v=20261218-n1';
import { createListingPage, monthlyPayment } from "./listing-page.js?v=20261231-pl1";
import { experiments, whenSeen } from './experiments.js?v=20261221-ex1';
import { loadDeedArt, deedFrame, deedSeal, sized as cloudSized, riseWhenSeen } from './deed-art.js?v=20261223-nl1';
import { SAMPLE_HOMES, isSampleHomePhoto, samplePhoto } from './sample-homes.js?v=20261231-wk5';
import { filterHomeListings, normalizeLocation } from './homepage-search.js?v=20261228-al2';
import { buyerPreview, holdPreview, previewFile } from './listing-preview.js?v=20261228-dv1';
import { createAllHomes, queryFromHash, hashFromQuery, queryFromSearch } from './all-homes.js?v=20261229-sm1';
import { bestMatches, closestHomes } from './best-match.js?v=20261228-bm1';
import { createPhoneField, phoneWithCode } from "./phone-field.js?v=20261218-p1";
const DWELLHUNT_PHONE = '94770153678';
const WHATSAPP = 'https://wa.me/' + DWELLHUNT_PHONE + '?text=';
const CATEGORY = { house: 'House', annex: 'Annex', room: 'Room', apartment: 'Apartment', villa: 'Villa', mansion: 'Mansion', commercial: 'Commercial space', land: 'Land' };
const safeImage = url => typeof url === 'string' && (/^https:\/\/res\.cloudinary\.com\//.test(url) || isSampleHomePhoto(url) || previewFile(url)) ? url : '';
const sized = (url, width) => isSampleHomePhoto(url) ? samplePhoto(url, width) : cloudSized(url, width);
const number = value => Number(value).toLocaleString('en-US');

export function ownerPriceText(l) {
  const period = l.purpose === 'buy' ? '' : l.billingPeriod === 'night' ? ' / night' : l.billingPeriod === 'year' ? ' / year' : l.billingPeriod === 'quarter' ? ' / quarter' : ' / month';
  return Number(l.price) > 0 ? `${l.currency || 'LKR'} ${number(l.price)}${period}` : 'Price on request';
}
export function ownerFacts(l) {
  const facts = [];
  if (Number(l.bedrooms) > 0) facts.push(`${l.bedrooms} bed${Number(l.bedrooms) === 1 ? '' : 's'}`);
  if (Number(l.bathrooms) > 0) facts.push(`${l.bathrooms} bath${Number(l.bathrooms) === 1 ? '' : 's'}`);
  if (Number(l.floorArea) > 0) facts.push(`${number(l.floorArea)} ${l.floorUnit || 'sqft'}`);
  if (Number(l.landArea) > 0) facts.push(`${number(l.landArea)} ${l.landUnit || 'perches'}`);
  return facts;
}
/** The same facts with a name for each, for the deed on a homepage slide. */
export function factPairs(l) {
  return [['Bedrooms', Number(l.bedrooms) > 0 ? String(l.bedrooms) : l.apartmentType === 'studio' ? 'Studio' : ''], ['Bathrooms', Number(l.bathrooms) > 0 ? String(l.bathrooms) : ''],
    ['Size', Number(l.floorArea) > 0 ? `${number(l.floorArea)} ${l.floorUnit || 'sqft'}` : ''], ['Land', Number(l.landArea) > 0 ? `${number(l.landArea)} ${l.landUnit || 'perches'}` : '']].filter(([, v]) => v);
}
/** Where slide `i` of `n` sits while slide `at` is in front: 0 in front, -1 left, 1 right, further away is hidden. */
export function slidePlace(i, at, n) {
  const p = ((i - at) % n + n) % n;
  return p > n / 2 || (n > 2 && p === n - 1) ? p - n : p;
}
export function ownerPlace(l, full = false) {
  return placeLine(l.location, full);
}
export function ownerEnquiryUrl(l, kind = 'enquiry') {
  const text = kind === 'video'
    ? `Hi DwellHunt, I would like a video viewing of ${l.title} (ref ${l.reference}). My preferred dates are: `
    : kind === 'viewing'
    ? `Hi DwellHunt, I would like to view ${l.title} (ref ${l.reference}). My preferred dates are: `
    : `Hi DwellHunt, I am interested in ${l.title} (ref ${l.reference}). `;
  return WHATSAPP + encodeURIComponent(text);
}
/** Keeps only well-formed listings from the feed, newest first; our own examples come after every real home. */
export function cleanFeed(body) {
  const list = body && body.ok === true && Array.isArray(body.listings) ? body.listings : [];
  return list.filter(l => l && typeof l.reference === 'string' && /^OL-\d{4}-\d{4}$/.test(l.reference) && typeof l.title === 'string' &&
    Array.isArray(l.photos) && l.photos.some(p => safeImage(p && p.url)))
    .sort((a, b) => isDemoHome(a) - isDemoHome(b) || String(b.publishedAt || '').localeCompare(String(a.publishedAt || ''))).map(asExample);
}
export const isAgentListing = l => !!l && l.listedBy === 'agent';
export function listerLabel(l) { return `Listed by ${(l.contact && l.contact.displayName) || 'Private owner'} · ✓ Verified ${isAgentListing(l) ? 'agent' : 'owner'}`; }
/** Every listing has the enquiry form. Owner listings: DwellHunt screens each enquiry and forwards it to the owner;
 * where the owner offers video viewings, the form shows the owner's free times first. */
export const hasEnquiryForm = l => !!l;
/** The main button on a homepage card. Agent listings name the agent once their public profile has loaded. */
/** Short monthly figure for cards: 1,057,043 → "1.06M", 176,174 → "176K". */
export function shortLkr(n) {
  const v = Math.round(Number(n) || 0);
  if (v >= 1e6) return (Math.round(v / 1e4) / 100).toFixed(2).replace(/\.?0+$/, '') + 'M';
  if (v >= 1e3) return Math.round(v / 1e3) + 'K';
  return String(v);
}
export function cardAction(l, agent) {
  if (isAgentListing(l)) { const first = agent && agent.name ? String(agent.name).trim().split(/\s+/)[0] : ''; return first ? `Message ${first}` : 'Message agent'; }
  return l.purpose === 'buy' && l.videoViewing === true ? 'Enquire or book a video viewing' : 'Enquire';
}
/** The lead the listing enquiry form sends (same shape as the property-page enquiry form). A chosen date makes it a viewing request;
 * a video choice (only on listings whose owner offers video viewings) makes it a video viewing request. On an agent's listing the
 * "I would like to view" tick does, with or without a date, and the buyer may say how soon they hope to find a place (any place, not this one). There the buyer may choose a
 * video call only when the agent offers video viewings (f.agentVideo). */
export const ENQUIRY_TIMELINES = [['now', 'Within a month'], ['1-3', 'In 1 to 3 months'], ['later', 'I’m just starting to look']];
/** A home let by the night: what the agent needs to answer "is it free?". */
export const isStay = l => !!l && l.purpose !== 'buy' && l.rentalType === 'short-stay';
export function stayProblem(l, f) {
  if (!f.checkIn || !f.checkOut || !(Number(f.guests) >= 1)) return 'Please add your check-in date, check-out date and number of guests.';
  if (f.checkOut <= f.checkIn) return 'The check-out date must be after the check-in date.';
  if (Number(l.maxGuests) > 0 && Number(f.guests) > Number(l.maxGuests)) return `This home takes up to ${l.maxGuests} guests.`;
  return '';
}
/** The stay as the first line of the message, so it reaches the agent in the email and the bot as it is. */
export function stayLine(f) {
  const day = iso => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
  const nights = Math.round((Date.parse(f.checkOut) - Date.parse(f.checkIn)) / 864e5), guests = Math.floor(Number(f.guests));
  return `Check-in ${day(f.checkIn)}, check-out ${day(f.checkOut)} (${nights} night${nights === 1 ? '' : 's'}), ${guests} guest${guests === 1 ? '' : 's'}.`;
}
export function agentEnquiryPayload(l, f, at = new Date()) {
  const agentListing = isAgentListing(l), stay = agentListing && isStay(l), view = agentListing && !stay && f.view === true;
  // One of the agent's free times: its Sri Lanka day and time, such as 2026-12-21 and 14:00.
  const slot = agentListing && view && Number.isFinite(Date.parse(f.slot)) ? new Date(Date.parse(f.slot) + 5.5 * 36e5).toISOString() : '';
  const date = slot ? slot.slice(0, 10) : (!agentListing || view) && /^\d{4}-\d{2}-\d{2}$/.test(String(f.date || '')) ? f.date : '';
  const timeline = agentListing && !stay && ENQUIRY_TIMELINES.some(([value]) => value === f.timeline) ? f.timeline : '';
  const video = f.viewing === 'video' && (agentListing ? view && f.agentVideo === true : !!(l && l.videoViewing));
  return { customer_name: f.name.trim(), email: f.email.trim(), phone: phoneWithCode(f.phoneCode, f.phone), enquiry_type: video ? 'video_viewing' : date || view ? 'schedule_tour' : 'general', property: l.title,
    property_id: l.reference, agency_id: '', location: (l.location && l.location.city) || '', budget: '', message: (stay ? stayLine(f) + '\n' : '') + f.message.trim(),
    preferred_date: date, ...(slot ? { preferred_time: slot.slice(11, 16) } : {}), ...(agentListing && f.zone ? { time_zone: f.zone } : {}), timeline, source: 'DwellHunt Website', submittedAt: at.toISOString(), lead_id: 'enq-' + at.getTime(), consent: true, consent_at: at.toISOString(),
    consent_version: 'enquiry-2026-12-listing', marketing_consent: f.marketing === true, ...(f.hiddenBox ? { hidden_box: true } : {}),
    // The split test version this buyer saw, and whether this is our own test browser (experiments.js).
    ...(f.experiment ? { experiment: f.experiment } : {}), ...(f.test ? { test: true } : {}) };
}
/** The form behind "Ask a question instead": only a question, so no viewing and no date go with it. */
export const questionOnly = f => ({ ...f, viewing: 'in-person', view: false, date: '', slot: '' });
/** What to tell a buyer when the security check stopped a form, or '' when something else went wrong. */
export function securityCheckMessage(error, what) {
  if (error.dhCheck === 'cancelled') return `You closed the security check, so your ${what} was not sent. Press the button again when you’re ready.`;
  if (error.dhCheck === 'human' || error.message === 'human') return `The security check didn’t work in this browser, so your ${what} was not sent. Please try again, or open this page in another browser such as Chrome or Safari.`;
  return '';
}
/* Video viewing booking (owner listings that offer video viewings). The owner's free 30-minute times come from the Worker
 * as UTC start times and are shown in the buyer's own time zone, with the Sri Lanka time alongside. */
export { buyerTimeZone };
const fmt = (iso, zone, opts) => { try { return new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...opts }).format(new Date(iso)); } catch { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Colombo', ...opts }).format(new Date(iso)); } };
export const slotDay = (iso, zone) => fmt(iso, zone, { weekday: 'short', day: 'numeric', month: 'short' });
export const slotTime = (iso, zone) => fmt(iso, zone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
/** Free times grouped by the buyer's local day: [{ day, slots: [iso] }]. */
export function groupSlots(slots, zone) {
  const days = [];
  slots.forEach(iso => { const day = slotDay(iso, zone), last = days[days.length - 1]; if (last && last.day === day) last.slots.push(iso); else days.push({ day, slots: [iso] }); });
  return days;
}
export const VR_QUESTIONS = (sale) => [
  ['timeline', sale ? 'When do you plan to buy?' : 'When do you want to move in?', [['now', 'Within a month'], ['1-3', 'In 1-3 months'], ['3-6', 'In 3-6 months'], ['later', 'Later / just looking']]],
  sale ? ['payment', 'How will you pay?', [['cash', 'Cash / own funds'], ['loan-approved', 'Home loan approved'], ['loan-applying', 'Applying for a loan'], ['not-yet', 'Not decided yet']]]
    : ['occupants', 'Who will live there?', [['family', 'A family'], ['couple', 'A couple'], ['single', 'One person'], ['sharing', 'Friends sharing'], ['company', 'A company / staff']]],
  ['budget', 'Does the price fit your budget?', [['yes', 'Yes'], ['close', 'It is close'], ['no', 'It is above my budget']]],
];
/** "+94" and "077 123 4567" become "+94771234567": spaces dropped, and a leading 0 of the local number too. */
export function whatsappNumber(code, number) { return phoneWithCode(code, number); }
/** kind: 'video' (a 30-minute video call) or 'visit' (a 1-hour in-person visit). */
/** One day's times as buttons. For a video call, times in the buyer's night come last, under their own heading; a visit is made here, so it has none. */
export function slotButtons(h, slots, zone, video, button) {
  const { day, night } = video ? dayAndNight(slots, zone) : { day: slots, night: [] };
  return [day.length > 0 && h('div', { key: 'day', className: 'dh-vb-times' }, day.map(button)),
    night.length > 0 && h('div', { key: 'night', className: 'dh-vb-night', role: 'group', 'aria-label': 'Night-time for you' }, h('p', null, 'Night-time for you'), h('div', { className: 'dh-vb-times' }, night.map(button)))];
}
export function videoRequestPayload(l, f, zone, kind = 'video') {
  const sale = l.purpose === 'buy', answers = { timeline: f.timeline, budget: f.budget };
  answers[sale ? 'payment' : 'occupants'] = sale ? f.payment : f.occupants;
  return { reference: l.reference, slot: f.slot, name: f.name.trim(), email: f.email.trim(), whatsapp: whatsappNumber(f.code, f.whatsapp), timezone: zone,
    answers, message: f.message.trim(), rules: f.rules === true, consent: f.consent === true, website: f.website || '', kind: kind === 'visit' ? 'visit' : 'video' };
}
const slotCache = {};
/** { phase: 'loading' | 'ready', slots, visitSlots } for a listing: the owner's free video call and in-person visit times.
 * Empty lists when booking is not open. */
export function useOwnerSlots(React, reference) {
  if (reference === 'PREVIEW') reference = ''; // a listing that is not sent yet has no times
  const none = { slots: [], visitSlots: [] };
  const [state, setState] = React.useState(() => slotCache[reference] ? { phase: 'ready', ...slotCache[reference] } : { phase: reference ? 'loading' : 'ready', ...none });
  React.useEffect(() => {
    const url = (window.DWELLHUNT_VIEWING || {}).ownerSlotsUrl;
    if (!reference || slotCache[reference]) return undefined;
    if (!url) { setState({ phase: 'ready', ...none }); return undefined; }
    let live = true;
    const future = list => Array.isArray(list) ? list.filter(s => typeof s === 'string' && Date.parse(s) > Date.now()) : [];
    fetch(url + '?ref=' + encodeURIComponent(reference), { headers: { Accept: 'application/json' } })
      .then(r => r.ok ? r.json() : none).catch(() => none)
      .then(body => { const times = { slots: future(body.slots), visitSlots: future(body.visitSlots) };
        slotCache[reference] = times; if (live) setState({ phase: 'ready', ...times }); });
    return () => { live = false; };
  }, [reference]);
  return state;
}
const VR_ERRORS = { SLOT_TAKEN: 'Sorry, that time was just taken. Please pick another time.', ALREADY_REQUESTED: 'You have already asked for this kind of viewing of this home. Check your email for the details.',
  TOO_MANY_REQUESTS: 'You have several open viewing requests. Please wait for an answer before asking for more.', NOT_OPEN: 'Viewings are not open for this home right now. Please send an enquiry instead.',
  LISTING_NOT_AVAILABLE: 'Viewings are not open for this home right now. Please send an enquiry instead.', HUMAN_VERIFICATION_REQUIRED: 'The security check did not complete. Please try again.' };

export function createVideoBooking(React) {
  const h = React.createElement;
  const PhoneField = createPhoneField(React);
  /** kind 'video' books a 30-minute video call; kind 'visit' a 1-hour in-person visit. */
  return function VideoBooking({ listing: l, slots, onBack, kind = 'video' }) {
    const sale = l.purpose === 'buy', zone = buyerTimeZone(), colombo = zone === 'Asia/Colombo', visit = kind === 'visit';
    const days = React.useMemo(() => groupSlots(slots, zone), [slots, zone]);
    const [picked, setDay] = React.useState(-1), day = picked < 0 ? visit ? 0 : firstGoodDay(days, zone) : picked;
    const [f, setF] = React.useState({ slot: '', name: '', email: '', country: 'LK', code: '+94', whatsapp: '', timeline: '', payment: '', occupants: '', budget: '', message: '', rules: false, consent: false });
    const [state, setState] = React.useState({ phase: 'idle', message: '' });
    const set = key => event => setF(old => ({ ...old, [key]: key === 'rules' || key === 'consent' ? event.target.checked : event.target.value }));
    const when = iso => `${slotDay(iso, zone)}, ${slotTime(iso, zone)}${colombo ? '' : ` your time (${slotTime(iso, 'Asia/Colombo')} in Sri Lanka)`}`;
    const submit = async event => {
      event.preventDefault();
      const questions = VR_QUESTIONS(sale);
      if (!f.slot) { setState({ phase: 'error', message: 'Please choose a time.' }); return; }
      if (!f.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) || whatsappNumber(f.code, f.whatsapp).replace(/\D/g, '').length < 8) { setState({ phase: 'error', message: 'Please add your name, email and WhatsApp number.' }); return; }
      if (questions.some(([key]) => !f[key])) { setState({ phase: 'error', message: 'Please answer the three short questions.' }); return; }
      if (!f.rules || !f.consent) { setState({ phase: 'error', message: 'Please tick both boxes at the end.' }); return; }
      const url = (window.DWELLHUNT_VIEWING || {}).viewingRequestUrl;
      if (!url) { setState({ phase: 'error', message: VR_ERRORS.NOT_OPEN }); return; }
      setState({ phase: 'sending', message: '' });
      try {
        const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(videoRequestPayload(l, f, zone, kind)) });
        const body = await response.json().catch(() => ({}));
        if (!response.ok || body.ok !== true) { if (body.code === 'SLOT_TAKEN') delete slotCache[l.reference]; throw new Error(body.code || 'send'); }
        setState({ phase: 'done', message: '' });
      } catch (error) { setState({ phase: 'error', message: securityCheckMessage(error, 'request') || VR_ERRORS[error.message] || 'Your request could not be sent. Please try again, or send an enquiry instead.' }); }
    };
    if (state.phase === 'done') return h('div', { className: 'dh-ol-enquiry dh-ol-enquiry-done dh-confirm-done', role: 'status' },
      h('strong', null, visit ? 'Visit requested' : 'Video viewing requested'),
      h('p', null, visit ? `You asked to visit on ${when(f.slot)}. The owner will answer within 12 hours. If they accept, we will email you the address and directions. We’ve emailed you a confirmation. Our emails come from contact@dwellhunt.lk. Can’t find one? Please look in Promotions, Updates and Spam.`
        : `You asked for ${when(f.slot)}. The owner will answer within 12 hours, and we will email you the video call link if they accept. We’ve emailed you a confirmation. Our emails come from contact@dwellhunt.lk. Can’t find one? Please look in Promotions, Updates and Spam.`));
    const current = days[Math.min(day, days.length - 1)];
    return h('form', { className: 'dh-ol-enquiry dh-vb', onSubmit: submit, noValidate: true, 'aria-labelledby': 'dh-vb-title' },
      h('h3', { id: 'dh-vb-title' }, visit ? 'Book an in-person visit' : 'Book a video viewing'),
      h('p', { className: 'dh-ol-enquiry-note' }, visit ? 'The owner shows you the home in person. Each visit is 1 hour. Pick a time, answer three short questions, and the owner confirms within 12 hours. We email you the address once they accept.'
        : 'The owner shows you the home on a 30-minute video call. Pick a time, answer three short questions, and the owner confirms within 12 hours. After the call you can book an in-person visit.'),
      h('p', { className: 'dh-vb-zone' }, colombo ? 'Times are Sri Lanka time.' : `Times are shown in your time zone (${zone}).`),
      h('div', { className: 'dh-vb-days', role: 'tablist', 'aria-label': 'Day' }, days.map((d, n) => h('button', { key: d.day, type: 'button', role: 'tab',
        'aria-selected': n === day ? 'true' : 'false', className: 'dh-vb-day', onClick: () => setDay(n) }, d.day))),
      current && slotButtons(h, current.slots, zone, !visit, iso => h('button', { key: iso, type: 'button', className: 'dh-vb-time',
        'aria-pressed': f.slot === iso ? 'true' : 'false', title: colombo ? '' : `${slotTime(iso, 'Asia/Colombo')} in Sri Lanka`, onClick: () => setF(old => ({ ...old, slot: iso })) }, slotTime(iso, zone))),
      f.slot && h('p', { className: 'dh-vb-picked', role: 'status' }, '✓ ', when(f.slot)),
      h('div', { className: 'dh-ol-enquiry-row' },
        h('label', null, 'Your name', h('input', { value: f.name, onChange: set('name'), autoComplete: 'name', required: true })),
        h('label', null, 'Email', h('input', { type: 'email', value: f.email, onChange: set('email'), autoComplete: 'email', required: true }))),
      h(PhoneField, { id: 'dh-vb-phone', label: 'WhatsApp number', value: { country: f.country, code: f.code, number: f.whatsapp },
        onChange: v => setF(old => ({ ...old, country: v.country, code: v.code, whatsapp: v.number })) }),
      VR_QUESTIONS(sale).map(([key, legend, options]) => h('fieldset', { key, className: 'dh-ol-enquiry-viewing dh-vb-q' }, h('legend', null, legend),
        options.map(([value, label]) => h('label', { key: value }, h('input', { type: 'radio', name: 'dh-vb-' + key, value, checked: f[key] === value, onChange: set(key) }), h('span', null, label))))),
      h('label', null, 'Anything the owner should know? (optional)', h('textarea', { rows: 2, value: f.message, onChange: set('message'), maxLength: 600 })),
      h('label', { className: 'dh-ol-enquiry-consent' }, h('input', { type: 'checkbox', checked: f.rules, onChange: set('rules') }),
        h('span', null, visit ? 'I understand DwellHunt never asks for an advance, deposit or holding fee at a visit or before a lawyer checks the deed, and I will not pay anything at the visit.'
          : 'I will keep my camera on and will not record the call. I understand DwellHunt never asks for an advance or deposit before I (or someone I trust) visit in person and a lawyer checks the deed.')),
      h('label', { className: 'dh-ol-enquiry-consent' }, h('input', { type: 'checkbox', checked: f.consent, onChange: set('consent') }),
        h('span', null, 'I agree that DwellHunt may use these details to arrange the viewing. The owner sees my first name and answers, not my phone or email.')),
      h('div', { className: 'dh-ol-enquiry-foot' },
        state.message && h('p', { className: 'dh-ol-enquiry-error dh-confirm is-error', role: 'alert' }, state.message),
        h('button', { type: 'submit', className: 'dh-button', disabled: state.phase === 'sending' }, state.phase === 'sending' ? 'Sending…' : 'Request this time')),
      onBack && h('button', { type: 'button', className: 'dh-text-button dh-vb-back', onClick: onBack }, 'None of these times work? Suggest another day'));
  };
}

export function referenceFromHash(hash) {
  const match = /^#owner-listing=(OL-\d{4}-\d{4}|SAMPLE-\d{2}|PREVIEW)$/.exec(decodeURIComponent(String(hash || '')));
  return match ? match[1] : '';
}

let feedPromise = null;
function loadFeed() {
  const url = (window.DWELLHUNT_VIEWING || {}).ownerListingsFeedUrl;
  if (!url) return Promise.resolve([]);
  feedPromise ||= fetch(url, { headers: { Accept: 'application/json' } }).then(r => { if (!r.ok) throw new Error('feed'); return r.json(); }).then(data => { experiments.set(data && data.experiment); return cleanFeed(data); }).catch(() => { feedPromise = null; return []; });
  return feedPromise;
}

/** Every home the site shows: real ones first, then the samples, all in the same shape. */
export const loadHomes = () => loadFeed().then(list => [...list, ...SAMPLE_HOMES]);
/** The homes that match a search from the top of the homepage or an area. No purpose means both sale and rent. */
export function searchResults(list, search) {
  if (!search) return list;
  const rows = list.map(l => ({ l, id: l.reference, purpose: l.purpose, category: l.category, bedrooms: l.bedrooms || 0, currency: l.currency || 'LKR', billingPeriod: l.billingPeriod,
    price: Number(l.price) > 0 ? Number(l.price) : null, title: l.title, city: (l.location || {}).city, district: (l.location || {}).district, address: [(l.location || {}).building, (l.location || {}).address].filter(Boolean).join(', ') }));
  const base = { category: 'all', location: '', bedrooms: 'any', minPrice: '', maxPrice: '', ...search };
  const found = new Set((search.purpose ? [search.purpose] : ['buy', 'rent']).flatMap(purpose => filterHomeListings(rows, { ...base, purpose })).map(r => r.l));
  return list.filter(l => found.has(l));
}

/** Whether one home fits one part of a search, by the same rules as the search itself. */
export const fitsSearch = (l, part) => searchResults([l], part).length === 1;

/** Hearted owner and agent listings, kept on this browser only (the older Explore pages keep their own list). */
export const SAVED_LISTINGS_KEY = 'dwellhunt_saved_listings';
export function loadSavedListings(storage) {
  try { const list = JSON.parse(storage.getItem(SAVED_LISTINGS_KEY) || '[]'); return Array.isArray(list) ? list.filter(x => typeof x === 'string').slice(0, 200) : []; }
  catch { return []; }
}
export const toggleSavedListing = (list, reference) => list.includes(reference) ? list.filter(x => x !== reference) : [...list, reference];
/** One saved list shared by the top-bar heart and the listing cards: changes are announced with a window event. */
const SAVED_EVENT = 'dh-saved-listings';
export const OPEN_SAVED_EVENT = 'dh-open-saved';
/** Buy / Rent in the top bar: filter the real listings and scroll to them. */
const PURPOSE_EVENT = 'dh-listings-purpose';
let pendingPurpose = '';
let pendingSearch = null;
/** Search from the hero or an area tile: narrows the listings and scrolls to them. */
export function searchHomes(search) {
  pendingPurpose = search.purpose || ''; pendingSearch = search;
  window.dispatchEvent(new Event(PURPOSE_EVENT));
  scrollToSection('dh-owner-listings');
}
export function showListings(purpose) {
  pendingSearch = null;
  pendingPurpose = purpose === 'buy' || purpose === 'rent' ? purpose : '';
  window.dispatchEvent(new Event(PURPOSE_EVENT));
  scrollToSection('dh-owner-listings');
}
/** Scrolls to a homepage section, waiting up to 5 seconds for it to appear (after switching page or while loading). */
export function scrollToSection(id) {
  let tries = 0;
  const go = () => { const el = document.getElementById(id); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); else if (tries++ < 25) setTimeout(go, 200); };
  go();
}
/** Opens the Saved homes panel, also when the listings are still loading. */
let pendingOpenSaved = false;
export function openSaved() { pendingOpenSaved = true; window.dispatchEvent(new Event(OPEN_SAVED_EVENT)); }
export const listingsFor = (list, purpose) => purpose ? list.filter(l => l.purpose === purpose) : list;
function readSaved() { try { return loadSavedListings(localStorage); } catch { return []; } }
function writeSaved(list) {
  try { localStorage.setItem(SAVED_LISTINGS_KEY, JSON.stringify(list)); } catch { /* private mode: saved for this visit only */ }
  memorySaved = list; window.dispatchEvent(new Event(SAVED_EVENT));
}
let memorySaved = null;
export function useSavedListings(React) {
  const [saved, setSaved] = React.useState(() => memorySaved || readSaved());
  React.useEffect(() => {
    const sync = () => setSaved(memorySaved || readSaved());
    window.addEventListener(SAVED_EVENT, sync); window.addEventListener('storage', sync);
    return () => { window.removeEventListener(SAVED_EVENT, sync); window.removeEventListener('storage', sync); };
  }, []);
  return [saved, change => writeSaved(typeof change === 'function' ? change(memorySaved || readSaved()) : change)];
}
/** The top-bar heart: shown once something is saved; opens the Saved homes panel. */
export function createSavedButton(React) {
  const h = React.createElement;
  return function SavedButton({ onOpen } = {}) {
    const [saved] = useSavedListings(React);
    const [pop, setPop] = React.useState(false);
    const count = React.useRef(saved.length);
    React.useEffect(() => {
      if (saved.length > count.current) { setPop(true); const t = setTimeout(() => setPop(false), 450); count.current = saved.length; return () => clearTimeout(t); }
      count.current = saved.length; return undefined;
    }, [saved.length]);
    if (!saved.length) return null;
    return h('button', { type: 'button', className: 'dh-saved-top' + (pop ? ' is-pop' : ''), 'aria-label': `Saved homes (${saved.length})`, title: 'Saved homes',
      onClick: () => (onOpen ? onOpen() : openSaved()) }, h('span', { 'aria-hidden': 'true' }, '♥'), h('b', null, String(saved.length)));
  };
}
/** Same rule as the booking form: video viewings are offered on owner listings that switched them on. */
export const offersVideo = l => !!l && !isAgentListing(l) && l.videoViewing === true;

export function createOwnerFeed(React) {
  const h = React.createElement;
  const PhoneField = createPhoneField(React);
  /** Enquiry form for agent listings. lead-turnstile.js adds the human check when this posts to leadUrl. */
  const VideoBooking = createVideoBooking(React);
  function AgentEnquiry({ listing: l }) {
    const owner = !isAgentListing(l);
    const agency = (l.contact && l.contact.displayName) || (owner ? 'the owner' : 'the agent');
    // Agent listings show who the buyer is writing to. The number is present only if the agent switched it on.
    const [person, setPerson] = React.useState((!owner && l.agentContact) || null);
    React.useEffect(() => {
      if (owner || !l.agentId) return;
      let live = true;
      loadAgent(l.agentId).then(a => { if (live && a) setPerson(a); });
      return () => { live = false; };
    }, [l.agentId, owner]);
    const personName = (person && person.name) || agency, first = String(personName).split(/\s+/)[0];
    const agentCard = !owner && person && h('div', { className: 'dh-agent-card-mini' },
      h('span', { className: 'dh-agent-card-photo', 'aria-hidden': 'true' }, /^https:\/\/res\.cloudinary\.com\//.test(person.logo || '') ? h('img', { src: person.logo, alt: '' }) : initials(personName)),
      h('span', null, h('strong', null, personName), h('small', null, (person.agency || agency) && (person.agency || agency) !== personName ? `Agent at ${person.agency || agency}` : 'Independent agent'),
        h('button', { type: 'button', className: 'dh-ap-link', onClick: () => { location.hash = 'agent=' + l.agentId; } }, 'View profile')));
    const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
    const stay = !owner && isStay(l), video = owner && l.videoViewing === true, times = useOwnerSlots(React, video || (!owner && !stay) ? l.reference : ''),
      // An agent who shares free times has said there how they show homes; otherwise their profile says whether they offer video calls.
      shared = !owner && times.slots.length + times.visitSlots.length > 0, agentVideo = !owner && (shared ? times.slots.length > 0 : !!person && person.videoViewings === true), agentVisit = !shared || times.visitSlots.length > 0;
    const [f, setF] = React.useState({ name: '', email: '', phoneCountry: 'LK', phoneCode: '+94', phone: '', date: '', slot: '', view: false, timeline: '', zone: buyerTimeZone(), viewing: video ? 'video' : 'in-person', consent: false, marketing: false, checkIn: '', checkOut: '', guests: '',
      message: stay ? `Hello, I would like to stay at "${l.title}". Is it free on these dates?` : l.purpose !== 'buy' ? `Hello, I'm interested in renting "${l.title}". Is it still available?` : `Hello, I'm interested in "${l.title}". Please send me more details.` });
    const [state, setState] = React.useState({ phase: 'idle', message: '' }), [day, setDay] = React.useState(-1), [zoneOpen, setZoneOpen] = React.useState(false);
    const honeypot = React.useRef(null);
    // Split test "view-question", on agents' listings only: B asks a clear question where A (and everyone when no test runs) has the tick box.
    const [test] = React.useState(() => owner || stay || l.preview ? null : experiments.get('view-question')), viewQuestion = React.useRef(null);
    React.useEffect(() => test ? whenSeen(viewQuestion.current, () => experiments.seen(test)) : undefined, []);
    // A listing with video viewings shows the owner's free times first; "Ask a question instead" and "None of these times work?"
    // come back to this form. There is no direct in-person option: visits are booked only after a video call (feedback page).
    // 'pick' = the owner's free times, 'ask' = only a question, 'other' = no time suits, so the buyer may suggest a day.
    const [mode, setMode] = React.useState('pick'), hasTimes = video && times.slots.length > 0, asking = hasTimes && mode === 'ask', suggesting = hasTimes && mode === 'other';
    const set = key => event => { setF(old => ({ ...old, [key]: key === 'consent' || key === 'marketing' || key === 'view' ? event.target.checked : event.target.value })); };
    if (hasTimes && mode === 'pick' && state.phase !== 'done') return h('div', null,
      h('button', { type: 'button', className: 'dh-text-button dh-vb-back', onClick: () => setMode('ask') }, '← Ask a question instead'),
      h(VideoBooking, { listing: l, slots: times.slots, onBack: () => setMode('other') }));
    const how = agentVideo && (f.viewing === 'video' || !agentVisit) ? 'video' : 'in-person', byVideo = agentVideo && f.view && how === 'video';
    // The agent's own free times, when shared. A buyer none of them suits may name a day instead.
    const free = shared ? (how === 'video' ? times.slots : times.visitSlots) : [], choosing = shared && f.view && mode === 'pick', slot = choosing && free.includes(f.slot) ? f.slot : '';
    const zone = owner ? buyerTimeZone() : f.zone, colombo = sameTime(Date.now(), zone), freeByDay = groupSlots(free, zone), dayAt = Math.min(day < 0 ? how === 'video' ? firstGoodDay(freeByDay, zone) : 0 : day, freeByDay.length - 1);
    const time = (iso, tz) => fmt(iso, tz, { hour: 'numeric', minute: '2-digit', hour12: true }), when = iso => `${slotDay(iso, zone)}, ${time(iso, zone)}${colombo ? '' : ` your time (${time(iso, 'Asia/Colombo')} in Sri Lanka)`}`;
    const submit = async event => {
      event.preventDefault();
      if (!f.name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim()) || !f.consent) { setState({ phase: 'error', message: 'Please add your name and email, and tick the consent box.' }); return; }
      const problem = stay ? stayProblem(l, f) : '';
      if (problem) { setState({ phase: 'error', message: problem }); return; }
      const url = (window.DWELLHUNT_VIEWING || {}).leadUrl;
      if (!url) { setState({ phase: 'error', message: 'Enquiries are being set up. Please use WhatsApp for now.' }); return; }
      let sent = [];
      try { sent = JSON.parse(localStorage.getItem('dwellhunt_enquiry_times') || '[]').filter(t => typeof t === 'number' && Date.now() - t < 6e5); } catch { /* no storage */ }
      if (sent.length >= 5) { setState({ phase: 'error', message: 'You have sent several enquiries in a few minutes. Please wait a little and try again.' }); return; }
      try { localStorage.setItem('dwellhunt_enquiry_times', JSON.stringify([...sent, Date.now()])); } catch { /* no storage */ }
      experiments.seen(test);
      setState({ phase: 'sending', message: '' });
      try {
        const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(agentEnquiryPayload(l, { ...(asking ? questionOnly(f) : f), ...(owner ? {} : { viewing: how, slot, date: choosing ? '' : f.date }), agentVideo, hiddenBox: !!(honeypot.current && honeypot.current.value), experiment: test, test: experiments.isTest() })) });
        if (!response.ok) throw new Error(response.status === 503 ? 'busy' : response.status === 403 ? 'human' : 'send');
        // A second message about the same home gets no second email.
        const result = await response.json().catch(() => ({}));
        setState({ phase: 'done', message: '', mailed: !(result.duplicate || result.status === 'follow-up') });
      } catch (error) { setState({ phase: 'error', message: securityCheckMessage(error, suggesting ? 'request' : 'enquiry') || (error.message === 'busy' ? `DwellHunt is busy for a moment, so your ${suggesting ? 'request' : 'enquiry'} was not sent. Please press ${suggesting ? 'Send my request' : 'Send enquiry'} again.` : `Your ${suggesting ? 'request' : 'enquiry'} could not be sent. Please try again, or use WhatsApp.`) }); }
    };
    const mail = state.mailed ? 'A confirmation email is on its way. Our emails come from contact@dwellhunt.lk. Can’t find one? Please look in Promotions, Updates and Spam.' : 'We have added this to your earlier enquiry.';
    if (state.phase === 'done') return h('div', { className: 'dh-ol-enquiry dh-ol-enquiry-done dh-confirm-done', role: 'status' },
      h('strong', null, suggesting ? 'Request sent' : 'Enquiry sent'), h('p', null, owner
        ? suggesting ? 'DwellHunt will ask the owner about another time, then contact you. ' + mail
          : 'DwellHunt will check your enquiry and ask the owner if it’s still available, then contact you. ' + mail
        : slot ? `You asked for ${when(slot)}. It is not booked yet: ${personName} will contact you to confirm. ` + mail
        : byVideo ? `${personName} will contact you to agree a time for the video call. ` + mail
          : `${personName} will contact you soon. ` + mail));
    return h('form', { className: 'dh-ol-enquiry', onSubmit: submit, noValidate: true, 'aria-labelledby': 'dh-ol-enquiry-title' },
      hasTimes && h('button', { type: 'button', className: 'dh-text-button dh-vb-back', onClick: () => setMode('pick') }, suggesting ? '← Back to the free times' : '← Book a video viewing instead'),
      agentCard,
      h('h3', { id: 'dh-ol-enquiry-title' }, owner ? (asking ? 'Ask a question about this home' : suggesting ? 'Suggest another day for a video viewing' : 'Send an enquiry about this home') : `Send an enquiry to ${person && person.name ? person.name : agency}`),
      h('div', { className: 'dh-ol-enquiry-row' },
        h('label', null, 'Your name', h('input', { value: f.name, onChange: set('name'), autoComplete: 'name', required: true })),
        h('label', null, 'Email', h('input', { type: 'email', value: f.email, onChange: set('email'), autoComplete: 'email', required: true }))),
      h(PhoneField, { id: 'dh-ol-phone', label: 'Phone / WhatsApp', optional: true, value: { country: f.phoneCountry, code: f.phoneCode, number: f.phone },
        onChange: v => setF(old => ({ ...old, phoneCountry: v.country, phoneCode: v.code, phone: v.number })) }),
      stay && h('div', { className: 'dh-ol-enquiry-row' },
        h('label', null, 'Check-in', h('input', { type: 'date', min: today, value: f.checkIn, onChange: set('checkIn'), required: true })),
        h('label', null, 'Check-out', h('input', { type: 'date', min: f.checkIn || today, value: f.checkOut, onChange: set('checkOut'), required: true }))),
      stay && h('label', null, Number(l.maxGuests) > 0 ? `Guests (up to ${l.maxGuests})` : 'Guests', h('input', { type: 'number', inputMode: 'numeric', min: 1, max: Number(l.maxGuests) > 0 ? l.maxGuests : undefined, value: f.guests, onChange: set('guests'), required: true })),
      // No date picker beside the owner's free times: it is only for a buyer none of them suits, or when there are none.
      owner && !asking && h('label', null, hasTimes ? 'Which day suits you? (optional)' : video ? 'Preferred video call date (optional)' : 'Preferred viewing date (optional)',
        h('input', { type: 'date', min: today, value: f.date, onChange: set('date') })),
      // Optional, and only for agents' listings: they decide how soon the agent should reply.
      !owner && test && test.variant === 'B' && h('fieldset', { ref: viewQuestion, className: 'dh-ol-enquiry-viewing dh-ol-enquiry-how' }, h('legend', null, 'Would you like to view this home?'),
        [[true, agentVideo ? 'Yes, in person or by video call' : 'Yes, I would like to view it'], [false, 'Not yet, I have a question']].map(([value, label]) => h('label', { key: label },
          h('input', { type: 'radio', name: 'dh-ol-view', checked: f.view === value && (value || !!f.viewAnswered), onChange: () => setF(old => ({ ...old, view: value, viewAnswered: true })) }), h('span', null, label)))),
      !owner && !stay && !(test && test.variant === 'B') && h('label', { ref: viewQuestion, className: 'dh-ol-enquiry-consent dh-ol-enquiry-view' }, h('input', { type: 'checkbox', checked: f.view, onChange: set('view') }), h('span', null, agentVideo && agentVisit ? 'I would like to view this home, in person or by video call' : 'I would like to view this home',
        shared && !f.view && h('small', { className: 'dh-vb-next' }, `Next free time: ${when(nextGoodTime([...times.slots, ...times.visitSlots], zone))}`))),
      agentVideo && agentVisit && f.view && h('fieldset', { className: 'dh-ol-enquiry-viewing dh-ol-enquiry-how' }, h('legend', null, 'How would you like to view it?'),
        [['in-person', 'Visit in person'], ['video', 'Video call']].map(([value, label]) => h('label', { key: value },
          h('input', { type: 'radio', name: 'dh-ol-how', value, checked: f.viewing === value, onChange: set('viewing') }), h('span', null, label)))),
      // Found from the device, so there is nothing to fill in; it goes with the enquiry so the agent does not call at night.
      !owner && h('div', { className: 'dh-ol-zone' }, zoneOpen
        ? h('label', null, 'Your time zone', h('select', { value: f.zone, autoFocus: true, onChange: e => { setF(old => ({ ...old, zone: e.target.value })); setDay(-1); } },
          zoneChoices(f.zone).map(([group, list]) => h('optgroup', { key: group, label: group }, list.map(([value, label]) => h('option', { key: value, value }, label))))))
        : h('p', null, 'Your time zone: ', h('strong', null, `${placeName(f.zone)}, ${(localTime(Date.now(), f.zone) || localTime(Date.now(), 'Asia/Colombo')).time} now`), ' ', h('button', { type: 'button', className: 'dh-text-button', 'aria-label': 'Change your time zone', onClick: () => setZoneOpen(true) }, 'Change'))),
      byVideo && h('p', { className: 'dh-ol-enquiry-note' }, `${first} will agree a time with you, then show you the home live, on WhatsApp or a meeting link.${f.phone.trim() ? '' : ' Adding your WhatsApp number above makes this easier.'}`),
      choosing && h('div', { className: 'dh-vb dh-vb-agent', role: 'group', 'aria-labelledby': 'dh-vb-agent' }, h('strong', { id: 'dh-vb-agent' }, `${first}’s free times for ${how === 'video' ? 'a video call' : 'a visit'}`),
        h('p', { className: 'dh-vb-zone' }, colombo ? 'Times are Sri Lanka time.' : `Times are shown in ${placeName(zone)} time.`),
        h('div', { className: 'dh-vb-days', role: 'group', 'aria-label': 'Day' }, freeByDay.map((d, n) => h('button', { key: d.day, type: 'button', 'aria-selected': n === dayAt ? 'true' : 'false', 'aria-pressed': n === dayAt, className: 'dh-vb-day', onClick: () => setDay(n) }, d.day))),
        slotButtons(h, freeByDay[dayAt].slots, zone, how === 'video', iso => h('button', { key: iso, type: 'button', className: 'dh-vb-time', 'aria-pressed': f.slot === iso ? 'true' : 'false', onClick: () => setF(old => ({ ...old, slot: old.slot === iso ? '' : iso })) }, time(iso, zone))),
        slot && h('p', { className: 'dh-vb-picked', role: 'status' }, '✓ ', when(slot)),
        h('p', { className: 'dh-ol-enquiry-note' }, `Not booked yet: ${first} confirms the time with you.`),
        h('button', { type: 'button', className: 'dh-text-button', onClick: () => setMode('other') }, 'None of these times work?')),
      !owner && !stay && h('div', { className: 'dh-ol-enquiry-row' },
        f.view && !choosing && h('label', null, byVideo ? 'Preferred call date (optional)' : 'Preferred date (optional)', h('input', { type: 'date', min: today, value: f.date, onChange: set('date') }),
          shared && h('button', { type: 'button', className: 'dh-text-button', onClick: () => setMode('pick') }, '← Back to the free times')),
        h('label', null, l.purpose === 'buy' ? 'How soon are you hoping to find a home? (optional)' : 'When would you like to move in? (optional)',
          h('select', { value: f.timeline, onChange: set('timeline') }, h('option', { value: '' }, 'Choose if you like'),
            ENQUIRY_TIMELINES.map(([value, label]) => h('option', { key: value, value }, label))))),
      video && !asking && h('p', { className: 'dh-ol-enquiry-note' }, 'Viewings start with a video call: the owner walks you through the home on Google Meet. After the call you can book an in-person visit. DwellHunt agrees the time with the owner and emails you the link.'),
      h('label', null, 'Message', h('textarea', { rows: 3, value: f.message, onChange: set('message') })),
      h('label', { className: 'dh-ol-enquiry-consent' }, h('input', { type: 'checkbox', checked: f.marketing, onChange: set('marketing') }),
        h('span', null, 'Also email or WhatsApp me about other properties and DwellHunt updates. Optional; you can stop this at any time.')),
      h('p', { className: 'dh-ol-enquiry-note' }, 'You can withdraw consent at any time. ', h('a', { href: './privacy.html', target: '_blank', rel: 'noopener' }, 'Privacy policy')),
      h('div', { className: 'dh-hp', 'aria-hidden': 'true' }, h('label', null, 'Leave empty', h('input', { ref: honeypot, type: 'text', tabIndex: -1, autoComplete: 'off', defaultValue: '' }))),
      // Pinned to the bottom of the contact panel on computers, so the consent box and the button are always in view.
      h('div', { className: 'dh-ol-enquiry-foot' },
        h('label', { className: 'dh-ol-enquiry-consent' }, h('input', { type: 'checkbox', checked: f.consent, onChange: set('consent') }),
          h('span', null, owner ? 'I agree that DwellHunt may use these details to reply. DwellHunt shares my first name and message with the owner, not my phone or email.'
            : `I agree that DwellHunt and ${agency} may use these details to reply to this enquiry.`)),
        state.message && h('p', { className: 'dh-ol-enquiry-error dh-confirm is-error', role: 'alert' }, state.message),
        h('button', { type: 'submit', className: 'dh-button dh-enquiry-button', disabled: state.phase === 'sending' }, state.phase === 'sending' ? 'Sending…' : suggesting ? 'Send my request' : 'Send enquiry')));
  }
  const useSlots = reference => useOwnerSlots(React, reference);
  const ListingPage = createListingPage(React, { AgentEnquiry, VideoBooking, useSlots, hasEnquiryForm, loadAgent, dwellhuntPhone: DWELLHUNT_PHONE, CATEGORY, safeImage, ownerPriceText, ownerPlace, ownerFacts, ownerEnquiryUrl, isAgentListing, sized, deedFrame, deedSeal, riseWhenSeen });

  // One quiet trust line for every card: the same small green ticks for agents and owners (panel review, 18 Dec 2026).
  const chipSvg = (...paths) => h('svg', { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
    ...paths.map((d, i) => h('path', { key: i, d })));
  const CHIP_ICON = { video: chipSvg('M15 10l5-3v10l-5-3', 'M3 7h12v10H3z'), camera: chipSvg('M4 8h3l2-3h6l2 3h3v11H4z', 'M12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z') };
  const HOUSE_ICON = h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round', strokeLinejoin: 'round' },
    h('path', { d: 'M3 11l9-7 9 7' }), h('path', { d: 'M5 10v10h14V10' }), h('path', { d: 'M10 20v-6h4v6' }));

  /** Saved homes, opened from the top-bar heart. */
  function SavedPanel({ items, onClose, onOpen, onRemove }) {
    const closeRef = React.useRef(null);
    React.useEffect(() => {
      const back = document.activeElement; closeRef.current && closeRef.current.focus();
      const esc = e => { if (e.key === 'Escape') onClose(); };
      document.addEventListener('keydown', esc); return () => { document.removeEventListener('keydown', esc); back && back.focus && back.focus(); };
    }, []);
    return h('div', { className: 'dh-saved-backdrop', onClick: e => { if (e.target === e.currentTarget) onClose(); } },
      h('aside', { className: 'dh-saved-panel', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dh-saved-title' },
        h('div', { className: 'dh-saved-head' }, h('h2', { id: 'dh-saved-title' }, '♥ Saved homes'),
          h('button', { type: 'button', className: 'dh-saved-close', ref: closeRef, onClick: onClose, 'aria-label': 'Close saved homes' }, '✕')),
        items.length ? h('ul', { className: 'dh-saved-list' }, items.map(l => h('li', { key: l.reference },
          h('button', { type: 'button', className: 'dh-saved-item', onClick: () => onOpen(l.reference) },
            h('img', { src: sized(safeImage(l.photos[0].url), 240), alt: '', loading: 'lazy', width: 96, height: 72 }),
            h('span', null, h('strong', null, ownerPriceText(l)), h('span', null, l.title), h('small', null, ownerPlace(l)))),
          h('button', { type: 'button', className: 'dh-saved-remove', onClick: () => onRemove(l.reference), 'aria-label': 'Remove ' + l.title + ' from saved' }, '✕'))))
          : h('p', { className: 'dh-saved-empty' }, 'Nothing saved yet. Tap ♡ on any home to keep it here.'),
        h('p', { className: 'dh-saved-note' }, 'Saved on this phone or computer only.')));
  }
  // When nothing on the "All homes" page fits: the homes that fit the most of the sentence, for the same kind of deal.
  const closest = (list, q) => { const same = list.filter(l => (l.purpose === 'buy' ? 'buy' : isStay(l) ? 'stay' : 'rent') === q.deal), near = closestHomes(same, { location: q.place.slice(2), category: q.type, bedrooms: q.beds ? String(q.beds) : 'any' }, fitsSearch, 3); return near.length ? near : same.slice(0, 3); };
  const AllHomes = createAllHomes(React, { sized, safeImage, ownerPriceText, ownerPlace, ownerFacts, isAgentListing, offersVideo, closest });
  return function OwnerFeed() {
    const [preview] = React.useState(() => buyerPreview()); // the seller's own unsent home, inside the listing form
    const [listings, setListings] = React.useState(preview ? [preview] : []);
    React.useEffect(() => { if (preview) holdPreview(); }, []);
    const [open, setOpen] = React.useState(() => referenceFromHash(location.hash));
    const [all, setAll] = React.useState(() => queryFromHash(location.hash)), fromAll = React.useRef(false); // the "All homes" page, and a home opened from it
    const [toContact, setToContact] = React.useState(false);
    const [saved, setSaved] = useSavedListings(React);
    const [savedOnly, setSavedOnly] = React.useState(false);
    const [panel, setPanel] = React.useState(() => { const v = pendingOpenSaved; pendingOpenSaved = false; return v; });
    const [purpose, setPurpose] = React.useState(pendingPurpose);
    const [search, setSearch] = React.useState(pendingSearch);
    React.useEffect(() => { const pick = () => { setPurpose(pendingPurpose); setSearch(pendingSearch); setSavedOnly(false); }; window.addEventListener(PURPOSE_EVENT, pick); return () => window.removeEventListener(PURPOSE_EVENT, pick); }, []);
    React.useEffect(() => { const openPanel = () => { pendingOpenSaved = false; setPanel(true); }; window.addEventListener(OPEN_SAVED_EVENT, openPanel); return () => window.removeEventListener(OPEN_SAVED_EVENT, openPanel); }, []);
    // Listings that have ended drop out of the saved list once the live feed has loaded.
    React.useEffect(() => { if (listings.some(l => !l.sample && !l.preview) && saved.some(ref => !listings.some(l => l.reference === ref))) setSaved(saved.filter(ref => listings.some(l => l.reference === ref))); }, [listings, saved]);
    // Public agent profiles (one request, shared with the "Verified agents" strip) give each agent card a photo and name.
    const [agents, setAgents] = React.useState({});
    React.useEffect(() => { if (preview) return undefined; let live = true; loadHomes().then(list => { if (live) setListings(list); }); return () => { live = false; }; }, []);
    React.useEffect(() => { let live = true; loadAgents().then(list => { if (live) setAgents(Object.fromEntries(list.map(a => [a.id, a]))); }); return () => { live = false; }; }, []);
    React.useEffect(() => {
      const sync = () => { const ref = referenceFromHash(location.hash), page = queryFromHash(location.hash); setToContact(takeQuestion()); setOpen(ref); if (page) { fromAll.current = false; setAll(old => old || page); } else if (!ref || !fromAll.current) setAll(null); };
      window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync);
    }, []);
    // One home in front at a time, the next ones waiting at the sides: arrows, arrow keys or a swipe.
    const [at, setAt] = React.useState(0);
    const swipe = React.useRef({ from: null, moved: false });
    React.useEffect(() => { loadDeedArt(); }, []);
    React.useEffect(() => { setAt(0); }, [purpose, savedOnly, search]);
    const show = (reference, contact = false) => { history.replaceState(null, '', reference ? '#owner-listing=' + reference : location.pathname + location.search); setToContact(contact); setOpen(reference); };
    const agentOf = l => isAgentListing(l) && l.agentId ? agents[l.agentId] || l.agentContact || null : null;
    // One line: small photo or house icon, "Kasun · Parakrama ✓ Verified" or "Private owner ✓ Verified".
    const lister = l => {
      if (isExample(l)) return h('div', { className: 'dh-card-lister dh-calm-lister' }, h('span', { className: 'dh-card-avatar is-owner', 'aria-hidden': 'true' }, HOUSE_ICON), h('span', { className: 'dh-calm-who' }, h('span', null, 'Sample home')));
      const a = agentOf(l), agent = isAgentListing(l) && l.agentId;
      const name = (a && a.name) || (l.contact && l.contact.displayName) || (agent ? 'Verified agent' : 'Private owner');
      const who = agent && a && a.agency && a.agency !== name ? name + ' · ' + a.agency : name;
      const meaning = agent ? VERIFIED_MEANING + (isChecked(l) ? ' DwellHunt also reviewed this listing before it went live.' : '')
        : 'DwellHunt checked this owner and listing before it went live.';
      return h('div', { className: 'dh-card-lister dh-calm-lister' },
        h('span', { className: 'dh-card-avatar' + (agent ? '' : ' is-owner'), 'aria-hidden': 'true' },
          a && safeImage(a.logo) ? h('img', { src: a.logo, alt: '', loading: 'lazy' }) : agent ? initials(name) : HOUSE_ICON),
        h('span', { className: 'dh-calm-who' }, h('span', null, who), h('b', { className: 'dh-card-trust', title: meaning }, '✓ Verified')));
    };
    const current = open && listings.find(l => l.reference === open);
    if (!listings.length) return null;
    const seeAll = () => { const s = search || {}, q = queryFromSearch(s, purpose), place = normalizeLocation(s.location), at = place && listings.find(l => normalizeLocation((l.location || {}).city) === place); if (at) q.place = 'c:' + at.location.city; location.hash = hashFromQuery(q); };
    const savedHere = listings.filter(l => saved.includes(l.reference));
    const both = listings.some(l => l.purpose === 'buy') && listings.some(l => l.purpose === 'rent');
    const exact = search ? searchResults(listings, search) : [], closest = search && !exact.length ? closestHomes(listings, search, fitsSearch) : [];
    const shown = savedOnly && savedHere.length ? savedHere : search ? (exact.length ? exact : closest) : listingsFor(listings, both ? purpose : '');
    const slides = shown.slice(0, 24), front = slides.length ? at % slides.length : 0;
    const clearSearch = () => { pendingSearch = null; setSearch(null); };
    const move = way => setAt((front + way + slides.length) % slides.length);
    const arrow = (way, label, d) => slides.length > 1 && h('button', { type: 'button', className: 'dh-slide-arrow ' + (way < 0 ? 'is-prev' : 'is-next'), 'aria-label': label, onClick: () => move(way) },
      h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d })));
    const swiping = {
      onPointerDown: e => { swipe.current = { from: e.clientX, moved: false }; },
      onPointerUp: e => { const s = swipe.current, by = s.from === null ? 0 : e.clientX - s.from; s.from = null; if (Math.abs(by) > 45 && slides.length > 1) { s.moved = true; move(by < 0 ? 1 : -1); } },
      onPointerCancel: () => { swipe.current.from = null; },
      // A swipe that ends on a photo must not also open that home.
      onClickCapture: e => { if (swipe.current.moved) { swipe.current.moved = false; e.preventDefault(); e.stopPropagation(); } },
      onKeyDown: e => { if (slides.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); move(e.key === 'ArrowLeft' ? -1 : 1); } },
    };
    const tab = (value, label) => h('button', { type: 'button', className: 'dh-chip', 'aria-pressed': !savedOnly && purpose === value,
      onClick: () => { setSavedOnly(false); clearSearch(); setPurpose(value); } }, label);
    // The panel sits outside the section: the section's entrance animation would otherwise pin the panel inside it.
    const savedPanel = panel && h(SavedPanel, { items: savedHere, onClose: () => setPanel(false), onOpen: ref => { setPanel(false); show(ref); },
      onRemove: ref => setSaved(list => toggleSavedListing(list, ref)) });
    return h(React.Fragment, null, savedPanel, h('section', { className: 'dh-owner-feed', id: 'dh-owner-listings', 'aria-labelledby': 'dh-owner-feed-title' },
      search && !savedOnly && h('p', { className: 'dh-feed-found', role: 'status' }, closest.length ? 'No home fits your whole search yet. ' + (closest.length === 1 ? 'This is the closest. ' : 'These are the closest. ') : slides.length ? `${slides.length} home${slides.length === 1 ? ' matches' : 's match'} your search. ` : 'No homes match yet. Try another area or budget. ',
        h('button', { type: 'button', className: 'dh-line', onClick: () => { clearSearch(); setPurpose(''); } }, 'Show all homes')),
      h('h2', { id: 'dh-owner-feed-title', className: 'dh-feed-title' }, 'Listings'),
      slides.length > 0 && h('div', { className: 'dh-stage', role: 'group', tabIndex: 0, 'aria-roledescription': 'carousel', 'aria-label': 'Homes on DwellHunt', ...swiping }, slides.map((l, i) => {
        const isSaved = saved.includes(l.reference), video = offersVideo(l), count = l.photos.length, p = slidePlace(i, front, slides.length);
        return h('article', { key: l.reference, inert: p !== 0, style: { '--p': p, '--off': p ? 1 : 0 },
          className: 'dh-property dh-slide' + (p === 0 ? ' is-front' : '') + (Math.abs(p) > 1 ? ' is-away' : '') },
        // The photo opens the listing; the save heart, video chip and photo count sit on it.
        h('div', { className: 'dh-property-photo' },
          h('button', { type: 'button', className: 'dh-photo-open', onClick: () => show(l.reference), 'aria-label': 'Open ' + l.title },
            h('img', { src: sized(safeImage(l.photos[0].url), 1800), alt: l.title, loading: 'lazy', draggable: false, width: 1000, height: 600 })),
          isExample(l) ? h('span', { className: 'dh-offer-badge' }, 'Sample') : l.underOffer === true && h('span', { className: 'dh-offer-badge' }, 'Under offer'),
          h('div', { className: 'dh-photo-actions' },
            h('button', { type: 'button', className: 'dh-icon-button', 'aria-pressed': isSaved, title: isSaved ? 'Saved on this browser' : 'Save',
              'aria-label': (isSaved ? 'Remove from saved: ' : 'Save ') + l.title, onClick: () => setSaved(list => toggleSavedListing(list, l.reference)) }, isSaved ? '♥' : '♡')),
          (video || count > 1) && h('div', { className: 'dh-photo-chips' },
            video && h('span', { className: 'dh-photo-chip is-video' }, CHIP_ICON.video, 'Video viewing'),
            count > 1 && h('span', { className: 'dh-photo-chip', 'aria-label': count + ' photos' }, CHIP_ICON.camera, String(count)))),
        // The home's details as a small gold deed: place, price, facts, who is selling, one quiet link. The whole deed
        // opens the listing; the full title, loan basis and contact buttons are on the listing page.
        h('div', { className: 'dh-property-body dh-calm-body' }, deedFrame(h),
          h('p', { className: 'dh-deed-kind' }, l.purpose === 'buy' ? 'For sale' : 'For rent'),
          h('h3', { className: 'dh-calm-place', title: l.title }, ownerPlace(l) || l.title),
          h('p', { className: 'dh-price' }, ownerPriceText(l)),
          l.purpose === 'buy' && (l.currency || 'LKR') === 'LKR' && Number(l.price) > 0 &&
            h('p', { className: 'dh-monthly-estimate', title: 'If you pay 25% yourself: a 75% loan at 12% over 20 years' }, `≈ LKR ${shortLkr(monthlyPayment(Number(l.price) * 0.75, 12, 20))} a month with a loan`),
          factPairs(l).length > 0 && h('dl', { className: 'dh-calm-facts' }, factPairs(l).map(([k, v]) => h('div', { key: k }, h('dt', null, k), h('dd', null, v)))),
          lister(l),
          h('button', { type: 'button', className: 'dh-calm-open', onClick: () => show(l.reference), 'aria-label': 'View home: ' + l.title }, 'View home →'),
          deedSeal(h)));
      })),
      arrow(-1, 'Previous home', 'M20 12H4M10 6l-6 6 6 6'), arrow(1, 'Next home', 'M4 12h16M14 6l6 6-6 6'),
      h('div', { className: 'dh-feed-under' },
        h('div', { className: 'dh-feed-tabs', role: 'group', 'aria-label': 'Show' },
          both && tab('', 'All'), both && tab('buy', 'For sale'), both && tab('rent', 'For rent'),
          savedHere.length > 0 && h('button', { type: 'button', className: 'dh-chip dh-saved-chip', 'aria-pressed': savedOnly && savedHere.length > 0,
            onClick: () => setSavedOnly(v => !v) }, `♥ Saved (${savedHere.length})`)),
        h('p', { className: 'dh-feed-count', 'aria-live': 'polite' }, slides.length > 1 ? `${front + 1} of ${slides.length} ${shown.length > slides.length ? 'newest ' : ''}homes` : slides.length ? '1 home' : ''),
        !preview && slides.some(isExample) && h('p', { className: 'dh-feed-who' }, 'Homes marked “Sample” are examples only.')),
      !preview && listings.length > 1 && h('div', { className: 'dh-feed-allrow' }, h('button', { type: 'button', className: 'dh-feed-all', onClick: seeAll }, 'See all homes')),
      open && !current && h('p', { className: 'dh-results-note', role: 'status' }, 'That listing is no longer available. Browse the other homes above.')),
      all && h(AllHomes, { listings, start: all, saved, onSave: ref => setSaved(list => toggleSavedListing(list, ref)), covered: !!current, onOpen: ref => { fromAll.current = true; location.hash = 'owner-listing=' + ref; }, onClose: () => { setAll(null); history.replaceState(null, '', location.pathname + location.search); } }),
      // Outside the section, so nothing in the section can hold the full-screen page back.
      current && h(ListingPage, { listing: current, agentInfo: agentOf(current), toContact, saved: saved.includes(current.reference), onSave: () => setSaved(list => toggleSavedListing(list, current.reference)),
        others: bestMatches(listings.filter(o => isExample(current) || !isExample(o)), current, { search, fits: fitsSearch }), onClose: () => { if (backToAgency()) return; if (fromAll.current && all) history.back(); else show(''); }, onOpen: show }));
  };
}
