// Writing the description, on the new listing form and in the agent's dashboard. It suggests sentences from the facts of the listing and from
// two things only the agent knows. No AI service is used, nothing is invented and nothing is saved before "Save".
import { spellingFixes, applySpellingFixes } from './spelling.js?v=20261218-s1';

const tidy = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const and = list => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
const lower = value => /^[A-Z][a-z]/.test(value) ? value[0].toLowerCase() + value.slice(1) : value;
const upper = value => value ? value[0].toUpperCase() + value.slice(1) : '';
const ordinal = n => { const t = n % 100; return n + (t > 10 && t < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'); };
const plain = value => tidy(value).replace(/[•]/g, '').replace(/[.,;!\s]+$/, '');
/** The agent's words as the end of our sentence: a repeated start is dropped, and only a small first word loses its capital, so names keep theirs. */
const SMALL = /^(The|An?|Its?|Our|Your|All|Every|How|Morning|Evening|Natural|Large|Big|Quiet|Calm|Easy|Private|Open|High|Lovely|Beautiful|Great)\b/;
const ending = (value, start) => { const t = plain(value).replace(start, ''); return SMALL.test(t) ? lower(t) : t; };
const bestOf = value => ending(value, /^((the )?best (thing|part)( about (this|the) (home|land))?( is)?:?|it is|it's|we like)\s+/i);
const placesOf = value => { const t = ending(value, /^((it|this home|the home|the land) is |it's )?((very )?(close to|near(by)?( to)?|next to)):?\s+/i); return / and | & /i.test(t) ? t : and(t.split(/\s*,\s*/).filter(Boolean)); };
const TYPES = { apartment: 'apartment', house: 'house', villa: 'villa', annex: 'annex', room: 'room', commercial: 'commercial space', land: 'land' };
const FURNISHED = { 'fully-furnished': 'fully furnished', 'semi-furnished': 'partly furnished', unfurnished: 'unfurnished' };
const VIEW = { sea: 'a sea view', lake: 'a lake view', city: 'a city view', golf: 'a golf course view', garden: 'a garden view', pool: 'a pool view', mountain: 'a mountain view', paddy: 'a paddy field view' };

// The automatic list of facts older listings have after the words. The listing page shows these facts by itself.
const AUTO = /^(\d[\d,.]* (bedroom|bathroom|parking space|sqft|sqm|perches|acres?)s?|(attached|shared) bathroom|(furnishing|condition|floor|features|asking price|nightly rate|rent|availability|minimum stay|minimum lease|advance|security deposit|suits|included|other charges|kitchen): .*|.* view|price is negotiable|no advance required|check-in from .*|available from .*|no pets|pets allowed|separate electricity and water meters|maintenance charges included in the rent|own separate entrance|shared entrance with the main house|the owner lives in the main house|upper floor of a house|ground floor, attached to a house|separate building on the same land|sold together with the main house|annex only, .*)$/i;
/** The part buyers read, without the automatic facts. A point the agent added to that list by hand is kept as a sentence. */
export function ownWords(description) {
  const [words, ...points] = String(description || '').replace(/\r/g, '').split('•');
  const own = points.map(plain).filter(p => p && !AUTO.test(p));
  return [words.trim(), own.length ? own.map(upper).join('. ') + '.' : ''].filter(Boolean).join('\n\n');
}
/** The one automatic sentence every listing starts with. */
export const isStarter = text => /^An? [^.\n]*, offered for (sale|rent|short stays) by its owner and verified by DwellHunt\.$/.test(tidy(text));

const homeName = l => {
  const f = l.facts || {}, type = f.apartmentType === 'studio' ? 'studio apartment' : TYPES[l.category] || 'home';
  return (Number(f.bedrooms) > 0 && f.apartmentType !== 'studio' && l.category !== 'land' ? `${Number(f.bedrooms)}-bedroom ` : '') + type;
};
const an = words => (/^([aeiou]|8|11\b|18\b)/i.test(words) ? 'an ' : 'a ') + words;
/** What the listing page already shows, so the agent need not type it. */
export function shownFacts(l) {
  const f = l.facts || {}, n = (value, one) => Number(value) > 0 ? `${Number(value).toLocaleString('en-US')} ${one}${Number(value) === 1 ? '' : 's'}` : '';
  return [n(f.bedrooms, 'bedroom'), n(f.bathrooms, 'bathroom'), Number(f.floorArea) > 0 ? `${Number(f.floorArea).toLocaleString('en-US')} ${f.floorUnit || 'sqft'}` : '',
    Number(f.landArea) > 0 ? `${Number(f.landArea).toLocaleString('en-US')} ${f.landUnit || 'perches'}` : '', n(f.parking, 'parking space'), upper(FURNISHED[f.furnishing] || ''),
    Number(f.floorNumber) > 0 ? ordinal(Number(f.floorNumber)) + ' floor' : '', upper((VIEW[f.view] || '').replace(/^a /, '')), f.balcony && 'Balcony', f.garden && 'Garden', f.pool && 'Private pool', ...(f.features || []), ...(f.sharedFacilities || []), 'Price'].filter(Boolean);
}
/** A short description from true facts only. `turn` gives another way to say it. */
export function suggestDescription(l, { best = '', nearby = '' } = {}, turn = 0) {
  const f = l.facts || {}, name = homeName(l), place = f.place ? ` in ${f.place}` : '', land = l.category === 'land', state = land ? '' : FURNISHED[f.furnishing] || '';
  const floor = Number(f.floorNumber) > 0 && l.category === 'apartment' ? `on the ${ordinal(Number(f.floorNumber))} floor` : '', view = land ? '' : VIEW[f.view] || '', isNew = !land && f.condition === 'New';
  const size = land && Number(f.landArea) > 0 ? `${Number(f.landArea).toLocaleString('en-US')} ${f.landUnit || 'perches'} of land` : '';
  const type = land ? 'land' : name, one = land ? 'This land' : `This ${isNew ? 'new ' : ''}${type}`;
  const has = [state && `is ${state}`, view && `has ${view}${floor ? ` from the ${ordinal(Number(f.floorNumber))} floor` : ''}`, !view && floor && `is ${floor}`].filter(Boolean);
  const opening = land ? [`${size ? upper(size) : 'Land'}${place}, for ${l.purpose === 'buy' ? 'sale' : 'rent'}.`, `This land${place} is for ${l.purpose === 'buy' ? 'sale' : 'rent'}${size ? `. The size is ${size.replace(' of land', '')}` : ''}.`]
    : [has.length ? `${one}${place} ${has.length === 2 && has.every(x => x.startsWith('is ')) ? `${has[0]} and ${has[1].slice(3)}` : and(has)}.` : `${one} is${place || ' ready to view'}.`,
      `${upper(an([[state, isNew && 'new'].filter(Boolean).join(', '), type].filter(Boolean).join(' ')))}${place}${floor ? `, ${floor}` : ''}${view ? `, with ${view}` : ''}.`,
      floor ? `${upper(floor)}${place}, this ${isNew ? 'new ' : ''}${type} ${state || view ? and([state && `comes ${state}`, view && `has ${view}`].filter(Boolean)) : 'is ready to view'}.` : `Looking for ${an(type)}${place}? This one ${state || view ? and([state && `is ${state}`, view && `has ${view}`].filter(Boolean)) : 'is ready to view'}.`];
  const inside = [f.balcony && 'a balcony', f.garden && 'a garden', f.pool && 'a private pool', ...(f.features || []).map(lower)].filter(Boolean).slice(0, 5), shared = (f.sharedFacilities || []).map(x => lower(x.replace(/^Shared /, ''))).slice(0, 5);
  const b = bestOf(best), near = placesOf(nearby), home = land ? 'land' : 'home';
  return [[opening[turn % opening.length], b && [`The best thing about this ${home} is ${b}.`, `What makes this ${home} special is ${b}.`][turn % 2]].filter(Boolean).join(' '),
    near && [`It is close to ${near}.`, `You will be close to ${near}.`][turn % 2],
    [inside.length && `It comes with ${and(inside)}.`, shared.length && `The building also has: ${and(shared)}.`].filter(Boolean).join(' '),
    'Send a message to ask a question or choose a time to see it.'].filter(Boolean).join('\n\n');
}
/** Small tips while the agent writes. `must` ones are mistakes; the others are only advice. */
export function descriptionTips(text) {
  const t = String(text || ''), long = tidy(t).length;
  return [
    { key: 'length', ok: long >= 150, text: long >= 150 ? 'A good length' : `Write a little more (${long} of 150 letters)` },
    { key: 'near', ok: /\b(near|nearby|close (to|by)|next to|minutes?|walk|opposite|beside)\b/i.test(t), text: 'Says what is nearby' },
    { key: 'price', must: true, ok: !/(\b(lkr|rs|usd)\b\.?\s*\d|[$£]\s*\d|\b\d[\d,.]*\s*(million|mn|lakhs?|lacs?)\b)/i.test(t), text: 'No price in the text, because it can change' },
    { key: 'contact', must: true, ok: !/(\+?\d[\d\s-]{8,}\d|\S+@\S+\.\S+|https?:|www\.)/i.test(t), text: 'No phone number, email or link' },
    { key: 'capitals', must: true, ok: !/(\b[A-Z]{4,}\b[\s,!.-]*){3,}/.test(t), text: 'No long lines in CAPITAL LETTERS' },
  ].filter(x => x.ok ? !x.must : true);
}

/** A listing that is still being written, as the suggestions need it. `pub` is the public listing, so nothing private can get in. */
export const draftListing = pub => ({ reference: 'new', category: pub.category, purpose: pub.purpose, facts: { ...pub, place: pub.location?.city || pub.location?.district || '' } });

/** Two questions, a suggestion, the text itself and tips. The caller keeps the text and saves it. */
export function createDescriptionWriter(React) {
  const h = React.createElement;
  return function DescriptionWriter({ listing: l, text, onText, id, error = '' }) {
    const [answers, setAnswers] = React.useState({ best: '', nearby: '' }), [turn, setTurn] = React.useState(0), [before, setBefore] = React.useState(null), [kept, setKept] = React.useState([]);
    const box = React.useRef(null), home = l.category === 'land' ? 'land' : 'home', who = l.purpose === 'buy' ? 'buyers' : 'tenants';
    // Grows with the text, so the whole description is seen at once on a phone.
    React.useLayoutEffect(() => { const el = box.current; if (el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 2 + 'px'; } }, [text]);
    const suggest = () => { if (text.trim() && before === null) setBefore(text); onText(suggestDescription(l, answers, turn)); setTurn(turn + 1); };
    const tips = descriptionTips(text), fixes = spellingFixes(text).filter(f => !kept.includes(f.from));
    const ask = (key, label, example) => h('label', null, label, h('input', { value: answers[key], maxLength: 160, placeholder: example, onChange: e => { const value = e.target.value; setAnswers(old => ({ ...old, [key]: value })); } }));
    return h(React.Fragment, null,
      h('div', { className: 'dh-desc-help' },
        h('strong', null, 'Finish these two sentences'), h('p', { className: 'dh-desc-hint' }, `You know this ${home} best. A few words are enough, and you can skip them.`),
        ask('best', `The best thing about this ${home} is…`, l.category === 'land' ? 'the wide road in front' : 'the morning light in the living room'),
        ask('nearby', 'It is close to…', 'Royal College, Viharamahadevi Park'),
        h('div', { className: 'dh-desc-row' }, h('button', { type: 'button', className: 'dh-desc-suggest', onClick: suggest }, turn ? '✨ Try another way' : '✨ Suggest a description'),
          before !== null && h('button', { type: 'button', className: 'dh-agent-link', onClick: () => { onText(before); setBefore(null); setTurn(0); } }, 'Bring back my text'))),
      h('label', { htmlFor: id }, `What ${who} will read`),
      h('textarea', { id, ref: box, className: 'dh-desc-text', rows: 6, maxLength: 4000, spellCheck: true, lang: 'en', value: text, 'aria-invalid': !!error || undefined, 'aria-describedby': error ? id + '-error' : undefined,
        placeholder: 'Write here, or press “Suggest a description” and change the words.', onChange: e => onText(e.target.value.replace(/•/g, '-')) }),
      error && h('p', { id: id + '-error', className: 'dh-owner-error' }, error),
      h('p', { className: 'dh-desc-hint' }, 'People see the first paragraph first, so put the best part there. Leave an empty line to start a new paragraph.'),
      fixes.length > 0 && h('div', { className: 'dh-spell', role: 'status' },
        h('span', null, 'Did you mean ', fixes.map((f, i) => h(React.Fragment, { key: f.from }, i ? ', ' : '', h('s', null, f.from), ' → ', h('strong', null, f.to))), '?'),
        h('button', { type: 'button', className: 'dh-spell-use', onClick: () => onText(applySpellingFixes(text, fixes)) }, 'Fix spelling'),
        h('button', { type: 'button', className: 'dh-spell-keep', onClick: () => setKept(old => [...old, ...fixes.map(f => f.from)]) }, 'Keep as typed')),
      h('ul', { className: 'dh-desc-tips', 'aria-label': 'Tips' }, tips.map(t => h('li', { key: t.key, className: t.ok ? 'is-ok' : t.must ? 'is-fix' : '' }, h('span', { 'aria-hidden': true }, t.ok ? '✓' : t.must ? '!' : '○'), t.text))),
      l.facts && h('details', { className: 'dh-desc-facts' }, h('summary', null, 'Already on your page: no need to type these'), h('ul', null, shownFacts(l).map(x => h('li', { key: x }, x)))));
  };
}

/** The description of a live listing: first as buyers read it, then the writer. */
export function createDescriptionEditor(React) {
  const h = React.createElement, DescriptionWriter = createDescriptionWriter(React);
  return function DescriptionEditor({ listing: l, busy, onSave }) {
    const saved = ownWords(l.description), starter = isStarter(saved), [open, setOpen] = React.useState(false), [text, setText] = React.useState(saved);
    const ready = text.trim().length >= 20 && text.trim() !== saved;
    if (!open) return h('div', { className: 'dh-desc' },
      h('blockquote', { className: 'dh-desc-now' }, saved || 'No description yet.'),
      starter && h('p', { className: 'dh-desc-nudge' }, `This is only the automatic first line. Tell ${l.purpose === 'buy' ? 'buyers' : 'tenants'} what makes this home special.`),
      h('button', { type: 'button', className: 'dh-agent-secondary', disabled: busy, onClick: () => { setText(starter ? '' : saved); setOpen(true); } }, starter || !saved ? '✨ Write a better description' : 'Change the description'));
    return h('div', { className: 'dh-desc is-open' },
      h(DescriptionWriter, { listing: l, text, onText: setText, id: 'dh-desc-' + l.reference }),
      h('div', { className: 'dh-desc-row' },
        h('button', { type: 'button', className: 'dh-agent-primary', disabled: busy || !ready, onClick: async () => { if (await onSave(text.trim())) setOpen(false); } }, busy ? 'Saving…' : 'Save description'),
        h('button', { type: 'button', className: 'dh-agent-link', disabled: busy, onClick: () => setOpen(false) }, 'Cancel')));
  };
}
