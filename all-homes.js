/* The "All homes" page (#homes). The search is one sentence a visitor completes, and the prices are a street at night:
 * every house stands at its price, and the houses that fit have their lights on. The address keeps the whole search, so it
 * can be sent to family. Homes come in the order the visitor chooses; nothing is mixed in between them. */
import { isExample } from './demo-homes.js?v=20261229-sm1';
import { comparisonPriceLKR } from './homepage-search.js?v=20261228-al2';

export const PAGE = 24, STEPS = 28;
const DEALS = [['buy', 'buy'], ['rent', 'rent'], ['stay', 'stay in']], SORTS = [['new', 'Newest first'], ['low', 'Lowest price first'], ['high', 'Highest price first']];
const TYPES = [['apartment', 'an apartment', 'apartments'], ['annex', 'an annex', 'annexes'], ['villa', 'a villa', 'villas'], ['mansion', 'a mansion', 'mansions']];
export const emptyQuery = () => ({ deal: 'buy', type: '', place: '', beds: 0, from: 0, to: STEPS, sort: 'new' });

/** "#homes?deal=rent&type=villa…" and back. Anything unknown is dropped. */
export function queryFromHash(hash) {
  const m = /^#homes(?:\?(.*))?$/.exec(String(hash || '')); if (!m) return null;
  let p; try { p = new URLSearchParams(m[1] || ''); } catch { return emptyQuery(); }
  const q = emptyQuery(), step = (v, other) => /^\d{1,2}$/.test(v || '') && +v <= STEPS ? +v : other;
  if (DEALS.some(([k]) => k === p.get('deal'))) q.deal = p.get('deal');
  if (TYPES.some(([k]) => k === p.get('type'))) q.type = p.get('type');
  if (/^[dc]:[\p{L}\p{N} .'()/-]{2,60}$/u.test(p.get('place') || '')) q.place = p.get('place');
  if (/^[1-6]$/.test(p.get('beds') || '')) q.beds = +p.get('beds');
  if (SORTS.some(([k]) => k === p.get('sort'))) q.sort = p.get('sort');
  q.from = step(p.get('from'), 0); q.to = step(p.get('to'), STEPS); if (q.from >= q.to) { q.from = 0; q.to = STEPS; }
  return q;
}
export function hashFromQuery(q) {
  const base = emptyQuery(), p = new URLSearchParams(); Object.keys(base).forEach(k => { if (q[k] !== base[k]) p.set(k, q[k]); });
  return 'homes' + (String(p) ? '?' + p : '');
}
/** A search made on the homepage, carried over to this page. */
export function queryFromSearch(search, purpose) {
  const q = emptyQuery(), s = search || {}; q.deal = (s.purpose || purpose) === 'rent' ? 'rent' : 'buy';
  if (TYPES.some(([k]) => k === s.category)) q.type = s.category; if (/^[1-6]$/.test(s.bedrooms || '')) q.beds = +s.bedrooms;
  return q;
}

const deal = l => l.purpose === 'buy' ? 'buy' : l.rentalType === 'short-stay' ? 'stay' : 'rent';
/** What the street compares: the full price, the rent for a month, or one night. */
export const priceOf = l => { const v = deal(l) === 'stay' ? ((l.currency || 'LKR') === 'LKR' ? Number(l.price) : NaN) : comparisonPriceLKR({ ...l, price: Number(l.price) > 0 ? Number(l.price) : null }); return Number.isFinite(v) && v > 0 ? v : null; };
const inPlace = (l, place) => !place || String((l.location || {})[place[0] === 'd' ? 'district' : 'city'] || '').toLowerCase() === place.slice(2).toLowerCase();

/** The ends of the street for one kind of deal. Steps grow with the price, so cheap and costly homes both have room. */
export function street(list) {
  const prices = list.map(priceOf).filter(Boolean); if (!prices.length) return null;
  let low = Math.min(...prices), high = Math.max(...prices); if (high / low < 1.5) { low *= .8; high *= 1.25; }
  const at = step => low * Math.pow(high / low, step / STEPS), step = price => Math.max(0, Math.min(STEPS - 1, Math.floor(Math.log(price / low) / Math.log(high / low) * STEPS + 1e-9)));
  return { at, step };
}
/** Everything one search needs: homes that fit, homes on the street, and how many each choice would leave. */
export function look(all, q) {
  const list = all.filter(l => deal(l) === q.deal), road = street(list), beds = l => Number(l.bedrooms) || 0;
  const priced = l => { if (q.from === 0 && q.to === STEPS) return true; const p = priceOf(l); if (!p || !road) return false; const s = road.step(p); return s >= q.from && s < q.to; };
  const fits = (l, skip) => (skip === 'type' || !q.type || l.category === q.type) && (skip === 'place' || inPlace(l, q.place)) && (skip === 'beds' || beds(l) >= q.beds) && (skip === 'price' || priced(l));
  const count = (skip, test) => list.filter(l => fits(l, skip) && test(l)).length;
  const houses = Array(STEPS).fill(0); if (road) list.filter(l => fits(l, 'price')).forEach(l => { const p = priceOf(l); if (p) houses[road.step(p)]++; });
  const time = l => Date.parse(l.publishedAt || '') || 0, value = l => priceOf(l) ?? (q.sort === 'low' ? Infinity : -Infinity);
  // Real homes always come before samples, whatever the order.
  const found = list.filter(l => fits(l)).map((l, i) => ({ l, i })).sort((a, b) => isExample(a.l) - isExample(b.l) || !!a.l.sample - !!b.l.sample || (q.sort === 'new' ? time(b.l) - time(a.l) : q.sort === 'low' ? value(a.l) - value(b.l) : value(b.l) - value(a.l)) || a.i - b.i).map(x => x.l);
  const places = {}; list.filter(l => fits(l, 'place')).forEach(l => { const { district, city } = l.location || {}; if (!district) return; const d = places[district] ||= { n: 0, cities: {} }; d.n++; if (city && city !== district) d.cities[city] = (d.cities[city] || 0) + 1; });
  return { found, road, houses, places, types: Object.fromEntries(TYPES.map(([k]) => [k, count('type', l => l.category === k)])), anyType: count('type', () => true), anyPlace: count('place', () => true), beds: [0, 1, 2, 3, 4, 5, 6].map(n => count('beds', l => beds(l) >= n)), deals: Object.fromEntries(DEALS.map(([k]) => [k, all.filter(l => deal(l) === k).length])) };
}
/** 23,482,113 → "23M", 187,400 → "185,000": a price for a sign on the street, not for a contract. */
export function sign(n) { if (!(n > 0)) return ''; if (n >= 1e6) return (n >= 1e7 ? Math.round(n / 1e6) : Math.round(n / 1e5) / 10) + 'M'; const unit = n >= 1e5 ? 5000 : n >= 1e4 ? 1000 : 100; return (Math.round(n / unit) * unit).toLocaleString('en-US'); }

export function createAllHomes(React, { sized, safeImage, ownerPriceText, ownerPlace, ownerFacts, isAgentListing, offersVideo, closest }) {
  const h = React.createElement, homes = n => `${n.toLocaleString('en-US')} home${n === 1 ? '' : 's'}`;
  const line = (d, size = 24) => h('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true' }, h('path', { d }));
  /** One house on the street: taller where more homes share the price. Its windows light up when it fits. */
  const House = ({ n, most, on, i }) => { if (!n) return h('i', { className: 'ah-gap' }); const floors = Math.max(1, Math.round(n / most * 7));
    return h('i', { className: 'ah-house' + (on ? ' is-lit' : ''), style: { '--late': (i % 7) * 35 + 'ms' } }, h('b'), ...Array.from({ length: floors }, (_, k) => h('u', { key: k }))); };

  return function AllHomes({ listings, start, saved, onSave, onOpen, onClose, covered }) {
    const [q, setQ] = React.useState(start), [shown, setShown] = React.useState(PAGE), [copied, setCopied] = React.useState(''), page = React.useRef(null), grid = React.useRef(null);
    const seen = React.useMemo(() => look(listings, q), [listings, q]), { found, road, houses } = seen, most = Math.max(1, ...houses);
    const change = part => { setShown(PAGE); setQ(old => { const next = { ...old, ...part }; if (part.deal) { next.from = 0; next.to = STEPS; } history.replaceState(null, '', '#' + hashFromQuery(next)); return next; }); };
    React.useEffect(() => { document.documentElement.classList.add('ah-open'); page.current?.focus({ preventScroll: true }); return () => document.documentElement.classList.remove('ah-open'); }, []);
    React.useEffect(() => { if (covered) return undefined; const key = e => { if (e.key === 'Escape') onClose(); }; document.addEventListener('keydown', key); return () => document.removeEventListener('keydown', key); }, [covered]);
    const near = found.length ? [] : closest(listings, q), show = found.length ? found.slice(0, shown) : near;
    const pick = (label, value, onChange, options, wide) => h('label', { className: 'ah-pick' + (wide ? ' is-wide' : '') }, h('span', { className: 'dh-sr-only' }, label), h('select', { value, onChange: e => onChange(e.target.value) }, options));
    // The choice in use reads as part of the sentence, so only the other choices carry their number of homes.
    const chosen = [q.deal, q.type, q.place, String(q.beds)], opt = (value, text, n) => h('option', { key: value, value, disabled: n === 0 && String(value) !== '' && !chosen.includes(value) }, n === undefined || chosen.includes(value) ? text : `${text} (${n})`);
    const districts = Object.entries(seen.places).sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
    const copy = async () => { try { if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title: 'Homes on DwellHunt', url: location.href }); return; } await navigator.clipboard.writeText(location.href); setCopied('Link copied'); } catch { setCopied(''); } setTimeout(() => setCopied(''), 2500); };
    const more = () => { const first = shown; setShown(n => n + PAGE); setTimeout(() => grid.current?.children[first]?.querySelector('button')?.focus({ preventScroll: true }), 60); };
    const end = (which, step) => change(which === 'from' ? { from: Math.min(step, q.to - 1) } : { to: Math.max(step, q.from + 1) });
    const unit = { buy: '', rent: ' a month', stay: ' a night' }[q.deal], price = step => road ? 'LKR ' + sign(road.at(step)) : '', filtered = hashFromQuery({ ...q, deal: 'buy', sort: 'new' }) !== 'homes';
    const card = l => { const isSaved = saved.includes(l.reference), fresh = !isExample(l) && Date.now() - Date.parse(l.publishedAt || '') < 7 * 864e5;
      return h('li', { key: l.reference, className: 'ah-card' },
        h('button', { type: 'button', className: 'ah-open-home', onClick: () => onOpen(l.reference), 'aria-label': `${ownerPriceText(l)}, ${l.title}` },
          h('span', { className: 'ah-photo' }, h('img', { src: sized(safeImage(l.photos[0].url), 800), alt: '', loading: 'lazy', width: 800, height: 600 }), (isExample(l) || l.underOffer || fresh) && h('em', null, isExample(l) ? 'Sample' : l.underOffer ? 'Under offer' : 'New this week')),
          h('strong', null, ownerPriceText(l)), h('span', { className: 'ah-place' }, ownerPlace(l) || l.title), h('span', null, ownerFacts(l).join(' · ')),
          h('small', null, isExample(l) ? `An example, not for ${l.purpose === 'buy' ? 'sale' : 'rent'}` : (isAgentListing(l) ? 'Verified agent' : 'Verified owner') + (offersVideo(l) ? ' · See it on video first' : ''))),
        h('button', { type: 'button', className: 'ah-heart', 'aria-pressed': isSaved, 'aria-label': (isSaved ? 'Remove from saved: ' : 'Save ') + l.title, onClick: () => onSave(l.reference) }, line('M12 20S4 15 4 9.2A4.2 4.2 0 0 1 12 7a4.2 4.2 0 0 1 8 2.2C20 15 12 20 12 20z'))); };

    return h('div', { className: 'ah', ref: page, tabIndex: -1, role: 'dialog', 'aria-modal': !covered, 'aria-labelledby': 'ah-title', inert: covered },
      h('div', { className: 'ah-bar' }, h('button', { type: 'button', onClick: onClose }, line('M19 12H5M11 6l-6 6 6 6'), h('span', null, 'Home page')), h('b', null, 'DwellHunt'), h('button', { type: 'button', onClick: copy }, copied || ['Share', h('span', { key: 's' }, ' this search')])),
      h('section', { className: 'ah-top' },
        h('h1', { id: 'ah-title', className: 'dh-sr-only' }, 'All homes'),
        h('div', { className: 'ah-say' }, 'I want to ', pick('Buy, rent or stay', q.deal, v => change({ deal: v }), DEALS.map(([k, t]) => opt(k, t, seen.deals[k]))), ' ',
          pick('Kind of home', q.type, v => change({ type: v }), [opt('', 'any home'), ...TYPES.map(([k, t]) => opt(k, t, seen.types[k]))]), ' in ',
          pick('Place', q.place, v => change({ place: v }), [opt('', 'all of Sri Lanka'), q.place && !districts.some(([d, x]) => 'd:' + d === q.place || Object.keys(x.cities).some(c => 'c:' + c === q.place)) && opt(q.place, q.place.slice(2), 0),
            ...districts.map(([d, x]) => h('optgroup', { key: d, label: d }, opt('d:' + d, Object.keys(x.cities).length ? `all of ${d} district` : d, x.n), Object.entries(x.cities).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([c, n]) => opt('c:' + c, c, n))))], true), ' with ',
          pick('Bedrooms', String(q.beds), v => change({ beds: +v }), ['any number of', '1 or more', '2 or more', '3 or more', '4 or more', '5 or more', '6 or more'].map((t, n) => opt(String(n), t, n ? seen.beds[n] : undefined))), ' bedrooms.')),
      road && h('section', { className: 'ah-street', 'aria-label': 'Price' },
        h('p', { className: 'ah-lights', role: 'status' }, h('b', null, found.length ? homes(found.length) : 'No home'), found.length === 0 ? ' fits all of it yet, so the street is dark.' : found.length === 1 ? ' fits. Its lights are on.' : ' fit. Their lights are on.'),
        h('div', { className: 'ah-road' }, h('i', { className: 'ah-moon', 'aria-hidden': 'true' }), h('div', { className: 'ah-houses', 'aria-hidden': 'true' }, houses.map((n, i) => h(House, { key: i, n, most, i, on: i >= q.from && i < q.to }))),
          h('div', { className: 'ah-gates', style: { '--a': q.from / STEPS, '--b': q.to / STEPS } },
            [['from', 'Lowest price'], ['to', 'Highest price']].map(([k, t]) => h('input', { key: k, type: 'range', min: 0, max: STEPS, step: 1, value: q[k], 'aria-label': t, 'aria-valuetext': price(q[k]) + unit, onChange: e => end(k, +e.target.value) })))),
        h('div', { className: 'ah-signs' }, h('span', null, price(q.from) + unit), h('span', null, 'Slide the gates to set your price'), h('span', null, price(q.to) + unit))),
      h('section', { className: 'ah-list' },
        h('div', { className: 'ah-order' }, h('p', null, found.length ? `Showing ${Math.min(shown, found.length)} of ${homes(found.length)}` : near.length ? 'Nothing fits all of it yet. These come closest.' : 'Nothing fits yet.'),
          filtered && h('button', { type: 'button', className: 'dh-line', onClick: () => change({ ...emptyQuery(), deal: q.deal }) }, 'Clear my choices'),
          found.length > 1 && h('label', null, 'Order ', h('select', { value: q.sort, onChange: e => change({ sort: e.target.value }) }, SORTS.map(([k, t]) => opt(k, t))))),
        h('ul', { className: 'ah-grid', ref: grid }, show.map(card)),
        shown < found.length && h('div', { className: 'ah-more' }, h('i', { 'aria-hidden': 'true' }, h('b', { style: { width: shown / found.length * 100 + '%' } })), h('button', { type: 'button', onClick: more }, `Show ${Math.min(PAGE, found.length - shown)} more`))));
  };
}
