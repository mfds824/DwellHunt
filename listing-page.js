// Full-page listing view for verified owner and agent listings (opened from the homepage feed at #owner-listing=OL-…).
// Layout: photo collage + lightbox, price and key facts, highlights, facts & features, cost estimate, map, lister card,
// and a sticky contact card. All contact still goes through DwellHunt (the agent enquiry form or DwellHunt's WhatsApp).
import { verifiedBadge, checkMark, isChecked } from './verified-badge.js?v=20261126-sp3';
import { factIcon, rowIconName, itemIconName } from './fact-icons.js?v=20261219-i1';
const LABEL = {
  furnishing: { unfurnished: 'Unfurnished', 'semi-furnished': 'Partly furnished', 'fully-furnished': 'Fully furnished' },
  parkingType: { covered: 'covered', open: 'open', garage: 'garage', street: 'street' },
  rentalType: { 'long-term': 'Long-term rental', 'short-term': 'Short-term rental' },
};
const ANNEX = {
  position: { upstairs: 'Upper floor of a house', ground: 'Ground floor, attached to a house', detached: 'Separate building on the same land' },
  kitchen: { own: 'Own kitchen', pantry: 'Pantry / kitchenette', shared: 'Shared with the main house', none: 'No kitchen' },
  scope: { 'with-house': 'The annex and the main house', 'annex-only': 'The annex only, with its own deed or land share' },
};
const number = value => Number(value).toLocaleString('en-US');
const yesNo = value => value === true || value === 'yes' ? 'Yes' : value === false || value === 'no' ? 'No' : '';
const titleCase = text => String(text || '').replace(/(^|[\s,(/-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
const words = list => (Array.isArray(list) ? list : []).map(item => titleCase(String(item).replace(/-/g, ' '))).filter(Boolean);
/** The most useful guide for this listing (guides/ on the same site). */
export function guideFor(l) {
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
export function monthlyPayment(principal, ratePct, years) {
  const p = Number(principal), n = Math.round(Number(years) * 12), r = Number(ratePct) / 1200;
  if (!(p > 0) || !(n > 0) || !(r >= 0)) return 0;
  if (r === 0) return p / n;
  const f = Math.pow(1 + r, n);
  return (p * r * f) / (f - 1);
}
/** What a tenant pays before moving in: the advance (months of rent) plus the security deposit. */
export function moveInCost(l) {
  // Advance is counted in months, so quarterly and yearly rent is turned into a monthly amount first.
  const perMonth = { year: 12, quarter: 3 }[l.billingPeriod] || 1;
  const rent = (Number(l.price) || 0) / perMonth, months = Number(l.advanceMonths) || 0, deposit = Number(l.securityDeposit) || 0;
  const advance = Math.round(rent * months);
  return { advance, months, deposit, total: advance + deposit };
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
    ]],
    ['Property', [
      ['Type', [category[l.category] || titleCase(l.category || 'Property'), l.apartmentType && l.apartmentType !== 'studio' ? titleCase(l.apartmentType) : l.apartmentType === 'studio' ? 'Studio' : ''].filter(Boolean).join(' · ')],
      ['Floor', Number(l.floorNumber) > 0 ? `${ordinal(l.floorNumber)} floor` : Number(l.floorNumber) === 0 && l.floorNumber !== null && l.floorNumber !== undefined ? 'Ground floor' : ''],
      ['Land area', Number(l.landArea) > 0 ? `${number(l.landArea)} ${l.landUnit || 'perches'}` : ''],
      ['Parking', parking],
      ['Position', ANNEX.position[l.annexPosition] || ''],
      ['Entrance', l.separateEntrance === 'yes' ? 'Own separate entrance' : l.separateEntrance === 'no' ? 'Shared with the main house' : ''],
      ['Kitchen', ANNEX.kitchen[l.kitchenType] || ''],
      ['Owner lives on site', l.ownerOnPremises === 'yes' ? 'Yes, in the main house' : l.ownerOnPremises === 'no' ? 'No' : ''],
      ['Garden', l.garden === true ? 'Yes' : ''],
      ['Private pool', l.pool === true ? 'Yes' : ''],
      ['Separate meters', yesNo(l.separateMeters)],
    ]],
    [l.purpose === 'buy' ? 'Sale terms' : 'Rental terms', l.purpose === 'buy' ? [
      ['Price', Number(l.price) > 0 ? money(l.price) : 'On request'],
      ['Sale includes', ANNEX.scope[l.saleScope] || ''],
      ['Negotiable', l.negotiable ? 'Yes' : ''],
      ['Price per ' + (l.floorUnit || 'sqft'), pricePerArea(l) ? money(pricePerArea(l)) : ''],
      ['Availability', availableText(l)],
      ['Viewings', l.videoViewing ? 'Video call first, then in person' : ''],
    ] : [
      ['Rental type', LABEL.rentalType[l.rentalType] || ''],
      ['Available', availableText(l)],
      ['Viewings', l.videoViewing ? 'Video call first, then in person' : ''],
      ['Minimum lease', Number(l.minimumLeaseMonths) > 0 ? `${l.minimumLeaseMonths} months` : ''],
      ['Minimum stay', Number(l.minimumNights) > 0 ? `${l.minimumNights} nights` : ''],
      ['Advance', l.billingPeriod !== 'night' && l.advanceMonths !== undefined && l.advanceMonths !== null ? (Number(l.advanceMonths) === 0 ? 'None' : `${l.advanceMonths} months`) : ''],
      ['Security deposit', Number(l.securityDeposit) > 0 ? money(l.securityDeposit) : ''],
      ['Notice period', Number(l.noticePeriodMonths) > 0 ? `${l.noticePeriodMonths} month${Number(l.noticePeriodMonths) === 1 ? '' : 's'}` : ''],
      ['Maintenance', maintenance],
      ['Suitable for', words(l.tenantTypes).join(', ')],
      ['Pets', l.petsAllowed === 'yes' ? 'Allowed' : l.petsAllowed === 'no' ? 'Not allowed' : ''],
      ['Other charges', l.additionalCharges ? String(l.additionalCharges) : ''],
    ]],
  ];
  return groups.map(([title, rows]) => [title, rows.filter(([, v]) => v)]).filter(([, rows]) => rows.length);
}
/** Lists shown as chips with icons below the fact groups: building facilities, features and (rentals) bills in the rent. */
export function chipGroups(l) {
  const list = v => (Array.isArray(v) ? v : []).map(x => String(x).trim()).filter(Boolean);
  return [['Building facilities', words(l.sharedFacilities)], ['Features', list(l.features)],
    ['Included in the rent', l.purpose === 'buy' ? [] : words(l.includedUtilities)]].filter(([, items]) => items.length);
}

export const REPORT_REASONS = [['unavailable', 'Already rented or sold'], ['price', 'Wrong price'], ['photos', 'Photos are not of this property'],
  ['fake', 'Looks fake or a scam'], ['details', 'Wrong details or location'], ['other', 'Something else']];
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
    const honeypot = React.useRef(null);
    if (!open) return h('button', { type: 'button', className: 'dh-lp-report-link', onClick: () => setOpen(true) }, '🚩 Report this listing');
    if (state.phase === 'done') return h('div', { className: 'dh-lp-report dh-confirm-done', role: 'status' }, h('strong', null, 'Thank you, report sent'),
      h('p', null, 'DwellHunt will check this listing with the lister. We don’t share who reported it.'));
    const submit = async e => {
      e.preventDefault();
      if (honeypot.current && honeypot.current.value) { setState({ phase: 'done', message: '' }); return; }
      const problem = reportProblem(f);
      if (problem) { setState({ phase: 'error', message: problem }); return; }
      const url = (window.DWELLHUNT_VIEWING || {}).listingReportUrl;
      if (!url) { setState({ phase: 'error', message: 'Reports are not available right now. Please tell us on WhatsApp.' }); return; }
      setState({ phase: 'sending', message: '' });
      try {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ reference: l.reference, reason: f.reason, note: f.note.trim() }) });
        if (r.status === 404) { setState({ phase: 'error', message: 'This listing is no longer live, so it can’t be reported.' }); return; }
        if (!r.ok) throw new Error('send');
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
      h('div', { className: 'dh-hp', 'aria-hidden': 'true' }, h('label', null, 'Leave empty', h('input', { ref: honeypot, type: 'text', tabIndex: -1, autoComplete: 'off', defaultValue: '' }))),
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
      h('img', { src: photos[i].url, alt: `${title} — ${photos[i].label || 'photo ' + (i + 1)}` }),
      photos.length > 1 && h('button', { type: 'button', className: 'dh-lp-lb-prev', onClick: () => go(-1), 'aria-label': 'Previous photo' }, '‹'),
      photos.length > 1 && h('button', { type: 'button', className: 'dh-lp-lb-next', onClick: () => go(1), 'aria-label': 'Next photo' }, '›'),
      h('div', { className: 'dh-lp-thumbs' }, photos.map((p, n) => h('button', { key: n, type: 'button', className: n === i ? 'is-on' : '', onClick: () => setI(n), 'aria-label': `Show ${p.label || 'photo ' + (n + 1)}` },
        h('img', { src: p.url, alt: '', loading: 'lazy' })))));
  }

  function Calculator({ listing: l }) {
    const [down, setDown] = React.useState(20), [rate, setRate] = React.useState(12), [years, setYears] = React.useState(20);
    const price = Number(l.price) || 0;
    const loan = price * (1 - down / 100);
    const monthly = monthlyPayment(loan, rate, years);
    const field = (label, value, set, min, max, step, suffix) => h('label', null, h('span', null, label),
      h('span', { className: 'dh-lp-calc-input' }, h('input', { type: 'number', inputMode: 'decimal', value, min, max, step, onChange: e => { const v = Number(e.target.value); if (v >= min && v <= max) set(v); } }), h('em', null, suffix)));
    return h('div', { className: 'dh-lp-calc' },
      h('div', { className: 'dh-lp-calc-result' }, h('small', null, 'Estimated monthly loan payment'), h('strong', null, money(l, monthly)),
        h('span', null, `Down payment ${money(l, price - loan)} · Loan ${money(l, loan)}`)),
      h('div', { className: 'dh-lp-calc-fields' },
        field('Down payment', down, setDown, 0, 100, 5, '%'), field('Interest rate', rate, setRate, 0, 40, 0.25, '% a year'), field('Loan term', years, setYears, 1, 35, 1, 'years')),
      h('p', { className: 'dh-lp-fine' }, 'A rough estimate to help you plan, not a loan offer. Ask your bank for its current rates and fees.'));
  }

  function MoveIn({ listing: l }) {
    const c = moveInCost(l);
    if (!c.total) return null;
    return h('div', { className: 'dh-lp-calc' },
      h('div', { className: 'dh-lp-calc-result' }, h('small', null, 'Paid before moving in'), h('strong', null, money(l, c.total))),
      h('dl', { className: 'dh-lp-costs' },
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
   * agent chose to show (none if they did not); owner listings go to DwellHunt, so the owner's number stays private. */
  function contactWays(l, who) {
    if (!d.isAgentListing(l)) return { chat: d.ownerEnquiryUrl(l), call: d.dwellhuntPhone ? 'tel:+' + d.dwellhuntPhone : '', name: 'DwellHunt' };
    const name = String((who && who.name) || (l.contact && l.contact.displayName) || 'the agent').split(/\s+/)[0];
    const ok = n => /^\d{9,15}$/.test(String(n || ''));
    return { name,
      chat: who && ok(who.whatsapp) ? `https://wa.me/${who.whatsapp}?text=${encodeURIComponent(`Hello ${name}, I saw "${l.title}" (ref ${l.reference}) on DwellHunt.`)}` : '',
      call: who && ok(who.phone) ? 'tel:+' + who.phone : '' };
  }

  function ContactCard({ listing: l, ways }) {
    const agent = d.isAgentListing(l);
    // Every listing has the enquiry form. On owner listings with video viewings the form shows the owner's free video-call
    // times first (an in-person visit follows a video call, from the buyer's feedback page).
    return h('div', { className: 'dh-lp-contact', id: 'dh-lp-contact' },
      h('p', { className: 'dh-lp-contact-price' }, d.ownerPriceText(l)),
      (ways.chat || ways.call) && h('div', { className: 'dh-lp-ways' },
        ways.call && h('a', { className: 'dh-button dh-call-button', href: ways.call }, icon('call'), `Call ${ways.name}`),
        ways.chat && h('a', { className: 'dh-button dh-wa-button', href: ways.chat, target: '_blank', rel: 'noopener noreferrer' }, icon('wa'), `WhatsApp ${ways.name}`)),
      (ways.chat || ways.call) && h('p', { className: 'dh-lp-ways-or' }, 'or send an enquiry'),
      // Keyed by listing, so opening another listing starts a fresh form (no message, agent or WhatsApp carried over).
      h(d.AgentEnquiry, { key: l.reference, listing: l }),
      h('div', { className: 'dh-lp-contact-actions' },
        agent && h('a', { className: 'dh-text-button', href: d.ownerEnquiryUrl(l), target: '_blank', rel: 'noopener noreferrer' }, 'Problem with this listing? Ask DwellHunt'),
        // A listing with video viewings has no direct in-person request: the visit comes after the video call.
        !agent && l.videoViewing !== true && h('a', { className: 'dh-text-button', href: d.ownerEnquiryUrl(l, 'viewing'), target: '_blank', rel: 'noopener noreferrer' }, 'Request a viewing')),
      h('p', { className: 'dh-lp-fine' }, `Ref ${l.reference}`));
  }

  return function ListingPage({ listing: l, others = [], onClose, onOpen, agentInfo = null, toContact = false }) {
    const page = React.useRef(null);
    const [lightbox, setLightbox] = React.useState(-1);
    const [shared, setShared] = React.useState('');
    const photos = l.photos.map((p, n) => ({ url: d.safeImage(p && p.url), label: (p && p.caption) || `photo ${n + 1}` })).filter(p => p.url);
    const plan = d.safeImage(l.floorPlan);
    const gallery = plan ? [...photos, { url: plan, label: 'floor plan' }] : photos;
    const agent = d.isAgentListing(l);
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
    const whoName = (who && who.name) || lister;
    const ways = contactWays(l, who);
    const place = titleCase(d.ownerPlace(l, true));
    const mapQuery = [l.location && l.location.building, l.location && l.location.address, l.location && l.location.city, l.location && l.location.district, 'Sri Lanka'].filter(Boolean).join(', ');
    const chips = [
      [d.CATEGORY[l.category] || 'Property', l.apartmentType ? titleCase(l.apartmentType) : ''],
      [LABEL.furnishing[l.furnishing] || '', ''],
      [l.separateEntrance === 'yes' ? 'Separate entrance' : '', ''],
      [l.kitchenType === 'own' ? 'Own kitchen' : '', ''],
      [Number(l.parking) > 0 ? `${l.parking} parking` : '', l.parkingType ? LABEL.parkingType[l.parkingType] || l.parkingType : ''],
      [Number(l.floorNumber) > 0 ? `${ordinal(l.floorNumber)} floor` : '', ''],
      [pricePerArea(l) ? `${money(l, pricePerArea(l))}` : '', pricePerArea(l) ? 'per ' + (l.floorUnit || 'sqft') : ''],
      [availableText(l), ''],
      [listedAgo(l.publishedAt), 'on DwellHunt'],
    ].filter(([a]) => a);
    const facts = [
      Number(l.bedrooms) > 0 ? [l.bedrooms, Number(l.bedrooms) === 1 ? 'bed' : 'beds'] : l.apartmentType === 'studio' ? ['Studio', ''] : null,
      Number(l.bathrooms) > 0 ? [l.bathrooms, Number(l.bathrooms) === 1 ? 'bath' : 'baths'] : null,
      Number(l.floorArea) > 0 ? [number(l.floorArea), l.floorUnit || 'sqft'] : null,
      Number(l.landArea) > 0 ? [number(l.landArea), l.landUnit || 'perches'] : null,
    ].filter(Boolean);

    React.useEffect(() => {
      const previous = document.activeElement; page.current?.focus(); page.current?.scrollTo?.(0, 0);
      // Opened from a card's Message / Enquire button: go straight to the enquiry form.
      const jump = toContact ? setTimeout(() => document.getElementById('dh-lp-contact')?.scrollIntoView({ block: 'start' }), 60) : 0;
      const key = e => { if (e.key === 'Escape') onClose(); };
      document.addEventListener('keydown', key); document.body.style.overflow = 'hidden'; document.body.classList.add('dh-lp-open');
      return () => { clearTimeout(jump); document.removeEventListener('keydown', key); document.body.style.overflow = ''; document.body.classList.remove('dh-lp-open'); previous?.focus?.(); };
    }, [l.reference]);

    const share = async () => {
      const url = location.origin + location.pathname + '#owner-listing=' + l.reference;
      try {
        if (navigator.share) { await navigator.share({ title: l.title, url }); return; }
        await navigator.clipboard.writeText(url); setShared('Link copied');
      } catch { setShared(''); }
      setTimeout(() => setShared(''), 2500);
    };
    const tile = (p, n, extra = '') => h('button', { key: n, type: 'button', className: 'dh-lp-tile ' + extra, onClick: () => setLightbox(n), 'aria-label': `Open ${p.label}` },
      h('img', { src: p.url, alt: n === 0 ? l.title : `${l.title} — ${p.label}`, loading: n === 0 ? 'eager' : 'lazy' }),
      p.label === 'floor plan' && h('span', { className: 'dh-lp-tile-tag' }, 'Floor plan'));

    return h('div', { className: 'dh-lp', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dh-lp-title', tabIndex: -1, ref: page },
      h('div', { className: 'dh-lp-bar' },
        h('button', { type: 'button', className: 'dh-lp-back', onClick: onClose }, '← Back to listings'),
        h('div', { className: 'dh-lp-bar-actions' },
          shared && h('span', { role: 'status', className: 'dh-lp-shared' }, shared),
          h('button', { type: 'button', onClick: share }, 'Share'),
          h('button', { type: 'button', onClick: onClose, 'aria-label': 'Close listing', className: 'dh-lp-x' }, '×'))),
      // Two columns from the top: photos and details on the left, the contact panel on the right. The panel is pinned from
      // the start, so scrolling the listing never moves it, and a long form scrolls inside the panel on its own.
      h('div', { className: 'dh-lp-wrap' }, h('div', { className: 'dh-lp-grid' }, h('div', { className: 'dh-lp-left' },
        gallery.length > 0 && h('div', { className: `dh-lp-gallery dh-lp-gallery-${Math.min(gallery.length, 5)}` },
          gallery.slice(0, 5).map((p, n) => tile(p, n, (n === 0 ? 'is-main ' : '') + (p.label === 'floor plan' ? 'is-plan' : ''))),
          h('button', { type: 'button', className: 'dh-lp-all', onClick: () => setLightbox(0) }, gallery.length === 1 ? 'View photo' : `See all ${gallery.length} photos`)),
          h('main', { className: 'dh-lp-main' },
            h('p', { className: 'dh-lp-status' }, h('span', { className: 'dh-lp-dot', 'aria-hidden': 'true' }), l.purpose === 'buy' ? 'For sale' : 'For rent',
              l.negotiable && h('span', { className: 'dh-lp-pill' }, 'Price negotiable'),
              agent ? [verifiedBadge(h, 'sm', 'badge'), checkMark(h, l, 'check')] : h('span', { className: 'dh-lp-pill is-verified' }, '✓ Verified owner')),
            h('div', { className: 'dh-lp-headline' },
              h('p', { className: 'dh-lp-price' }, d.ownerPriceText(l)),
              facts.length > 0 && h('ul', { className: 'dh-lp-facts' }, facts.map(([v, u], n) => h('li', { key: n }, h('strong', null, v), u ? ' ' + u : '')))),
            h('h1', { id: 'dh-lp-title', className: 'dh-lp-title' }, l.title),
            h('p', { className: 'dh-lp-address' }, place),
            chips.length > 0 && h('ul', { className: 'dh-lp-chips' }, chips.map(([a, b], n) => h('li', { key: n }, h('strong', null, a), b && h('span', null, b)))),

            h('section', { className: 'dh-lp-section' },
              h('h2', null, 'Facts & features'),
              h('div', { className: 'dh-lp-groups' }, factGroups(l, d.CATEGORY).map(([title, rows]) => {
                // Interior and Property rows carry an icon before the label; the terms groups are plain words and money.
                const icons = title === 'Interior' || title === 'Property';
                return h('div', { key: title, className: 'dh-lp-group' },
                  h('h3', null, title),
                  h('dl', null, rows.flatMap(([k, v]) => [h('dt', { key: k + 't' }, icons && factIcon(h, rowIconName(k)), k), h('dd', { key: k + 'd' }, v)])));
              })),
              chipGroups(l).map(([title, items]) => h('div', { key: title, className: 'dh-lp-group dh-lp-features' },
                h('h3', null, title), h('ul', { className: 'dh-lp-tags' }, items.map(f => h('li', { key: f }, itemIconName(f) && factIcon(h, itemIconName(f)), f)))))),

            plan && h('section', { className: 'dh-lp-section' },
              h('h2', null, 'Floor plan'),
              h('button', { type: 'button', className: 'dh-lp-plan', onClick: () => setLightbox(gallery.length - 1) }, h('img', { src: plan, alt: `Floor plan of ${l.title}`, loading: 'lazy' }))),

            Number(l.price) > 0 && h('section', { className: 'dh-lp-section' },
              h('h2', null, l.purpose === 'buy' ? 'Monthly cost estimate' : 'Move-in cost'),
              l.purpose === 'buy' ? h(Calculator, { listing: l }) : h(MoveIn, { listing: l })),

            h('section', { className: 'dh-lp-section' },
              h('h2', null, 'Location'),
              h('p', { className: 'dh-lp-address' }, place),
              h('div', { className: 'dh-lp-map' }, h('iframe', { title: `Map of ${place}`, loading: 'lazy', referrerPolicy: 'no-referrer',
                src: 'https://maps.google.com/maps?q=' + encodeURIComponent(mapQuery) + '&z=14&output=embed' })),
              h('a', { className: 'dh-text-button', href: 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(mapQuery), target: '_blank', rel: 'noopener noreferrer' }, 'Open in Google Maps')),

            h('section', { className: 'dh-lp-section' },
              h('h2', null, 'Listed by'),
              h('div', { className: 'dh-lp-lister' },
                h('span', { className: 'dh-lp-avatar', 'aria-hidden': 'true' }, String(lister).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')),
                h('div', null, h('strong', null, lister), h('p', null, agent ? 'Enquiries go through DwellHunt' : '✓ Verified owner · DwellHunt handles every enquiry'),
                  agent && l.agentId && h('button', { type: 'button', className: 'dh-ap-link', onClick: () => { location.hash = 'agent=' + l.agentId; } }, `View ${lister}’s profile →`))),
              h('details', { className: 'dh-ol-verified' }, h('summary', null, agent ? 'What does “verified agent” mean?' : 'What does “verified owner” mean?'),
                h('p', null, agent ? 'DwellHunt verified this agent’s details before approving their account. ' + (isChecked(l) ? 'Our team also reviewed this listing before it went live.'
                  : 'Listings marked “Verified property” were also reviewed by our team.') + ' This is not a legal title check.'
                  : 'DwellHunt spoke to the owner by phone and saw one proof of ownership, such as a utility bill, rates notice or deed page. This is not a legal title check.')),
              h('p', { className: 'dh-ol-diligence' }, 'DwellHunt checks who is listing a property but does not guarantee title, boundaries or approvals. Before paying any money, have a lawyer check the deed and do a title search.'),
              h('p', { className: 'dh-lp-guide' }, 'Guide: ', h('a', { href: './guides/' + guideFor(l)[0] + '.html' }, guideFor(l)[1] + ' →')),
              h('p', { className: 'dh-lp-fine' }, [listedAgo(l.publishedAt), `Ref ${l.reference}`].filter(Boolean).join(' · ')),
              h(ReportListing, { key: l.reference, listing: l })),

            others.length > 0 && h('section', { className: 'dh-lp-section' },
              h('h2', null, 'More listings'),
              h('div', { className: 'dh-lp-others' }, others.slice(0, 3).map(o => h('button', { key: o.reference, type: 'button', className: 'dh-lp-other', onClick: () => onOpen(o.reference) },
                h('img', { src: d.safeImage(o.photos[0] && o.photos[0].url), alt: '', loading: 'lazy' }),
                h('strong', null, d.ownerPriceText(o)), h('span', null, d.ownerFacts(o).join(' · ')), h('span', null, titleCase(d.ownerPlace(o))))))))),

          h('aside', { className: 'dh-lp-aside' }, h(ContactCard, { listing: l, ways })))),
      // Phone bar, always on screen: Call and WhatsApp when there are numbers, and Message / Enquire (the enquiry form).
      // Without numbers it shows who answers (agent) or the price (owner) beside the form button.
      h('div', { className: 'dh-lp-mobilebar' + (ways.chat || ways.call ? ' has-ways' : '') },
        (ways.chat || ways.call) ? null : agent ? h('span', { className: 'dh-lp-mb-who' },
          h('span', { className: 'dh-lp-mb-avatar', 'aria-hidden': 'true' }, who && d.safeImage(who.logo) ? h('img', { src: who.logo, alt: '' })
            : String(whoName).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('')),
          h('span', null, h('strong', null, whoName), h('small', null, d.ownerPriceText(l))))
          : h('span', null, h('strong', null, d.ownerPriceText(l))),
        h('span', { className: 'dh-lp-mb-actions' },
          ways.call && h('a', { className: 'dh-button dh-call-button', href: ways.call, 'aria-label': `Call ${ways.name}` }, icon('call'), 'Call'),
          ways.chat && h('a', { className: 'dh-button dh-wa-button', href: ways.chat, target: '_blank', rel: 'noopener noreferrer', 'aria-label': `WhatsApp ${ways.name}` }, icon('wa'), 'WhatsApp'),
          h('a', { className: 'dh-button dh-enquiry-button', href: '#dh-lp-contact', onClick: e => { e.preventDefault(); document.getElementById('dh-lp-contact')?.scrollIntoView({ behavior: 'smooth' }); } }, agent ? 'Message' : 'Enquire'))),
      lightbox >= 0 && h(Lightbox, { photos: gallery, start: lightbox, title: l.title, onClose: () => setLightbox(-1) }));
  };
}
