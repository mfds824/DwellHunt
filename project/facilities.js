// What the building has, each with a symbol. Used by the developer's form and by the buyer's page, so both always match.
import { factIcon } from './fact-icons.js';
export const FACILITIES = [['Swimming pool', 'waves'], ['Gym', 'dumbbell'], ['Lift', 'lift'], ['Parking', 'car'], ['Play area', 'swing'], ['Garden', 'tree'], ['Rooftop', 'sun'], ['Function room', 'people'], ['Backup power', 'battery'], ['24-hour security', 'shield'], ['Electric car charging', 'plug']];
const MORE = {
  fork: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-2.5 0-3-2-3-5 0-3.5 1.5-6 3-6z', store: 'M4 10v10h16V10M3 9l2-5h14l2 5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5', case: 'M3 8h18v12H3zM9 8V5h6v3M3 13h18M12 12v2',
  yoga: 'M12 2.8a1.8 1.8 0 1 0 0 3.6 1.8 1.8 0 0 0 0-3.6zM12 9v6M12 9c-3 .5-4 3.5-6.5 5.5M12 9c3 .5 4 3.5 6.5 5.5M12 15c-4 .5-8 2-8 3.8 0 1.5 3 1.5 8 .2 5 1.3 8 1.3 8-.2 0-1.8-4-3.3-8-3.8',
  lotus: 'M12 5c2.5 2.5 3.5 5.5 3.5 8s-1.5 5-3.5 6c-2-1-3.5-3.5-3.5-6S9.5 7.5 12 5zM8.6 10.5C7 9.3 5.3 8.9 4 9c.2 4.5 3 9 8 10 5-1 7.8-5.5 8-10-1.3-.1-3 .3-4.6 1.5',
  steam: 'M7 4c-2 2.5 2 4 0 7M12 4c-2 2.5 2 4 0 7M17 4c-2 2.5 2 4 0 7M4 15h16M5 15l1 5h12l1-5',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4', film: 'M3 5h18v14H3zM8 5v14M16 5v14M3 9.7h5M3 14.3h5M16 9.7h5M16 14.3h5', flag: 'M7 21V3l11 4-11 4M4 21h9',
  ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.6 5.6c4 3.6 4 9.2 0 12.8M18.4 5.6c-4 3.6-4 9.2 0 12.8', cup: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12.5 3v3',
  book: 'M12 6c-2.5-1.7-5.5-2-9-2v14c3.5 0 6.5.3 9 2 2.5-1.7 5.5-2 9-2V4c-3.5 0-6.5.3-9 2zM12 6v14', paw: 'M12 12c-3 0-5.5 3-5.5 5.2 0 3.6 3.5 1.8 5.5 1.8s5.5 1.8 5.5-1.8C17.5 15 15 12 12 12zM5 10v1.5M9 5.5V8M15 5.5V8M19 10v1.5',
  leaf: 'M5 19C4 10 9 4 20 4c0 11-6 16-15 15zM5 19l8-8', bell: 'M4 17a8 8 0 0 1 16 0zM3 20h18M12 9V6M10 6h4', bike: 'M6 12.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM18 12.5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM6 16.5l4-8h5l3 8M9 12h7M8 8.5h3M15 8.5V6h2', pad: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 8v8M15 8v8M9 12h6',
};
/* a developer's own words: the first match gives the symbol, a star when nothing fits */
const WORDS = [[/yoga|medit|pilates/, 'yoga'], [/\bspa\b|wellness|massage|ayurved|beauty|salon/, 'lotus'], [/sauna|steam/, 'steam'], [/bbq|barbec/, 'flame'], [/\bview|observ|sky ?deck/, 'eye'], [/pool|swim|jacuzzi|beach|\bsea\b|ocean|\blake|river/, 'waves'], [/gym|fitness/, 'dumbbell'], [/cinema|movie|theat|film/, 'film'], [/golf/, 'flag'], [/tennis|squash|badminton|basket|court|cricket|football|snooker|billiard/, 'ball'], [/caf|coffee|restaurant|\bbar\b|dining|pub/, 'cup'], [/library|reading|study|co-?work|office/, 'book'], [/\bpets?\b|\bdogs?\b/, 'paw'], [/heli/, 'pad'], [/concierge|reception|butler/, 'bell'], [/jog|cycl|bike|walk/, 'bike'], [/solar|roof/, 'sun'], [/charg/, 'plug'], [/wi-?fi|internet|smart/, 'wifi'], [/clinic|doctor|medical/, 'hospital'], [/laundry|water/, 'drop'], [/lounge/, 'sofa'], [/child|kid|play/, 'swing'], [/garden|\bpark\b|tree/, 'tree'], [/parking|garage|\bcars?\b|valet/, 'car'], [/secur|cctv|guard/, 'shield'], [/generator|power/, 'battery'], [/\blifts?\b|elevator/, 'lift'], [/food|bakery/, 'fork'], [/hotel/, 'bed'], [/school|nursery|college/, 'cap'], [/pharmacy|dental/, 'hospital'], [/supermarket|grocer/, 'cart'], [/shop|mart|market|mall/, 'bag'], [/bank|\batm\b/, 'building'], [/party|function|event|hall/, 'people'], [/\bac\b|air con/, 'snowflake']];
export const symbolFor = text => (FACILITIES.find(f => f[0].toLowerCase() === text.trim().toLowerCase()) || [])[1] || (WORDS.find(([re]) => re.test(text.toLowerCase())) || [])[1] || 'star';
const tag = (name, props, ...kids) => `<${name} ${Object.entries(props).map(([k, v]) => `${k === 'className' ? 'class' : k === 'viewBox' ? k : k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${v}"`).join(' ')}>${kids.join('')}</${name}>`;
export const symbol = name => MORE[name] ? `<svg class="dh-fact-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="${MORE[name]}"/></svg>` : factIcon(tag, name);
export const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
/** The boxes a buyer sees. Items are ['Gym'] or ['Gym', 'dumbbell']; own = the developer's special things. */
export const boxes = (items, own) => items.map(([t, i]) => `<li${own ? ' class="own"' : ''}>${symbol(i || symbolFor(t))}<span>${esc(t)}</span></li>`).join('');

/** The form part: twelve boxes to tap and up to six things of their own. */
export function chooser($) {
  $('fac').innerHTML = FACILITIES.map(([f, i]) => `<label><input type="checkbox" name="fac" value="${f}"><span>${symbol(i)}${f}</span></label>`).join('');
  const own = [], ticked = () => [...document.querySelectorAll('[name=fac]:checked')].map(x => [x.value]), say = t => { $('own-say').textContent = t; };
  const draw = () => {
    $('ownlist').innerHTML = own.map(([t], i) => `<li class="own">${symbol(symbolFor(t))}<span>${esc(t)}</span><button type="button" data-i="${i}" aria-label="Remove ${esc(t)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></li>`).join('');
    $('own-add').disabled = $('own').disabled = own.length >= 6;
  };
  function add(text = $('own').value) {
    const t = text.trim().replace(/\s+/g, ' ').slice(0, 40); if (t.length < 2) { if (t) say('Write a little more.'); return; }
    const box = [...document.querySelectorAll('[name=fac]')].find(x => x.value.toLowerCase() === t.toLowerCase()); $('own').value = '';
    if (box) { box.checked = true; return say(`${box.value} is in the list above. We ticked it.`); }
    if (own.some(o => o[0].toLowerCase() === t.toLowerCase())) return say('You already added this.');
    if (own.length < 6) own.push([t]); draw(); say(own.length >= 6 ? 'That is the most you can add.' : '');
  }
  $('own-add').onclick = () => { add(); $('own').focus(); };
  $('own').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } };
  $('ownlist').onclick = e => { const b = e.target.closest('[data-i]'); if (b) { own.splice(+b.dataset.i, 1); draw(); say(''); $('own').focus(); } };
  return { ticked, own: () => own, add };
}
