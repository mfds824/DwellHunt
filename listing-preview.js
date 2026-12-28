/* "See it as a buyer": the last step of the listing form shows the seller the real pages, not a drawing of them. A frame
 * opens this same website with ?buyer-preview=1 and takes the unsent listing from the form around it, so the card and the
 * full page are drawn by the very code buyers get. Only our own form can hand a listing over (the browser blocks other
 * sites), nothing is stored, and nothing in the frame can be sent. */
import { loadDeedArt, deedFrame, deedSeal } from './deed-art.js?v=20261223-nl1';
export const PREVIEW_REF = 'PREVIEW';
/** Inside the frame: the seller's unsent listing. Everywhere else: null. */
export function buyerPreview(w = globalThis.window) {
  try { return w && w.parent !== w && /[?&]buyer-preview=1(&|$)/.test(w.location.search) ? w.parent.dhBuyerPreview || null : null; } catch { return null; }
}
/** A photo or video still on the seller's own device. */
export const previewFile = (url, w = globalThis.window) => typeof url === 'string' && !!w && url.startsWith('blob:' + w.location.origin + '/') && !!buyerPreview(w);

/** The listing as the feed would give it once it is live. `pub` is publicOwnerListing(d): no private detail goes in. */
export function previewListing(d, pub, agent, publishNow = false) {
  const file = p => (p && (p.previewUrl || p.url)) || '', { videoViewing, ...rest } = pub, a = agent && agent.agent, direct = !a && pub.purpose === 'rent';
  return { ...rest, reference: PREVIEW_REF, preview: true, publishedAt: new Date().toISOString(), photos: d.photos.map((p, i) => ({ url: file(p), alt: `Property photo ${i + 1}` })).filter(p => p.url),
    floorPlan: file(d.floorPlan) || null, ...(file(d.tourVideo) ? { tourVideo: file(d.tourVideo) } : {}), checked: !a || !publishNow, verified: !a || !publishNow,
    ...(a ? { listedBy: 'agent', agentId: a.id, contact: { via: 'DwellHunt', displayName: a.agency || 'DwellHunt agent' } }
      : direct ? { contact: { via: 'owner', displayName: pub.contact.displayName, phone: String(d.phone || '').replace(/\D/g, '') } } : { videoViewing: true }) };
}
/** Inside the frame: buttons that would send, call or leave only say that this is a preview. */
export function holdPreview() {
  if (!buyerPreview() || document.documentElement.dataset.held) return;
  document.documentElement.dataset.held = 'yes';
  // Moving to a part of the page, or into it, must not also move the form around the frame.
  const focus = HTMLElement.prototype.focus;
  HTMLElement.prototype.focus = function (options) { focus.call(this, { ...options, preventScroll: true }); };
  Element.prototype.scrollIntoView = function (options) {
    const page = this.closest('.dh-lp'), box = page || document.scrollingElement;
    box.scrollTo({ top: box.scrollTop + this.getBoundingClientRect().top - (page ? page.getBoundingClientRect().top + 60 : 0), behavior: (options && options.behavior) || 'auto' });
  };
  let timer = 0;
  const say = () => {
    let note = document.querySelector('.dh-preview-note');
    if (!note) { note = document.createElement('p'); note.className = 'dh-preview-note'; note.setAttribute('role', 'status'); document.body.append(note); }
    note.textContent = 'This is a preview. Nothing is sent.'; note.classList.add('is-on'); clearTimeout(timer); timer = setTimeout(() => note.classList.remove('is-on'), 2600);
  };
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); say(); };
  window.addEventListener('submit', stop, true);
  window.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('a[href], .lx-save, .dh-icon-button, .dh-lp-bar-actions .dh-line');
    if (el && !(el.getAttribute('href') || '').startsWith('#')) stop(e);
  }, true);
}

