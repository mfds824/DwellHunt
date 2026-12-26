/* Helps an agency write its "About" text: three short questions, then three ready texts made only from its own answers. */
export const ABOUT_WORK = [['buy', 'Homes for sale'], ['rent', 'Homes for rent'], ['sell', 'Help for sellers'], ['land', 'Land'], ['shop', 'Shops and offices']];
const list = items => items.length > 1 ? items.slice(0, -1).join(', ') + ' and ' + items.at(-1) : items[0] || '';
/** Tidies commas and spaces the way people type them on a phone: "Main road ,Colombo" → "Main road, Colombo". Numbers such as 1,500 stay as they are. */
export const tidyText = value => String(value || '').replace(/[ \t]+/g, ' ').replace(/ +([,.])/g, '$1').replace(/,(?=\p{L})/gu, ', ').replace(/[\s,;]+$/, '').trim();
/** The way established agencies write: who they are, where they work and what they do. No "best" or "number one". */
export function aboutTexts({ name = '', year = '', areas = '', work = [] }, now = new Date()) {
  const named = tidyText(name), who = named || 'Our agency', places = list(String(areas).split(/[,\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 5)), has = key => work.includes(key);
  const homes = ['buy', 'rent', 'sell'].filter(has);
  if (!places || !ABOUT_WORK.some(([key]) => has(key))) return [];
  const y = /^\d{4}$/.test(String(year).trim()) && Number(year) >= 1900 && Number(year) <= now.getFullYear() ? String(year).trim() : '';
  const advice = list([homes.length && list(homes.map(k => ({ buy: 'buying', rent: 'renting', sell: 'selling' })[k])) + ' homes', has('land') && 'land purchases', has('shop') && 'commercial property'].filter(Boolean));
  const help = [homes.length && list(homes) + ' homes', has('land') && 'buy land', has('shop') && 'find shops and offices'].filter(Boolean);
  const offer = list([has('buy') && 'homes for sale', has('rent') && 'homes for rent', has('land') && 'land', has('shop') && 'commercial property'].filter(Boolean)), sellOnly = !offer;
  const kind = homes.length && !has('land') && !has('shop') ? 'home' : 'property', kinds = kind === 'home' ? 'homes' : 'properties';
  return [
    { style: 'Classic', text: `${named ? `${named} is` : 'We are'} a real estate agency in ${places}${y ? `, established in ${y}` : ''}. We advise our clients on ${advice}, with clear guidance from the first call to the final agreement.` },
    { style: 'Personal', text: `${sellOnly ? 'A good sale starts with the right price.' : `Finding the right ${kind} starts with local knowledge.`} ${y ? `Since ${y}, ${who} has helped` : `${who} helps`} people ${help.length > 1 ? help.slice(0, -1).join(', ') + ', and ' + help.at(-1) : help[0]} in ${places}. We listen first, then ${sellOnly ? 'agree a clear plan for your sale' : `show you ${kinds} that fit your needs`}.` },
    { style: 'Short', text: `${who} ${sellOnly ? `helps home owners in ${places} sell their homes` : `offers ${offer} in ${places}${has('sell') ? ', and helps home owners sell' : ''}`}. ${y ? `Established in ${y}, we` : 'We'} combine local knowledge with personal service.` }];
}
export function createAboutHelper(React) {
  const h = React.createElement;
  return function AboutHelper({ name, about, onUse }) {
    const [a, setA] = React.useState({ year: '', areas: '', work: [] }), texts = aboutTexts({ ...a, name });
    const box = (key, label, extra) => h('label', { className: 'ag-field' }, h('span', null, label), h('input', { value: a[key], onChange: e => { const value = e.target.value; setA(o => ({ ...o, [key]: value })); }, ...extra }));
    return h('div', { className: 'ag-about-help' },
      h('p', { className: 'ag-public' }, 'Answer these questions and we will write about your agency for you. Or go to the box below and write it yourself.'),
      h('p', { id: 'ag-about-work', className: 'ag-question' }, 'What do you do?'),
      h('div', { className: 'ag-choices', role: 'group', 'aria-labelledby': 'ag-about-work' }, ABOUT_WORK.map(([key, label]) => h('label', { key, className: 'ag-choice' + (a.work.includes(key) ? ' is-on' : '') },
        h('input', { type: 'checkbox', checked: a.work.includes(key), onChange: () => setA(o => ({ ...o, work: o.work.includes(key) ? o.work.filter(x => x !== key) : [...o.work, key] })) }), label))),
      box('areas', 'Which areas do you work in?', { maxLength: 120, placeholder: 'Colombo 05, Nugegoda' }), box('year', 'What year did you start? (if you want to show it)', { inputMode: 'numeric', maxLength: 4, placeholder: '2010' }),
      texts.length ? h('div', { className: 'ag-texts' }, h('p', { className: 'ag-question' }, 'Choose one. It goes into the box below, and you can change the words there.'), texts.map(({ style, text }) => h('div', { key: style, className: 'ag-text' + (about === text ? ' is-on' : '') }, h('small', null, style), h('p', null, text),
        about === text ? h('p', { className: 'ag-used', role: 'status' }, 'This text is in the box below.')
          : h('button', { type: 'button', className: 'ag-text-link', onClick: () => onUse(text) }, about ? 'Use this in place of my text' : 'Use this'))))
        : h('p', { className: 'ag-public' }, 'Choose what you do and write your areas. Then you will see three texts, the way they will look on your page.'));
  };
}
