// Places near a home: chosen by the lister, saved with the listing and shown as boxes with an icon on the listing page.
// The names to choose from are a separate file (nearby-places.js), read only when someone writes a listing.
import { normalizeLocation } from './homepage-search.js?v=20261126-q1';
import { factIcon } from './fact-icons.js?v=20261227-nb1';

/** What buyers and tenants ask about most comes first. The order is the same as the lists in nearby-places.js. */
export const NEARBY_KINDS = [['school', 'Schools', 'School', 'cap'], ['mall', 'Malls', 'Mall', 'bag'], ['market', 'Supermarkets', 'Supermarket', 'cart'],
  ['health', 'Hospitals', 'Hospital', 'hospital'], ['move', 'Transport', 'Transport', 'train'], ['park', 'Parks', 'Park or beach', 'tree'], ['gym', 'Gyms', 'Gym', 'dumbbell']]
  .map(([id, label, one, icon]) => ({ id, label, one, icon }));
export const MAX_NEARBY = 8;
/** Rounded on purpose: honest without a map pin, and exact distances to a few places would point to a hidden address. */
export const NEARBY_AWAY = [['500', 'Under 500 m'], ['1000', 'About 1 km'], ['2000', 'About 2 km'], ['3000', '3 km or more']];
const awayText = id => (NEARBY_AWAY.find(([a]) => a === id) || [])[1] || '';
const tidy = value => String(value ?? '').replace(/[<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
const contact = name => /\d{7}|@|https?:|www\./i.test(name.replace(/[\s-]/g, ''));
/** Known kinds and plain names only; the same rules as dhNearby_ in OwnerListings.gs. */
export function cleanNearby(value) {
  const seen = new Set();
  return (Array.isArray(value) ? value : []).map(p => ({ kind: p && p.kind, name: tidy(p && p.name), ...(p && awayText(p.away) ? { away: p.away } : {}) }))
    .filter(p => NEARBY_KINDS.some(k => k.id === p.kind) && p.name.length >= 3 && !contact(p.name) && !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase())).slice(0, MAX_NEARBY);
}
/** The area buyers can see. Empty when the lister shows only the district: names of places nearby would give the area away. */
export const publicArea = l => { const f = l.facts || {}; return tidy(f.location ? f.location.city : f.place && f.place === l.city ? f.place : ''); };
/** Known places near an area, one list for each kind. */
export function placesNear(areaLists, area) {
  const lists = [area, ...String(area).split(',')].map(x => areaLists(normalizeLocation(x))).find(x => x.length) || [];
  return NEARBY_KINDS.map((k, i) => ({ ...k, names: lists[i] || [] }));
}
/** One tap adds a place, a second tap takes it out. */
export function toggleNearby(list, place) {
  const clean = cleanNearby(list), same = p => p.name.toLowerCase() === place.name.toLowerCase();
  return clean.some(same) ? clean.filter(p => !same(p)) : cleanNearby([...clean, place]);
}
/** Opens the place in Google Maps, so a buyer can check how far it is. */
export const nearbyMapUrl = (place, area) => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent([place.name, area, 'Sri Lanka'].filter(Boolean).join(', '));

/** The boxes, as buyers see them. With `onRemove` each box has a remove button instead of the map link. */
export function nearbyBoxes(h, places, { area = '', onRemove, onAway, link = true } = {}) {
  const kindOf = id => NEARBY_KINDS.find(k => k.id === id);
  return h('ul', { className: 'dh-near-boxes' }, cleanNearby(places).map(p => { const k = kindOf(p.kind);
    const inside = [h('span', { key: 'i', className: 'dh-near-icon', 'aria-hidden': true }, factIcon(h, k.icon)), h('span', { key: 't', className: 'dh-near-name' }, h('small', null, k.one), h('strong', null, p.name),
      onAway ? h('select', { value: p.away || '', 'aria-label': 'How far is ' + p.name + '?', onChange: e => onAway(p, e.target.value) }, h('option', { value: '' }, 'How far?'), NEARBY_AWAY.map(([id, text]) => h('option', { key: id, value: id }, text)))
        : p.away && h('span', { className: 'dh-near-away' }, awayText(p.away)))];
    return h('li', { key: p.name }, onRemove ? h('div', null, inside, h('button', { type: 'button', 'aria-label': 'Remove ' + p.name, onClick: () => onRemove(p) }, '×'))
      : link ? h('a', { href: nearbyMapUrl(p, area), target: '_blank', rel: 'noopener noreferrer', title: 'See it in Google Maps' }, inside) : h('div', null, inside)); }));
}

/** Choosing the places, on the new listing form and in the agent's dashboard. */
export function createNearbyPicker(React) {
  const h = React.createElement;
  return function NearbyPicker({ area, places, onPlaces, home = 'home' }) {
    const [known, setKnown] = React.useState([]), [kind, setKind] = React.useState('school'), [own, setOwn] = React.useState('');
    React.useEffect(() => { let on = true; setKnown([]);
      if (area) import('./nearby-places.js?v=20261227-nb1').then(m => on && setKnown(placesNear(m.areaLists, area))).catch(() => {});
      return () => { on = false; }; }, [area]);
    if (!area) return h('p', { className: 'dh-desc-hint' }, 'This listing shows only the district, so places nearby are not shown. Their names would show people the area.');
    const full = places.length >= MAX_NEARBY, now = NEARBY_KINDS.find(k => k.id === kind), names = known.find(k => k.id === kind)?.names || [];
    const isOn = name => places.some(p => p.name.toLowerCase() === name.toLowerCase());
    const addOwn = () => { const next = cleanNearby([...places, { kind, name: own }]); if (next.length > places.length) { onPlaces(next); setOwn(''); } };
    return h('div', { className: 'dh-near', role: 'group', 'aria-label': 'Places near this ' + home },
      h('p', { className: 'dh-desc-hint' }, `Places in or near ${area}. Tap only the ones that are really close to this ${home}.`),
      h('div', { className: 'dh-near-kinds' }, NEARBY_KINDS.map(k => h('button', { key: k.id, type: 'button', 'aria-pressed': k.id === kind, onClick: () => setKind(k.id) }, factIcon(h, k.icon), k.label))),
      h('div', { className: 'dh-near-places' }, names.map(name => h('button', { key: name, type: 'button', 'aria-pressed': isOn(name), disabled: full && !isOn(name), onClick: () => onPlaces(toggleNearby(places, { kind, name })) }, (isOn(name) ? '✓ ' : '+ ') + name))),
      h('div', { className: 'dh-near-own' },
        h('input', { value: own, maxLength: 60, disabled: full, 'aria-label': `Another place (${now.one})`, placeholder: `Another place: ${now.one.toLowerCase()}`, onChange: e => setOwn(e.target.value), onKeyDown: e => { if (e.key === 'Enter') { e.preventDefault(); addOwn(); } } }),
        h('button', { type: 'button', disabled: full || !cleanNearby([{ kind, name: own }]).length, onClick: addOwn }, 'Add')),
      h('p', { className: 'dh-near-credit' }, full ? `${MAX_NEARBY} places are enough. Remove one to add another. ` : '', names.length ? ['Place names © ', h('a', { key: 'osm', href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener' }, 'OpenStreetMap contributors')] : ''),
      // Below the buttons, so nothing moves under the finger while tapping.
      places.length > 0 && h('strong', { className: 'dh-near-chosen' }, `Buyers will see (${places.length} of ${MAX_NEARBY})`),
      places.length > 0 && nearbyBoxes(h, places, { onRemove: p => onPlaces(toggleNearby(places, p)), onAway: (p, away) => onPlaces(cleanNearby(places.map(x => x.name === p.name ? { ...x, away } : x))) }),
      places.length > 0 && h('p', { className: 'dh-desc-hint' }, 'Check the distance by road in Google Maps. If you are not sure, leave it empty.'));
  };
}

/** The dashboard's version: nothing changes before "Save". */
export function createNearbyEditor(React) {
  const h = React.createElement, NearbyPicker = createNearbyPicker(React);
  return function NearbyEditor({ listing: l, busy, onSave }) {
    const saved = cleanNearby(l.nearby), [places, setPlaces] = React.useState(saved), area = publicArea(l), changed = JSON.stringify(places) !== JSON.stringify(saved);
    return h('div', { className: 'dh-desc is-open' },
      h(NearbyPicker, { area, places, onPlaces: setPlaces, home: l.category === 'land' ? 'land' : 'home' }),
      area && h('div', { className: 'dh-desc-row' }, h('button', { type: 'button', className: 'dh-agent-primary', disabled: busy || !changed, onClick: () => onSave(places) }, busy ? 'Saving…' : 'Save places'),
        changed && h('button', { type: 'button', className: 'dh-agent-link', disabled: busy, onClick: () => setPlaces(saved) }, 'Undo')));
  };
}