/** What a full listing has: [done, what is there, what to add, the form step]. Only things the form really asks for. */
export function listingChecks(d, rules = {}) {
  const sale = d.selection.listingPurpose === 'buy', n = (list = []) => list.length, photos = n(d.photos);
  return [[photos >= 5, `${photos} photos`, photos === 1 ? 'You have 1 photo. Add up to 8.' : `You have ${photos} photos. Add up to 8.`, 4],
    [String(d.description || '').trim().length >= 200, 'A full description', 'Write a little more about the home', 4],
    [!!d.tourVideo, 'A home tour video', 'Add a short home tour video', 4], [!!d.floorPlan, 'A floor plan', 'Add a floor plan', 4],
    d.locationPrecision !== 'district' && [n(d.nearby) >= 3, 'Places nearby', 'Add places nearby, such as schools and shops', 4],
    [n(d.features) >= 3, `${n(d.features)} features`, 'Add at least 3 features', 2], [!!d.view, 'The view', 'Add the view', 2],
    sale ? rules.homeFacts && [!!d.yearBuilt && !!d.roadWidth, 'Year built and road width', 'Add the year built and road width', 2] : [!!d.petsAllowed, 'Pets', 'Say if pets are allowed', 3]].filter(Boolean);
}

const WORD = { apartment: 'apartment', annex: 'annex', villa: 'villa', mansion: 'mansion' };
export function createListingPreview(React) {
  const h = React.createElement, frameUrl = () => location.pathname + '?buyer-preview=1';
  /** listing = previewListing(...); onPhotos opens the photo step. */
  return function ListingPreview({ listing, onPhotos }) {
    const [open, setOpen] = React.useState(false), [scene, setScene] = React.useState('card'), [device, setDevice] = React.useState('phone'), [full, setFull] = React.useState(false), [ready, setReady] = React.useState(false), [room, setRoom] = React.useState(0);
    const box = React.useRef(null), frame = React.useRef(null), want = React.useRef('card'), stage = React.useRef(null), rent = listing.purpose === 'rent', person = !rent ? 'buyer' : listing.rentalType === 'short-stay' ? 'guest' : 'renter', people = person + 's';
    window.dhBuyerPreview = listing; // read by the frame while it loads
    React.useEffect(() => { loadDeedArt(); return () => { delete window.dhBuyerPreview; }; }, []);
    React.useEffect(() => {
      if (!box.current || typeof ResizeObserver !== 'function') return undefined;
      const watch = new ResizeObserver(([e]) => setRoom(Math.round(e.contentRect.width))); watch.observe(box.current); return () => watch.disconnect();
    }, []);
    React.useEffect(() => {
      if (!full) return undefined;
      const key = e => { if (e.key === 'Escape') setFull(false); };
      document.addEventListener('keydown', key); document.body.style.overflow = 'hidden'; return () => { document.removeEventListener('keydown', key); document.body.style.overflow = ''; };
    }, [full]);
    const place = (listing.location || {}).city || (listing.location || {}).district || '';
    if (!listing.photos.length) return h('section', { className: 'bp is-empty' }, h('h3', null, 'Add a photo to see your page'), h('p', null, `Your listing page is built around your photos.`), h('button', { type: 'button', className: 'bp-gold', onClick: onPhotos }, 'Add photos'));
    const go = next => { want.current = next; setScene(next); if (!ready) return; try { const w = frame.current.contentWindow; w.location.hash = next === 'page' ? 'owner-listing=' + PREVIEW_REF : 'homes'; } catch { /* still loading */ } };
    // A buyer who taps the card inside the frame moves to the full page, so the buttons follow what is on screen.
    const loaded = () => { setReady(true); try { const w = frame.current.contentWindow; const see = () => setScene(w.document.querySelector('.dh-lp') ? 'page' : 'card'); new w.MutationObserver(see).observe(w.document.body, { childList: true, subtree: true }); see(); if (want.current === 'page') w.location.hash = 'owner-listing=' + PREVIEW_REF; } catch { /* not ours */ } };
    const wide = device === 'computer' && (full || room >= 560), w = wide ? 1280 : 390, tall = wide ? 800 : 740, scale = room ? Math.min(1, room / (w + (wide ? 0 : 20))) : 1;
    const pick = (now, value, label, act) => h('button', { type: 'button', 'aria-pressed': now === value, onClick: () => act(value) }, label);
    return h('section', { className: 'bp' + (open ? ' is-open' : '') + (full ? ' is-full' : ''), 'aria-labelledby': 'bp-title', ref: stage },
      h('div', { className: 'bp-letter', inert: open }, deedFrame(h),
        h('p', { className: 'bp-over' }, 'Your listing is ready'),
        h('h3', { id: 'bp-title' }, `Your ${WORD[listing.category] || 'home'}${place ? ' in ' + place : ''}, through a ${person}’s eyes`),
        h('p', null, `This is the page ${people} will open. Walk through it as if you were looking for a home.`),
        h('button', { type: 'button', className: 'bp-gold', onClick: () => { setOpen(true); setTimeout(() => stage.current?.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 80); } }, 'Open my listing'), deedSeal(h)),
      h('div', { className: 'bp-show', inert: !open },
        h('div', { className: 'bp-bar' },
          h('div', { className: 'bp-tabs', role: 'group', 'aria-label': 'What to look at' }, pick(scene, 'card', 'On the homepage', go), pick(scene, 'page', 'Your full page', go)),
          h('div', { className: 'bp-tabs is-small', role: 'group', 'aria-label': 'Screen size' }, (full || room >= 560) && [['phone', 'Phone'], ['computer', 'Computer']].map(([v, t]) => h(React.Fragment, { key: v }, pick(device, v, t, setDevice))),
            h('button', { type: 'button', onClick: () => setFull(!full) }, full ? 'Back to my form' : 'Full screen'))),
        h('p', { className: 'bp-tip' }, scene === 'card' ? `This is how ${people} first meet your home. Tap “View home” to go in.` : 'Scroll and tap, just as they will. Nothing here is sent.'),
        h('div', { className: 'bp-room', ref: box },
          h('div', { className: 'bp-device' + (wide ? ' is-wide' : ''), style: full ? undefined : { width: (w + (wide ? 0 : 20)) * scale, height: (tall + (wide ? 0 : 20)) * scale } },
            !ready && h('p', { className: 'bp-wait', role: 'status' }, 'Opening your page…'),
            h('iframe', { ref: frame, src: frameUrl(), title: `Your listing as ${people} see it`, onLoad: loaded, style: full ? undefined : { width: w, height: tall, transform: `scale(${scale})` } }))),
        h('p', { className: 'bp-tip' }, `On the live page, ${people} also see ${rent ? '' : 'a tool to plan their payments, '}answers to common questions and more listings.`)));
  };
}
/** How complete the listing is, with a way back to what is missing. */
export function createListingChecks(React) {
  const h = React.createElement;
  return function ListingChecks({ checks, onGo }) {
    const done = checks.filter(([ok]) => ok), todo = checks.filter(([ok]) => !ok);
    return h('section', { className: 'bp-checks', 'aria-labelledby': 'bp-checks-title' },
      h('h3', { id: 'bp-checks-title' }, todo.length ? `${done.length} of ${checks.length} parts are complete` : 'Every part of your listing is complete'),
      h('div', { className: 'bp-meter', 'aria-hidden': 'true' }, checks.map((_, i) => h('i', { key: i, className: i < done.length ? 'is-on' : '' }))),
      todo.length > 0 && h('p', null, 'Each part answers a question before anyone has to ask. You can send it now, or add more first.'),
      todo.length > 0 && h('ul', null, todo.slice(0, 3).map(([, , text, step]) => h('li', { key: text }, h('span', null, text), h('button', { type: 'button', onClick: () => onGo(step), 'aria-label': 'Add: ' + text }, 'Add')))));
  };
}
/** What follows once the owner presses Send. */
export function nextSteps(h, direct) {
  const steps = [['We call you', 'You get an email with your reference number. Within 1 working day we call or WhatsApp you to check the listing. Please have one proof of ownership ready, such as a utility bill or a deed page.'],
    ['Your home goes live', 'The page above is open to everyone for 1 month. We remind you before it ends.'],
    direct ? ['Renters contact you', 'They call or WhatsApp you directly, and you choose who comes to see it.'] : ['You hear from checked buyers', 'We check each enquiry first and pass on the genuine ones. Your phone number stays private.']];
  return h('section', { className: 'bp-next', 'aria-labelledby': 'bp-next-title' }, h('h3', { id: 'bp-next-title' }, 'After you press Send'),
    h('ol', null, steps.map(([title, text]) => h('li', { key: title }, h('strong', null, title), h('p', null, text)))), h('p', { className: 'bp-calm' }, 'Nothing is public until we have spoken with you.'));
}
