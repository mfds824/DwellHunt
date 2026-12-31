// Full-page listing view for verified owner and agent listings (opened from the homepage feed at #owner-listing=OL-…).
// Layout: the home's name over a photo slider, about and key facts, facts & features beside the terms as a gold deed, cost
// estimate, photo wall, map, the lister beside the enquiry form, questions, and a contact bar that stays on screen. All contact still goes through DwellHunt (the agent enquiry form or DwellHunt's WhatsApp).
import { isExample } from './demo-homes.js?v=20261229-sm1';
import { verifiedBadge, checkMark, isChecked } from './verified-badge.js?v=20261126-sp3';
import { videoSources } from './video-upload.js?v=20261227-nb1';
import { factIcon, rowIconName, itemIconName } from './fact-icons.js?v=20261228-pr1';
import { cleanNearby, nearbyBoxes } from './nearby.js?v=20261228-pr1';
import { createMoneyPlanner } from './money-planner.js?v=20261228-bm1';
import { createWalk } from './walk-card.js?v=20261231-pl1';
import { openAgency, isAgencyId } from './agency-link.js?v=20261228-bm1';
const LABEL = {
  furnishing: { unfurnished: 'Unfurnished', 'semi-furnished': 'Partly furnished', 'fully-furnished': 'Fully furnished' },
  parkingType: { covered: 'covered', open: 'open', garage: 'garage', street: 'street' },
  rentalType: { 'long-term': 'Long-term rental', 'short-stay': 'Short stay (by the night)' },
};
const ANNEX = {
  position: { upstairs: 'Upper floor of a house', ground: 'Ground floor, attached to a house', detached: 'Separate building on the same land' },
  kitchen: { own: 'Own kitchen', pantry: 'Pantry / kitchenette', shared: 'Shared with the main house', none: 'No kitchen' },
  scope: { 'with-house': 'The annex and the main house', 'annex-only': 'The annex only, with its own deed or land share' },
};
const number = value => Number(value).toLocaleString('en-US');
const yesNo = value => value === true || value === 'yes' ? 'Yes' : value === false || value === 'no' ? 'No' : '';
const plural = (n, word) => `${n} ${word}${Number(n) === 1 ? '' : 's'}`;
/** "14:00" as "2:00 PM". */
const clock = t => { const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(t || '')); return m ? `${Number(m[1]) % 12 || 12}:${m[2]} ${Number(m[1]) < 12 ? 'AM' : 'PM'}` : ''; };
const titleCase = text => String(text || '').replace(/(^|[\s,(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const words = list => (Array.isArray(list) ? list : []).map(item => titleCase(String(item).replace(/-/g, ' '))).filter(Boolean);
/** The most useful guide for this listing (guides/ on the same site). */
export function guideFor(l) {
  if (l.rentalType === 'short-stay') return null; // the rent guides are about long leases
  if (l.category === 'annex') return l.purpose === 'buy' ? ['buying-an-annex-sri-lanka', 'Buying an annex: deed, land share and approvals']
    : ['renting-an-annex-colombo', 'Renting an annex: 10 things to check'];
  if (l.purpose !== 'buy') return ['rent-advance-and-deposit-sri-lanka', 'Rent advance and security deposit, explained'];
  return l.category === 'apartment' ? ['freehold-vs-leasehold-apartments', 'Freehold vs leasehold apartments'] : ['certificate-of-conformity', 'What is a Certificate of Conformity (CoC)?'];
}
export function ordinal(n) {
  const v = Math.abs(Math.trunc(Number(n))); const s = v % 100 >= 11 && v % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][v % 10] || 'th';
  return v + s;
}
/** Monthly instalment for a loan of `principal` at `ratePct` % a year over `years` (standard amortising formula). */
export { loanPayment as monthlyPayment } from './money-planner.js?v=20261228-bm1';
/** The owner's number on a rental whose owner agreed to show it, as digits, or ''. Sales always go through DwellHunt. */
export function ownerNumber(l) {
  const c = (l && l.contact) || {}, n = String(c.phone || '');
  return l && l.purpose === 'rent' && l.listedBy !== 'agent' && c.via === 'owner' && /^\d{9,15}$/.test(n) ? n : '';
}
/** The WhatsApp message to the owner. A short stay asks for the dates and the number of guests. */
export const ownerMessage = l => `Hello, I saw "${l.title}" (ref ${l.reference}) on DwellHunt. ` + (l.rentalType === 'short-stay'
  ? 'Is it free for my stay?\nCheck-in: \nCheck-out: \nGuests: ' : 'Is it still available? I would like to see it.');
/** What a tenant pays before moving in: the first rent payment, the advance (months of rent) and the security deposit.
 * Owners say whether the first rent is on top of the advance or already part of it (firstRent). Older listings did not say:
 * the first rent is added, unless rent is paid by the quarter or year and the advance already covers that long. */
export function moveInCost(l) {
  // Advance is counted in months, so quarterly and yearly rent is turned into a monthly amount first.
  const perMonth = { year: 12, quarter: 3 }[l.billingPeriod] || 1, price = Number(l.price) || 0;
  const rent = price / perMonth, months = Number(l.advanceMonths) || 0, deposit = Number(l.securityDeposit) || 0;
  const advance = Math.round(rent * months);
  const inside = months > 0 && (l.firstRent === 'included' || (l.firstRent !== 'extra' && perMonth > 1 && months >= perMonth));
  const first = l.billingPeriod === 'night' || inside ? 0 : Math.round(price);
  return { first, inside, advance, months, deposit, total: first + advance + deposit };
}
export function pricePerArea(l) {
  return l.purpose === 'buy' && Number(l.price) > 0 && Number(l.floorArea) > 0 ? Math.round(Number(l.price) / Number(l.floorArea)) : 0;
}
export function listedAgo(iso, now = Date.now()) {
  const t = Date.parse(iso || ''); if (!t) return '';
  const days = Math.max(0, Math.floor((now - t) / 864e5));
  return days === 0 ? 'Listed today' : days === 1 ? 'Listed 1 day ago' : `Listed ${days} days ago`;
}
export function availableText(l, now = new Date()) {
  if (l.availability) return String(l.availability);
  if (!l.availableFrom) return '';
  const d = new Date(l.availableFrom + 'T00:00:00');
  if (isNaN(d)) return '';
  return d <= now ? 'Available now' : 'Available from ' + d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
const VIEW_LABELS = { sea: 'Sea view', lake: 'Lake view', city: 'City view', golf: 'Golf course view', garden: 'Garden view', pool: 'Pool view',
  mountain: 'Mountain view', paddy: 'Paddy field view' };
/** Grouped "Facts & features" rows; empty values are dropped and empty groups removed. */
export function factGroups(l, category = {}) {
  const money = v => `${l.currency || 'LKR'} ${number(v)}`;
  const area = Number(l.floorArea) > 0 ? `${number(l.floorArea)} ${l.floorUnit || 'sqft'}` : '';
  const parking = Number(l.parking) > 0 ? `${l.parking} space${Number(l.parking) === 1 ? '' : 's'}${l.parkingType ? ' (' + (LABEL.parkingType[l.parkingType] || l.parkingType) + ')' : ''}` : '';
  const maintenance = l.maintenanceIncluded ? 'Included in rent' : Number(l.maintenance) > 0 ? `${money(l.maintenance)} / ${l.maintenancePeriod || 'month'}` : '';
  const groups = [
    ['Interior', [
      ['Bedrooms', Number(l.bedrooms) > 0 ? String(l.bedrooms) : l.apartmentType === 'studio' ? 'Studio' : ''],
      ['Bathrooms', Number(l.bathrooms) > 0 ? String(l.bathrooms) : ''],
      ['Floor area', area],
      ['Furnishing', LABEL.furnishing[l.furnishing] || (l.furnishing ? titleCase(l.furnishing) : '')],
      ['Balcony', yesNo(l.balcony)],
      ['View', VIEW_LABELS[l.view] || ''],
      ['Condition', l.condition ? String(l.condition) : ''],
      ['Year built', Number(l.yearBuilt) > 0 ? String(l.yearBuilt) : ''],
    ]],
    ['Property', [
      ['Type', [category[l.category] || titleCase(l.category || 'Property'), l.apartmentType && l.apartmentType !== 'studio' ? titleCase(l.apartmentType) : l.apartmentType === 'studio' ? 'Studio' : ''].filter(Boolean).join(' · ')],
      ['Floor', Number(l.floorNumber) > 0 ? `${ordinal(l.floorNumber)} floor` : Number(l.floorNumber) === 0 && l.floorNumber !== null && l.floorNumber !== undefined ? 'Ground floor' : ''],
      ['Land area', Number(l.landArea) > 0 ? `${number(l.landArea)} ${l.landUnit || 'perches'}` : ''],
      ['Floors', Number(l.floors) > 0 ? String(l.floors) : ''],
      ['Parking', parking],
      ['Road to the property', Number(l.roadWidth) > 0 ? `${number(l.roadWidth)} ft wide` : ''],
      ['Position', ANNEX.position[l.annexPosition] || ''],
      ['Entrance', l.separateEntrance === 'yes' ? 'Own separate entrance' : l.separateEntrance === 'no' ? 'Shared with the main house' : ''],
      ['Kitchen', ANNEX.kitchen[l.kitchenType] || ''],
      ['Owner lives on site', l.ownerOnPremises === 'yes' ? 'Yes, in the main house' : l.ownerOnPremises === 'no' ? 'No' : ''],
      ['Garden', l.garden === true ? 'Yes' : ''],
      ['Private pool', l.pool === true ? 'Yes' : ''],
      ['Separate meters', l.separateMeters === 'partly' ? 'For one of electricity and water' : yesNo(l.separateMeters)],
    ]],
    [l.purpose === 'buy' ? 'Sale terms' : 'Rental terms', l.purpose === 'buy' ? [
      ['Price', Number(l.price) > 0 ? money(l.price) : 'On request'],
      ['Sale includes', ANNEX.scope[l.saleScope] || ''],
      ['Ownership', { freehold: 'Freehold', leasehold: 'Leasehold' }[l.tenure] ? `${titleCase(l.tenure)}, as stated by the ${l.listedBy === 'agent' ? 'agent' : 'owner'}` : ''],
      ['Negotiable', l.negotiable ? 'Yes' : ''],
      ['Price per ' + (l.floorUnit || 'sqft'), pricePerArea(l) ? money(pricePerArea(l)) : ''],
      ['Availability', availableText(l)],
      ['Viewings', l.videoViewing ? 'Video call first, then in person' : ''],
    ] : [
      ['Rental type', LABEL.rentalType[l.rentalType] || ''],
      ['Available', availableText(l)],
      ['Viewings', l.videoViewing ? 'Video call first, then in person' : ''],
      ['Minimum lease', Number(l.minimumLeaseMonths) > 0 ? plural(l.minimumLeaseMonths, 'month') : ''],
      ['Minimum stay', Number(l.minimumNights) > 0 ? plural(l.minimumNights, 'night') : ''],
      ['Guests', Number(l.maxGuests) > 0 ? 'Up to ' + l.maxGuests : ''],
      ['Check-in', clock(l.checkInTime) ? 'From ' + clock(l.checkInTime) : ''],
      ['Check-out', clock(l.checkOutTime) ? 'By ' + clock(l.checkOutTime) : ''],
      ['Advance', l.billingPeriod !== 'night' && l.advanceMonths !== undefined && l.advanceMonths !== null ? (Number(l.advanceMonths) === 0 ? 'None' : plural(l.advanceMonths, 'month')) : ''],
      ['Security deposit', Number(l.securityDeposit) > 0 ? money(l.securityDeposit) : ''],
      ['Notice period', Number(l.noticePeriodMonths) > 0 ? `${l.noticePeriodMonths} month${Number(l.noticePeriodMonths) === 1 ? '' : 's'}` : ''],
      ['Maintenance', maintenance],
      ['Suitable for', words(l.tenantTypes).join(', ')],
      ['Pets', l.petsAllowed === 'yes' ? 'Allowed' : l.petsAllowed === 'no' ? 'Not allowed' : l.petsAllowed === 'ask' ? 'Ask first' : ''],
      ['Dates and seasons', l.availabilityNote ? String(l.availabilityNote) : ''],
    ]],
  ];
  return groups.map(([title, rows]) => [title, rows.filter(([, v]) => v)]).filter(([, rows]) => rows.length);
}
/** The big numbers under "About this home"; empty ones are left out. */
export function glance(l, price) {
  return [['Price', price], ['Guests', Number(l.maxGuests) > 0 ? 'Up to ' + l.maxGuests : ''], ['Bedrooms', Number(l.bedrooms) > 0 ? String(l.bedrooms) : l.apartmentType === 'studio' ? 'Studio' : ''], ['Bathrooms', Number(l.bathrooms) > 0 ? String(l.bathrooms) : ''],
    ['Size', Number(l.floorArea) > 0 ? `${number(l.floorArea)} ${l.floorUnit || 'sqft'}` : ''], ['Land', Number(l.landArea) > 0 ? `${number(l.landArea)} ${l.landUnit || 'perches'}` : ''],
    ['Floor', Number(l.floorNumber) > 0 ? ordinal(l.floorNumber) : ''], ['Parking', Number(l.parking) > 0 ? `${l.parking} space${Number(l.parking) === 1 ? '' : 's'}` : '']].filter(([, v]) => v);
}
/** The lister's own words as short paragraphs. The auto-made list after them repeats the facts, so it is left out, and text
 * pasted as one long block is split at its sentences. */
export function aboutParagraphs(description) {
  const parts = String(description || '').split('•')[0].trim().split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
  if (parts.length !== 1 || parts[0].length <= 500) return parts;
  return (parts[0].match(/[^.!?]+[.!?]+\s*|.+$/g) || parts).reduce((all, s) => {
    if (all.length && all[all.length - 1].length < 260) all[all.length - 1] += s; else all.push(s);
    return all;
  }, []).map(s => s.trim());
}
/** Lists shown as chips with icons below the fact groups: building facilities, features and (rentals) bills in the rent. */
export function chipGroups(l) {
  const list = v => (Array.isArray(v) ? v : []).map(x => String(x).trim()).filter(Boolean);
  return [['Building facilities', words(l.sharedFacilities)], ['Features', list(l.features)],
    ['Included in the rent', l.purpose === 'buy' ? [] : words(l.includedUtilities)]].filter(([, items]) => items.length);
}

export const REPORT_REASONS = [['unavailable', 'Already rented or sold'], ['price', 'Wrong price'], ['photos', 'Photos are not of this property'],
  ['fake', 'Looks fake or a scam'], ['details', 'Wrong details or location'], ['private', 'Shows private or copied content'], ['other', 'Something else']];
/** Checks a report before it is sent. Returns an error message, or '' when it is ready. */
export function reportProblem(f) {
  if (!REPORT_REASONS.some(([id]) => id === f.reason)) return 'Choose what is wrong with this listing.';
  if (f.reason === 'other' && !String(f.note || '').trim()) return 'Tell us briefly what is wrong.';
  if (String(f.note || '').length > 500) return 'Please keep the note under 500 characters.';
  return '';
}

export function createListingPage(React, d) {
  const h = React.createElement;

  /** Anonymous "Report this listing". lead-turnstile.js adds the human check when this posts to listingReportUrl. */
  function ReportListing({ listing: l }) {
    const [open, setOpen] = React.useState(false);
    const [f, setF] = React.useState({ reason: '', note: '' });
    const [state, setState] = React.useState({ phase: 'idle', message: '' });
    if (!open) return h('button', { type: 'button', className: 'dh-lp-report-link', onClick: () => setOpen(true) }, '🚩 Report this listing');
    if (state.phase === 'done') return h('div', { className: 'dh-lp-report dh-confirm-done', role: 'status' }, h('strong', null, 'Thank you, report sent'),
      h('p', null, 'DwellHunt will check this listing with the lister. We don’t share who reported it.'));
    const submit = async e => {
      e.preventDefault();
      const problem = reportProblem(f);
      if (problem) { setState({ phase: 'error', message: problem }); return; }
      const url = (window.DWELLHUNT_VIEWING || {}).listingReportUrl;
      if (!url) { setState({ phase: 'error', message: 'Reports are not available right now. Please tell us on WhatsApp.' }); return; }
      setState({ phase: 'sending', message: '' });
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference: l.reference, reason: f.reason, note: f.note.trim() }) });
        if (r.status === 404) { setState({ phase: 'error', message: 'This listing is no longer live, so it can’t be reported.' }); return; }
        // Only a confirmed save may say "report sent".
        if (!r.ok || (await r.json()).status !== 'received') throw new Error('send');
        setState({ phase: 'done', message: '' });
      } catch { setState({ phase: 'error', message: 'Your report could not be sent. Please try again.' }); }
    };
    return h('form', { className: 'dh-lp-report', onSubmit: submit, noValidate: true, 'aria-labelledby': 'dh-lp-report-title' },
      h('h3', { id: 'dh-lp-report-title' }, 'Report this listing'),
      h('p', null, 'Tell DwellHunt if something looks wrong. Reports are anonymous.'),
      h('fieldset', null, h('legend', null, 'What’s wrong?'),
        REPORT_REASONS.map(([id, label]) => h('label', { key: id, className: 'dh-lp-report-option' },
          h('input', { type: 'radio', name: 'dh-lp-report-reason', value: id, checked: f.reason === id, onChange: () => setF(o => ({ ...o, reason: id })) }), label))),
      h('label', { className: 'dh-lp-report-note' }, f.reason === 'other' ? 'What’s wrong?' : 'Anything else? (optional)',
        h('textarea', { rows: 3, maxLength: 500, value: f.note, onChange: e => setF(o => ({ ...o, note: e.target.value })) })),
      state.message && h('p', { className: 'dh-ol-enquiry-error dh-confirm is-error', role: 'alert' }, state.message),
      h('div', { className: 'dh-lp-report-actions' },
        h('button', { type: 'submit', className: 'dh-button', disabled: state.phase === 'sending' }, state.phase === 'sending' ? 'Sending…' : 'Send report'),
        h('button', { type: 'button', className: 'dh-text-button', onClick: () => { setOpen(false); setState({ phase: 'idle', message: '' }); } }, 'Cancel')));
  }
  const money = (l, v) => `${l.currency || 'LKR'} ${number(Math.round(v))}`;

  function Lightbox({ photos, start, title, onClose }) {
    const [i, setI] = React.useState(start);
    const box = React.useRef(null);
    const go = step => setI(old => (old + step + photos.length) % photos.length);
    React.useEffect(() => {
      box.current?.focus();
      const key = e => { if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); else if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
      document.addEventListener('keydown', key, true); return () => document.removeEventListener('keydown', key, true);
    }, []);
    return h('div', { className: 'dh-lp-lightbox', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Photos', tabIndex: -1, ref: box },
      h('div', { className: 'dh-lp-lightbox-bar' }, h('span', null, `${i + 1} / ${photos.length}`),
        h('button', { type: 'button', onClick: onClose, 'aria-label': 'Close photos' }, '×')),
      h('img', { src: d.sized(photos[i].url, 1800), alt: `${title} — ${photos[i].label || 'photo ' + (i + 1)}` }),
      photos.length > 1 && h('button', { type: 'button', className: 'dh-lp-lb-prev', onClick: () => go(-1), 'aria-label': 'Previous photo' }, '‹'),
      photos.length > 1 && h('button', { type: 'button', className: 'dh-lp-lb-next', onClick: () => go(1), 'aria-label': 'Next photo' }, '›'),
      h('div', { className: 'dh-lp-thumbs' }, photos.map((p, n) => h('button', { key: n, type: 'button', className: n === i ? 'is-on' : '', onClick: () => setI(n), 'aria-label': `Show ${p.label || 'photo ' + (n + 1)}` },
        h('img', { src: d.sized(p.url, 160), alt: '', loading: 'lazy' })))));
  }

  const MoneyPlanner = createMoneyPlanner(React);
  const { WalkPart } = createWalk(React);
  function MoveIn({ listing: l }) {
    const c = moveInCost(l);
    if (!c.total) return null;
    return h('div', { className: 'dh-lp-calc' },
      h('div', { className: 'dh-lp-calc-result' }, h('small', null, 'Paid before moving in'), h('strong', null, money(l, c.total))),
      h('dl', { className: 'dh-lp-costs' },
        (c.first > 0 || c.inside) && [h('dt', { key: 'f' }, { quarter: 'First 3 months of rent', year: 'First year of rent' }[l.billingPeriod] || 'First month of rent'), h('dd', { key: 'g' }, c.inside ? 'In the advance' : money(l, c.first))],
        c.months > 0 && [h('dt', { key: 'a' }, `Advance (${c.months} month${c.months === 1 ? '' : 's'} of rent)`), h('dd', { key: 'b' }, money(l, c.advance))],
        c.deposit > 0 && [h('dt', { key: 'c' }, 'Security deposit (refundable)'), h('dd', { key: 'd' }, money(l, c.deposit))]),
      h('p', { className: 'dh-lp-fine' }, 'Based on the terms in this listing. Confirm the final amounts before you pay anything.'));
  }

  // Small line icons for the Call and WhatsApp buttons (decorative; the button text says what they do).
  const icon = kind => h('svg', { className: 'dh-btn-icon', viewBox: '0 0 24 24', width: 18, height: 18, 'aria-hidden': 'true', focusable: 'false' },
    kind === 'call'
      ? h('path', { fill: 'currentColor', d: 'M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z' })
      : h('path', { fill: 'currentColor', d: 'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.15l-.3-.18-3 .78.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.25-.12-1.47-.72-1.7-.8s-.39-.12-.56.12-.64.8-.78.97-.29.18-.54.06a6.7 6.7 0 0 1-3.3-2.9c-.25-.43.25-.4.71-1.33a.45.45 0 0 0-.02-.42c-.06-.12-.56-1.34-.76-1.84s-.4-.42-.56-.43h-.48a.92.92 0 0 0-.67.31 2.8 2.8 0 0 0-.87 2.08 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.69 2.23.75 3.03.63a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .15-1.2c-.06-.1-.23-.17-.48-.29z' }));
  /** The three ways to reach the lister: the enquiry form (always), WhatsApp and Call. Agent listings use the numbers the
   * agent chose to show (none if they did not); homes for sale by an owner go to DwellHunt, so the owner's number
   * stays private; an owner's rental goes straight to the owner. */
  function contactWays(l, who) {
    const own = ownerNumber(l);
    if (own) return { name: 'the owner', chat: `https://wa.me/${own}?text=${encodeURIComponent(ownerMessage(l))}`, call: 'tel:+' + own };
    if (!d.isAgentListing(l)) return { chat: d.ownerEnquiryUrl(l), call: d.dwellhuntPhone ? 'tel:+' + d.dwellhuntPhone : '', name: 'DwellHunt' };
    const name = String((who && who.name) || (l.contact && l.contact.displayName) || 'the agent').split(/\s+/)[0];
    const ok = n => /^\d{9,15}$/.test(String(n || ''));
    return { name,
      chat: who && ok(who.whatsapp) ? `https://wa.me/${who.whatsapp}?text=${encodeURIComponent(`Hello ${name}, I saw "${l.title}" (ref ${l.reference}) on DwellHunt.`)}` : '',
      call: who && ok(who.phone) ? 'tel:+' + who.phone : '' };
  }

  function ContactCard({ listing: l }) {
    const agent = d.isAgentListing(l), own = ownerNumber(l), ways = own ? contactWays(l) : null, stay = l.rentalType === 'short-stay';
    if (own) return h('div', { className: 'dh-lp-contact dh-lp-direct', id: 'dh-lp-contact' },
      h('h3', null, 'Contact the owner directly'),
      h('p', null, stay ? 'Send your check-in date, check-out date and number of guests. The owner will tell you if it is free.' : 'Ask if it is still available, and agree a time to see it.'),
      h('a', { className: 'dh-lp-number', href: ways.call }, '+' + own.replace(/^94(\d\d)(\d{3})(\d{4})$/, '94 $1 $2 $3')),
      h('div', { className: 'dh-lp-ways' }, h('a', { className: 'dh-button dh-call-button', href: ways.call }, icon('call'), 'Call the owner'),
        h('a', { className: 'dh-button dh-wa-button', href: ways.chat, target: '_blank', rel: 'noopener noreferrer' }, icon('wa'), 'WhatsApp the owner')),
      h('p', { className: 'dh-lp-fine' }, `Before you pay, see the home yourself or on a live video call, and get the terms in writing. You and the owner agree the ${stay ? 'dates' : 'rent'} and the payment. DwellHunt does not take part in it.`),
      h('p', { className: 'dh-lp-fine' }, `Ref ${l.reference}`));
    // Every other listing has the enquiry form. On owner listings with video viewings the form shows the owner's free video-call
    // times first (an in-person visit follows a video call, from the buyer's feedback page).
    return h('div', { className: 'dh-lp-contact', id: 'dh-lp-contact' },
      // Keyed by listing, so opening another listing starts a fresh form (no message, agent or WhatsApp carried over).
      h(d.AgentEnquiry, { key: l.reference, listing: l }),
      h('div', { className: 'dh-lp-contact-actions' },
        agent && h('a', { className: 'dh-text-button', href: d.ownerEnquiryUrl(l), target: '_blank', rel: 'noopener noreferrer' }, 'Problem with this listing? Ask DwellHunt'),
        // A listing with video viewings has no direct in-person request: the visit comes after the video call.
        !agent && l.videoViewing !== true && h('a', { className: 'dh-text-button', href: d.ownerEnquiryUrl(l, 'viewing'), target: '_blank', rel: 'noopener noreferrer' }, 'Request a viewing')),
      h('p', { className: 'dh-lp-fine' }, `Ref ${l.reference}`));
  }

  const line = d => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d }));
  const MOVE = 1200, REST = 4000; // one slide takes 1.2 seconds, then the photo rests for 4 seconds
  /** The top of the page: the name over a big photo, with the next photo in a small gold frame. Both slide together. */
  function Cover({ name, title, photos, count, video, onOpen, onContact }) {
    const box = React.useRef(null), ctl = React.useRef({});
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const [playing, setPlaying] = React.useState(!still);
    // The name fills one line across the photo; a very long one wraps instead of shrinking away.
    React.useEffect(() => {
      const h1 = box.current.querySelector('h1');
      const fit = () => {
        h1.style.whiteSpace = 'nowrap'; h1.style.fontSize = '100px';
        const size = 100 * box.current.clientWidth * 0.92 / h1.scrollWidth, least = innerWidth > 800 ? 48 : 34;
        h1.style.fontSize = Math.max(least, Math.min(innerWidth > 800 ? 168 : 80, size)) + 'px'; if (size < least) h1.style.whiteSpace = 'normal';
      };
      fit(); document.fonts?.ready.then(fit); window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit);
    }, []);
    React.useEffect(() => {
      if (photos.length < 2) return undefined;
      const el = box.current, c = ctl.current, reels = [...el.querySelectorAll('.lx-reel')];
      let moving = false, timer = 0, hold = false, x = null, swiped = false;
      const slide = (reel, way) => {
        const panes = [...reel.querySelectorAll('.lx-pane')], from = Number(reel.dataset.n), to = (from + way + panes.length) % panes.length, a = panes[from], b = panes[to];
        reel.dataset.n = to; reel.setAttribute('aria-label', `Open photo ${to + 1}`); b.hidden = false;
        if (still) { a.hidden = true; return Promise.resolve(); }
        const how = { duration: MOVE, easing: 'cubic-bezier(.65, 0, .2, 1)', fill: 'both' };
        const out = a.animate([{ transform: 'none' }, { transform: `translateX(${-100 * way}%)` }], how), into = b.animate([{ transform: `translateX(${100 * way}%)` }, { transform: 'none' }], how);
        return Promise.all([out.finished, into.finished]).then(() => { a.hidden = true; out.cancel(); into.cancel(); }, () => {});
      };
      const move = async way => { if (moving) return; moving = true; await Promise.all(reels.map(r => slide(r, way))); moving = false; };
      const wait = () => { clearTimeout(timer); if (c.playing) timer = setTimeout(async () => {
        if (!hold && !document.hidden && !document.querySelector('.dh-lp-lightbox') && el.getBoundingClientRect().bottom > 120) await move(1); wait(); }, REST); };
      c.step = way => { move(way); wait(); }; c.wait = wait;
      const focus = e => { hold = e.target.matches(':focus-visible'); }, blur = () => { hold = false; }, main = el.querySelector('.lx-main');
      const down = e => { x = e.clientX; swiped = false; }, cancel = () => { x = null; };
      const up = e => { if (x !== null && Math.abs(e.clientX - x) > 45) { swiped = true; c.step(e.clientX < x ? 1 : -1); } x = null; };
      const click = e => { if (swiped && main.contains(e.target)) { e.stopPropagation(); e.preventDefault(); } swiped = false; }; // a swipe does not open the photo
      el.addEventListener('focusin', focus); el.addEventListener('focusout', blur); main.addEventListener('pointerdown', down);
      window.addEventListener('pointerup', up); window.addEventListener('pointercancel', cancel); document.addEventListener('click', click, true);
      return () => { clearTimeout(timer); c.playing = false; window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', cancel); document.removeEventListener('click', click, true); };
    }, []);
    React.useEffect(() => { ctl.current.playing = playing; ctl.current.wait?.(); }, [playing]);
    const reel = (n, width, className) => h('button', { type: 'button', className: 'lx-shot lx-reel ' + className, 'data-n': n, 'aria-label': `Open photo ${n + 1}`, onClick: e => onOpen(Number(e.currentTarget.dataset.n)) },
      h('span', { className: 'lx-track' }, photos.map((p, i) => h('span', { key: i, className: 'lx-pane', hidden: i !== n },
        h('img', { src: d.sized(p.url, width), alt: i === 0 ? title : `${title} — ${p.label}`, draggable: false })))));
    return h('div', { className: 'lx-cover', ref: box },
      h('h1', { id: 'dh-lp-title', className: 'lx-name' }, name), reel(0, 1800, 'lx-main'),
      photos.length > 1 && h('div', { className: 'lx-peek' }, reel(1, 700, ''),
        video && h('a', { href: '#dh-lp-contact', onClick: onContact }, line('M3 7h12v10H3zM15 11l6-4v10l-6-4'), h('span', null, 'See it by video call'))),
      h('button', { type: 'button', className: 'dh-lp-all lx-btn is-light', onClick: () => onOpen(0) }, count === 1 ? 'View photo' : `See all ${count} photos`),
      photos.length > 1 && h('div', { className: 'lx-steer' },
        h('button', { type: 'button', 'aria-label': 'Previous photo', onClick: () => ctl.current.step(-1) }, line('M15 5l-7 7 7 7')),
        h('button', { type: 'button', 'aria-label': 'Next photo', onClick: () => ctl.current.step(1) }, line('M9 5l7 7-7 7')),
        h('button', { type: 'button', 'aria-label': playing ? 'Stop the slides' : 'Play the slides', onClick: () => setPlaying(v => !v) }, line(playing ? 'M9 5v14M15 5v14' : 'M8 5l11 7-11 7z'))));
  }
  function About({ description, title }) {
    const [more, setMore] = React.useState(false);
    const words = aboutParagraphs(description), shown = more ? words : words.slice(0, 1);
    return h('div', { className: 'lx-words', 'data-rise': '' }, (shown.length ? shown : [title]).map((p, n) => h('p', { key: n }, p)),
      words.length > 1 && h('button', { type: 'button', className: 'dh-line', 'aria-expanded': more, onClick: () => setMore(v => !v) }, more ? 'Show less' : 'Read more'));
  }

  /** The home tour. Nothing is downloaded until the visitor presses play. */
  function Tour({ sources, poster, title }) {
    const [failed, setFailed] = React.useState(false);
    return h('section', { className: 'lx-plan lx-tour' }, h('div', { className: 'lx-wrap' },
      h('h2', { 'data-rise': '' }, 'Home tour'),
      failed ? h('p', { role: 'alert' }, 'This video could not be played here. Please try again later.')
        : h('video', { className: 'lx-tour-video', controls: true, playsInline: true, preload: 'none', poster, 'aria-label': `Home tour video of ${title}` },
            sources.map((src, n) => h('source', { key: src, src, onError: n === sources.length - 1 ? () => setFailed(true) : undefined })))));
  }

  return function ListingPage({ listing: l, others = [], onClose, onOpen, agentInfo = null, toContact = false, saved = false, onSave = null }) {
    const page = React.useRef(null), intro = React.useRef(null);
    const [lightbox, setLightbox] = React.useState(-1);
    const [shared, setShared] = React.useState('');
    const [docked, setDocked] = React.useState(false);
    const photos = l.photos.map((p, n) => ({ url: d.safeImage(p && p.url), label: (p && p.caption) || `photo ${n + 1}` })).filter(p => p.url);
    const plan = d.safeImage(l.floorPlan), tour = l.preview && d.safeImage(l.tourVideo).startsWith('blob:') ? [l.tourVideo] : videoSources(l.tourVideo);
    const gallery = plan ? [...photos, { url: plan, label: 'floor plan' }] : photos;
    const agent = d.isAgentListing(l), buy = l.purpose === 'buy', sample = l.sample === true, example = isExample(l), direct = !!ownerNumber(l);
    const lister = (l.contact && l.contact.displayName) || (agent ? 'A DwellHunt agent' : 'Private owner');
    // The directory has no numbers; the agent's own profile request carries them when the agent switched them on.
    const [full, setFull] = React.useState(null);
    React.useEffect(() => {
      setFull(null);
      if (!agent || !l.agentId || !d.loadAgent) return undefined;
      let live = true; d.loadAgent(l.agentId).then(a => { if (live) setFull(a); }); return () => { live = false; };
    }, [l.reference]);
    // The listing brings the agent's name, photo and numbers with it; the full profile follows a few seconds later.
    const who = agent ? full || l.agentContact || agentInfo : null;
    const whoName = (who && who.name) || lister, first = String(whoName).split(/\s+/)[0];
    const ways = example ? {} : contactWays(l, who);
    const video = agent ? !!(who && who.videoViewings === true) : l.videoViewing === true;
    const place = titleCase(d.ownerPlace(l, true)), at = l.location || {};
    const name = titleCase(at.building || at.city || d.CATEGORY[l.category] || l.title);
    const area = titleCase([at.building ? at.city : '', at.district].filter((x, i, all) => x && all.indexOf(x) === i && !(i && String(all[0]).startsWith(x))).join(', ')) || place;
    const mapQuery = [at.building, at.address, at.city, at.district, 'Sri Lanka'].filter(Boolean).join(', ');
    const groups = factGroups(l, d.CATEGORY), terms = groups.find(([t]) => / terms$/.test(t)), perks = chipGroups(l);
    const moveIn = !buy && (Number(l.securityDeposit) > 0 || (l.advanceMonths !== undefined && l.advanceMonths !== null)) && moveInCost(l).total > 0;

    React.useEffect(() => {
      const previous = document.activeElement; page.current?.focus(); page.current?.scrollTo?.(0, 0);
      // Opened from a card's Message / Enquire button: go straight to the enquiry form.
      const jump = toContact ? setTimeout(() => document.getElementById('dh-lp-contact')?.scrollIntoView({ block: 'start' }), 60) : 0;
      const key = e => { if (e.key === 'Escape') onClose(); };
      document.addEventListener('keydown', key); document.body.style.overflow = 'hidden'; document.body.classList.add('dh-lp-open');
      return () => { clearTimeout(jump); document.removeEventListener('keydown', key); document.body.style.overflow = ''; document.body.classList.remove('dh-lp-open'); previous?.focus?.(); };
    }, [l.reference]);
    React.useEffect(() => { d.riseWhenSeen(page.current); });
    // On a computer the contact bar comes in once the buttons near the top have been scrolled past. On a phone it is always there.
    React.useEffect(() => {
      if (typeof IntersectionObserver !== 'function') { setDocked(true); return undefined; }
      const watch = new IntersectionObserver(([e]) => setDocked(!e.isIntersecting && e.boundingClientRect.top < 0)); watch.observe(intro.current);
      return () => watch.disconnect();
    }, [l.reference]);

    const share = async () => {
      const url = location.origin + location.pathname + '#owner-listing=' + l.reference;
      try {
        if (navigator.share) { await navigator.share({ title: l.title, url }); return; }
        await navigator.clipboard.writeText(url); setShared('Link copied');
      } catch { setShared(''); }
      setTimeout(() => setShared(''), 2500);
    };
    const toForm = e => { e.preventDefault(); document.getElementById('dh-lp-contact')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
    const shot = (n, width) => h('button', { key: n, type: 'button', className: 'lx-shot', onClick: () => setLightbox(n), 'aria-label': `Open ${photos[n].label}` },
      h('img', { src: d.sized(photos[n].url, width), alt: `${l.title} — ${photos[n].label}`, loading: 'lazy' }));
    // The deed says "Sale terms" / "Rental terms"; every other group is a plain list with an icon beside each label.
    const list = ([title, rows]) => h('div', { key: title }, h('h3', null, title), h('dl', null, rows.map(([k, v]) => h('div', { key: k }, h('dt', null, factIcon(h, rowIconName(k)), k), h('dd', null, v)))));
    const questions = [
      ['Is it furnished?', { 'fully-furnished': 'Yes, it is fully furnished.', 'semi-furnished': 'It is partly furnished.', unfurnished: 'No, it is unfurnished.' }[l.furnishing]],
      buy ? ['Is the price negotiable?', l.negotiable && `Yes. The ${agent ? 'agent' : 'owner'} is open to offers.`] : ['Are pets allowed?', { yes: 'Yes, pets are allowed.', no: 'No, pets are not allowed.' }[l.petsAllowed]],
      example && ['Is this a real home?', 'No. It is a sample that shows how a listing looks on DwellHunt. You cannot buy or rent it.'],
      ['Can I see it by video call?', video && (agent ? `Yes. ${first} can show you the home on a video call.` : 'Yes. The owner shows you the home on a video call first. After the call you can book a visit.')],
      !example && [agent ? 'What does “verified agent” mean?' : 'What does “verified owner” mean?', agent ? 'DwellHunt verified this agent’s details before approving their account. ' + (isChecked(l) ? 'Our team also reviewed this listing before it went live.'
        : 'Listings marked “Verified property” were also reviewed by our team.') + ' This is not a legal title check.'
        : 'DwellHunt spoke to the owner by phone and saw one proof of ownership, such as a utility bill, rates notice or deed page. This is not a legal title check.'],
    ].filter(q => q && q[1]);

    return h('div', { className: 'dh-lp', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dh-lp-title', tabIndex: -1, ref: page },
      h('div', { className: 'dh-lp-bar' },
        h('button', { type: 'button', className: 'dh-lp-back', 'aria-label': 'Back', onClick: onClose }, line('M19 12H5M11 6l-6 6 6 6'), h('span', null, 'Back to listings')),
        h('span', { className: 'lx-logo', 'aria-hidden': 'true' }, 'DwellHunt'),
        h('div', { className: 'dh-lp-bar-actions' },
          shared && h('span', { role: 'status', className: 'dh-lp-shared' }, shared),
          h('button', { type: 'button', className: 'dh-line', onClick: share }, 'Share'),
          onSave && h('button', { type: 'button', className: 'lx-save', onClick: onSave, 'aria-pressed': saved, 'aria-label': (saved ? 'Remove from saved: ' : 'Save ') + l.title }, line('M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z')),
          h('button', { type: 'button', onClick: onClose, 'aria-label': 'Close listing', className: 'dh-lp-x' }, '×'))),
      example && h('p', { className: 'dh-ap-example' }, h('b', null, 'Sample home. '), `An example, not for ${buy ? 'sale' : 'rent'}.`),
      h('main', { className: 'dh-lp-main' },
        h('section', { className: 'lx-top' }, h('div', { className: 'lx-wrap' },
          h(Cover, { key: l.reference, name, title: l.title, photos, count: gallery.length, video, onOpen: setLightbox, onContact: toForm }),
          h('div', { className: 'lx-intro', ref: intro },
            h('a', { className: 'lx-btn', href: '#dh-lp-contact', onClick: toForm }, sample ? 'About this sample' : direct ? 'Contact the owner' : video ? 'Book a viewing' : 'Send an enquiry'),
            h('p', null, l.title, h('strong', null, place)),
            h('p', { className: 'dh-lp-status' }, h('span', null, buy ? 'For sale' : 'For rent'),
              l.underOffer === true && h('span', { className: 'dh-lp-pill is-offer', title: 'Someone has made an offer. You can still ask about it.' }, 'Under offer'),
              l.negotiable && h('span', null, 'Price negotiable'),
              example ? h('span', { className: 'dh-lp-pill is-offer' }, 'Sample home') : agent ? [verifiedBadge(h, 'sm', 'badge'), checkMark(h, l, 'check')] : h('span', null, '✓ Verified owner'))))),

        h('section', { className: 'lx-about' }, h('div', { className: 'lx-wrap' },
          h('h2', { 'data-rise': '' }, 'About this home'), h(About, { key: l.reference, description: l.description, title: l.title }),
          h('dl', { className: 'lx-glance', 'data-rise': '' }, glance(l, d.ownerPriceText(l)).map(([k, v]) => h('div', { key: k }, h('dt', null, k), h('dd', null, v)))))),

        h('section', { className: 'lx-facts' }, h('div', { className: 'lx-wrap' },
          h('div', { className: 'lx-lists', 'data-rise': '' }, h('h2', null, 'Facts and features'), h('div', null, groups.filter(g => g !== terms).map(list))),
          terms && h('div', { className: 'lx-deed', 'data-rise': '' }, d.deedFrame(h),
            h('h3', null, name), h('small', null, terms[0]),
            h('dl', null, terms[1].map(([k, v]) => h('div', { key: k }, h('dt', null, k), h('dd', null, v)))),
            h('p', null, `Ref ${l.reference}`, h('br'), listedAgo(l.publishedAt)), d.deedSeal(h, true)))),

        perks.length > 0 && h('section', { className: 'lx-perks' + (photos.length > 2 ? '' : ' is-bare') }, h('div', { className: 'lx-wrap' },
          photos.length > 2 && h('div', { className: 'lx-pair' }, shot(2, 1100), photos[3] && shot(3, 800)),
          h('div', { className: 'lx-panel', 'data-rise': '' }, perks.map(([title, items]) => h('div', { key: title }, h('h2', null, title),
            h('ul', null, items.map(f => h('li', { key: f }, itemIconName(f) ? factIcon(h, itemIconName(f)) : line('M5 12.5l4.5 4.5L19 7.5'), f)))))))),

        // A home with a 360 tour: choose a room on the plan, then the tour opens there.
        l.walk && h(WalkPart, { key: 'walk' }),

        tour.length > 0 && h(Tour, { key: 'tour-' + l.reference, sources: tour, poster: photos[0] ? d.sized(photos[0].url, 1400) : undefined, title: l.title }),

        plan && h('section', { className: 'lx-plan' }, h('div', { className: 'lx-wrap' },
          h('h2', { 'data-rise': '' }, 'Floor plan'),
          h('button', { type: 'button', className: 'dh-lp-plan', onClick: () => setLightbox(gallery.length - 1), 'aria-label': 'Open floor plan' }, h('img', { src: d.sized(plan, 1400), alt: `Floor plan of ${l.title}`, loading: 'lazy' })))),

        Number(l.price) > 0 && ((buy && !l.preview) || moveIn) && h('section', { className: 'lx-cost' }, h('div', { className: 'lx-wrap' }, h('div', { className: 'lx-navy', 'data-rise': '' },
          h('h2', null, buy ? 'Plan your purchase' : 'Move-in cost'), buy ? h(MoneyPlanner, { key: l.reference, listing: l }) : h(MoveIn, { listing: l })))),

        photos.length > 4 && h('section', { className: 'lx-wall' }, h('div', { className: 'lx-wrap' },
          h('h2', { 'data-rise': '' }, 'Look around'), h('div', { className: 'lx-tiles' }, photos.map((p, n) => shot(n, 900))))),

        cleanNearby(l.nearby).length > 0 && h('section', { className: 'lx-near' }, h('div', { className: 'lx-wrap' },
          h('h2', { 'data-rise': '' }, 'What is nearby'),
          nearbyBoxes(h, l.nearby, { area: l.location?.city || '' }))),

        h('section', { className: 'lx-where' }, h('div', { className: 'lx-wrap' },
          h('div', { 'data-rise': '' }, h('h2', null, 'Location'), h('p', null, place),
            h('a', { className: 'dh-line', href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mapQuery), target: '_blank', rel: 'noopener noreferrer' }, 'Open in Google Maps')),
          h('iframe', { title: `Map of ${place}`, loading: 'lazy', referrerPolicy: 'no-referrer', src: 'https://maps.google.com/maps?q=' + encodeURIComponent(mapQuery) + '&z=14&output=embed' }))),

        h('section', { className: 'lx-meet' }, h('div', { className: 'lx-wrap' },
          sample ? h('div', { id: 'dh-lp-contact', className: 'lx-sample', 'data-rise': '' }, h('p', { className: 'lx-over' }, 'Sample home'), h('h2', { className: 'is-long' }, 'This home is an example'),
            h('p', null, 'It shows how a listing looks on DwellHunt. You cannot buy or rent it, so there is no enquiry form here.'),
            h('button', { type: 'button', className: 'dh-line', onClick: onClose }, 'Back to the homes'))
          : example ? h('div', { className: 'lx-sample', 'data-rise': '' }, h('p', { className: 'lx-over' }, 'Sample home'), h('h2', { className: 'is-long' }, 'This home is an example'),
            h('p', null, 'You cannot buy or rent it. You can try the form to see how DwellHunt works.'),
            h('button', { type: 'button', className: 'dh-line', onClick: onClose }, 'Back to the homes'))
          : h('div', { 'data-rise': '' }, h('p', { className: 'lx-over' }, agent ? 'Meet the agent' : 'Listed by'),
            h('h2', { className: whoName.length > 18 ? 'is-long' : '' }, whoName),
            h('p', null, agent ? `Your enquiry goes straight to ${whoName}` : direct ? '✓ Verified owner · Rents this home out directly' : '✓ Verified owner · DwellHunt handles every enquiry'),
            !direct && (ways.chat || ways.call) && h('div', { className: 'dh-lp-ways' },
              ways.call && h('a', { className: 'dh-button dh-call-button', href: ways.call }, icon('call'), `Call ${ways.name}`),
              ways.chat && h('a', { className: 'dh-button dh-wa-button', href: ways.chat, target: '_blank', rel: 'noopener noreferrer' }, icon('wa'), `WhatsApp ${ways.name}`)),
            agent && l.agentId && h('button', { type: 'button', className: 'dh-line', onClick: () => { location.hash = 'agent=' + l.agentId; } }, `View ${whoName}’s profile`),
            agent && isAgencyId(who && who.agencyId) && h('button', { type: 'button', className: 'dh-line', onClick: () => openAgency(who.agencyId) }, 'See the agency page')),
          !sample && h(ContactCard, { listing: l }))),

        // The seller's own preview ends at the enquiry form: no other homes, and no questions meant for buyers.
        !l.preview && h('section', { className: 'lx-ask' }, h('div', { className: 'lx-wrap' }, h('h2', { 'data-rise': '' }, 'Good to know'),
          h('div', null, questions.map(([q, a]) => h('details', { key: q }, h('summary', null, q, h('i', { 'aria-hidden': 'true' })), h('p', null, a))),
            h('p', { className: 'dh-ol-diligence' }, example ? '' : `The ${agent ? 'agent' : 'owner'} gave us these details and photos. Check them yourself before you decide. `, 'DwellHunt checks who is listing a property but does not guarantee title, boundaries or approvals. Before paying any money, have a lawyer check the deed and do a title search.'),
            guideFor(l) && h('p', { className: 'dh-lp-guide' }, 'Guide: ', h('a', { href: './guides/' + guideFor(l)[0] + '.html' }, guideFor(l)[1] + ' →')),
            h('p', { className: 'dh-lp-guide', style: { fontWeight: 400, fontSize: 14 } }, '© 2026 DwellHunt. All rights reserved. ', h('a', { href: './about.html#copyright', target: '_blank', rel: 'noopener', style: { fontWeight: 400, textDecoration: 'underline' } }, 'Copyright and photos')),
            !example && h(ReportListing, { key: l.reference, listing: l })))),

        !l.preview && others.length > 0 && h('section', { className: 'lx-others' }, h('div', { className: 'lx-wrap' }, h('h2', { 'data-rise': '' }, 'More listings'),
          h('div', null, others.map(({ l: o, why }) => h('button', { key: o.reference, type: 'button', className: 'dh-lp-other', onClick: () => onOpen(o.reference) },
            h('span', { className: 'lx-shot' }, h('img', { src: d.sized(d.safeImage(o.photos[0] && o.photos[0].url), 700), alt: '', loading: 'lazy' })),
            h('strong', null, titleCase(d.ownerPlace(o))), h('span', null, d.ownerPriceText(o)), h('span', null, d.ownerFacts(o).join(' · ')), why.length > 0 && h('span', { className: 'lx-why' }, why.join(' · ')))))))),
      // Contact bar: Call and WhatsApp when there are numbers, and Message / Enquire (the enquiry form). It always shows the
      // price on a computer; on a phone without numbers it shows who answers (agent) or the price (owner) beside the button.
      h('div', { className: 'dh-lp-mobilebar' + (ways.chat || ways.call ? ' has-ways' : '') + (docked ? ' is-on' : '') },
        h('span', { className: 'dh-lp-mb-who' },
          agent && !(ways.chat || ways.call) && h('span', { className: 'dh-lp-mb-avatar', 'aria-hidden': 'true' }, who && d.safeImage(who.logo) ? h('img', { src: d.sized(who.logo, 120), alt: '' })
            : String(whoName).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')),
          h('span', null, h('strong', null, d.ownerPriceText(l)), h('small', null, agent && !(ways.chat || ways.call) ? whoName : name))),
        h('span', { className: 'dh-lp-mb-actions' },
          ways.call && h('a', { className: 'dh-button dh-call-button', href: ways.call, 'aria-label': `Call ${ways.name}` }, icon('call'), 'Call'),
          ways.chat && h('a', { className: 'dh-button dh-wa-button', href: ways.chat, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `WhatsApp ${ways.name}` }, icon('wa'), 'WhatsApp'),
          h('a', { className: 'dh-button dh-enquiry-button', href: '#dh-lp-contact', onClick: toForm }, sample ? 'Sample home' : agent ? 'Message' : direct ? 'Contact' : 'Enquire'))),
      lightbox >= 0 && h(Lightbox, { photos: gallery, start: lightbox, title: l.title, onClose: () => setLightbox(-1) }));
  };
}
