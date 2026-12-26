/* Helps an agency write its "About" text: three short questions, then three ready texts made only from its own answers. */
export const ABOUT_WORK = [['buy', 'Homes for sale', 'buy a home'], ['rent', 'Homes for rent', 'rent a home'], ['sell', 'Help for sellers', 'sell your home'], ['land', 'Land', 'buy land'], ['shop', 'Shops and offices', 'find a shop or office']];
const list = items => items.length > 1 ? items.slice(0, -1).join(', ') + ' and ' + items.at(-1) : items[0] || '';
/** Tidies commas and spaces the way people type them on a phone: "Main road ,Colombo" → "Main road, Colombo". Numbers such as 1,500 stay as they are. */
export const tidyText = value => String(value || '').replace(/[ \t]+/g, ' ').replace(/ +([,.])/g, '$1').replace(/,(?=\p{L})/gu, ', ').replace(/[\s,;]+$/, '').trim();
export function aboutTexts({ name = '', year = '', areas = '', work = [] }, now = new Date()) {
  const who = tidyText(name) || 'Our agency', places = list(String(areas).split(/[,\n]+/).map(x => x.trim()).filter(Boolean).slice(0, 5)), both = work.includes('buy') && work.includes('rent');
  const does = list([...(both ? ['buy or rent a home'] : []), ...ABOUT_WORK.filter(([key]) => work.includes(key) && !(both && (key === 'buy' || key === 'rent'))).map(x => x[2])]);
  if (!places || !does) return [];
  const y = /^\d{4}$/.test(String(year).trim()) && Number(year) >= 1900 && Number(year) <= now.getFullYear() ? String(year).trim() : '';
  return [`${who} helps you ${does} in ${places}.${y ? ` We started in ${y}.` : ''}`,
    `Do you want to ${does.replace(/ and (?=[^,]*$)/, ' or ')} in ${places}? ${who} can help.${y ? ` We have worked here since ${y}.` : ''} Call or message us and tell us what you need.`,
    `We are a real estate agency in ${places}.${y ? ` We started in ${y}.` : ''} We can help you ${does}. Tell us your budget and the area you like, and we will show you what we have.`];
}
export function createAboutHelper(React) {
  const h = React.createElement;
  return function AboutHelper({ name, hasText, onUse }) {
    const [open, setOpen] = React.useState(false), [a, setA] = React.useState({ year: '', areas: '', work: [] }), texts = aboutTexts({ ...a, name });
    if (!open) return h('button', { type: 'button', className: 'ag-add', onClick: () => setOpen(true) }, 'Help me write this');
    const box = (key, label, extra) => h('label', { className: 'ag-field' }, h('span', null, label), h('input', { value: a[key], onChange: e => { const value = e.target.value; setA(o => ({ ...o, [key]: value })); }, ...extra }));
    return h('div', { className: 'ag-about-help' },
      h('p', { id: 'ag-about-work', className: 'ag-question' }, 'What do you do?'),
      h('div', { className: 'ag-choices', role: 'group', 'aria-labelledby': 'ag-about-work' }, ABOUT_WORK.map(([key, label]) => h('label', { key, className: 'ag-choice' + (a.work.includes(key) ? ' is-on' : '') },
        h('input', { type: 'checkbox', checked: a.work.includes(key), onChange: () => setA(o => ({ ...o, work: o.work.includes(key) ? o.work.filter(x => x !== key) : [...o.work, key] })) }), label))),
      box('areas', 'Which areas do you work in?', { maxLength: 120, placeholder: 'Colombo 05, Nugegoda' }), box('year', 'What year did you start? (if you want to show it)', { inputMode: 'numeric', maxLength: 4, placeholder: '2010' }),
      texts.length ? h('div', { className: 'ag-texts' }, h('p', { className: 'ag-question' }, 'Choose one. You can change it after.'), texts.map(text => h('div', { key: text, className: 'ag-text' }, h('p', null, text),
        h('button', { type: 'button', className: 'ag-text-link', onClick: () => { onUse(text); setOpen(false); } }, hasText ? 'Use this in place of my text' : 'Use this'))))
        : h('p', { className: 'ag-public' }, 'Choose what you do and write your areas. Then you will see three texts to choose from.'),
      h('button', { type: 'button', className: 'ag-text-link', onClick: () => setOpen(false) }, 'Close'));
  };
}
