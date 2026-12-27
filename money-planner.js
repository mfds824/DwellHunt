/** "Plan your purchase" on a sale listing: the buyer types the money they have and sees the loan and the monthly payment.
 * Nothing typed here is saved or sent; it is kept only while the page is open, so the next home uses it too. */
import { formatPriceEdit, formatPriceInput, priceInWords } from './price-input.js?v=20261126-pw2';

const pos = v => Math.max(0, Number(v) || 0);
export function loanPayment(principal, ratePct, years) {
  const p = pos(principal), n = Math.round(pos(years) * 12), r = pos(ratePct) / 1200;
  if (!p || !n) return 0;
  if (!r) return p / n;
  const f = Math.pow(1 + r, n);
  return (p * r * f) / (f - 1);
}
/** The stamp duty on a sale depends on the value the government sets, so no amount is worked out. The rate is shown only for
 * provinces whose own revenue department page was read (27 December 2026), with a link that opens that page at the rates. */
const DUTY_PAGES = [
  ['Western Province', 'http://www.revenuedept.wp.gov.lk/en/?page_id=18045#:~:text=Stamp%20duty%20Rates', ['Colombo', 'Gampaha', 'Kalutara']],
  ['North Western Province', 'https://prorevdept.nw.gov.lk/taxes.php#:~:text=Sale%20and%20Transfer%20of%20Immovable%20Property', ['Kurunegala', 'Puttalam']],
  ['North Central Province', 'https://revdept.nc.gov.lk/stamp-duty/#:~:text=Selling%20of%20immovable%20property', ['Anuradhapura', 'Polonnaruwa']]];
export function dutySource(l) {
  const page = l.tenure !== 'leasehold' && DUTY_PAGES.find(p => p[2].includes(l.location?.district));
  return page ? { province: page[0], url: page[1] } : null;
}
/** The buyer's money goes to the price, and the rest of the price is the loan. */
export function planPurchase({ price, capital, rate = 12, years = 20 }) {
  const p = pos(price), mine = pos(capital), down = Math.min(p, mine), loan = p - down, monthly = loanPayment(loan, rate, years);
  return { down, loan, monthly, share: p ? down / p : 0, left: Math.max(0, mine - p), interest: Math.max(0, monthly * Math.round(pos(years) * 12) - loan) };
}
/** What suits each kind of sale: the usual loan length to start from, and one thing worth asking. */
export function planFor(l) {
  const land = l.category === 'land', work = l.category === 'commercial';
  return { years: land || work ? 10 : 20,
    word: { apartment: 'apartment', villa: 'villa', mansion: 'mansion', land: 'land', commercial: 'property', house: 'home', annex: l.saleScope === 'annex-only' ? 'annex' : 'home' }[l.category] || 'home',
    note: l.availability === 'Under construction' ? 'It is still being built. Ask the seller for the payment plan before you plan a loan.'
      : l.tenure === 'leasehold' ? 'This is leasehold. Ask how many years are left on the lease, and ask your bank if it lends on leasehold property.'
      : land ? 'Banks can lend less, and for a shorter time, on bare land. Ask your bank first.'
      : work ? 'Loans for business property have their own rates and terms. Ask your bank first.' : '' };
}
const step = price => Math.max(1, Math.pow(10, Math.floor(Math.log10(price)) - 2));
const typed = {}; // the buyer's own amount for each currency, for this visit only

export function createMoneyPlanner(React) {
  const h = React.createElement;
  const HOUSE = 'M60 8L112 50V108H8V50Z';
  return function MoneyPlanner({ listing: l }) {
    const price = pos(l.price), currency = l.currency || 'LKR', kind = planFor(l), source = dutySource(l);
    const by = step(price), id = React.useId ? React.useId() : 'dh-plan';
    const round = v => Math.round(v / by) * by;
    const [own, setOwn] = React.useState(typed[currency] || ''), [rate, setRate] = React.useState('12'), [years, setYears] = React.useState(kind.years);
    const example = own === '', capital = example ? round(price * 0.25) : Number(own);
    const box = React.useRef(null), caret = React.useRef(null);
    React.useLayoutEffect(() => { if (caret.current !== null) { box.current?.setSelectionRange(caret.current, caret.current); caret.current = null; } });
    const keep = raw => { typed[currency] = raw; setOwn(raw); };
    const p = planPurchase({ price, capital, rate, years });
    const m = v => `${currency} ${Math.round(v).toLocaleString('en-US')}`;
    const percent = p.share >= 1 ? 100 : Math.min(99, Math.round(p.share * 100)), top = 108 - 100 * p.share;
    const noRate = p.loan > 0 && !(Number(rate) > 0);
    const headline = !capital ? 'Type the money you have to see your plan' : !p.loan ? 'You can buy it without a loan' : `You would need a loan of ${m(p.loan)}`;
    const picks = [['25%', price * 0.25], ['50%', price * 0.5], ['75%', price * 0.75], ['All of it', price]];
    const row = (label, value, cls) => h(React.Fragment, { key: label }, h('dt', { className: cls }, label), h('dd', { className: cls }, value));
    return h('div', { className: 'dh-plan' },
      h('div', { className: 'dh-plan-you' },
        h('label', { htmlFor: id }, 'How much money do you have now?'),
        h('div', { className: 'dh-plan-money' }, h('span', { 'aria-hidden': 'true' }, currency),
          h('input', { id, ref: box, inputMode: 'numeric', autoComplete: 'off', maxLength: 18, value: capital ? formatPriceInput(String(capital)) : '', 'aria-describedby': id + '-w',
            onFocus: e => { if (example) e.target.select(); },
            onChange: e => { const edit = formatPriceEdit(e.target.value.replace(/\./g, ''), e.target.selectionStart ?? e.target.value.length); if (edit) { caret.current = edit.start; keep(edit.raw || '0'); } } })),
        h('p', { id: id + '-w', className: 'dh-plan-words' }, example ? 'This is an example. Type your own amount or move the slider.' : currency === 'LKR' && capital ? priceInWords(String(capital), currency) : ' '),
        h('input', { type: 'range', min: 0, max: Math.ceil(price / by) * by, step: by, value: Math.min(capital, Math.ceil(price / by) * by), 'aria-label': 'Money you have now', 'aria-valuetext': m(capital),
          style: { '--at': Math.min(100, capital / price * 100) + '%' }, onChange: e => keep(e.target.value) }),
        h('div', { className: 'dh-plan-picks', role: 'group', 'aria-label': 'Part of the price you pay yourself' }, h('span', null, 'I can pay'), picks.map(([t, v]) =>
          h('button', { key: t, type: 'button', 'aria-pressed': !example && Math.abs(capital - (v >= price ? price : round(v))) < 1, onClick: () => keep(String(v >= price ? price : round(v))) }, t)))),
      h('div', { className: 'dh-plan-home' },
        h('svg', { viewBox: '0 0 120 112', 'aria-hidden': 'true' },
          h('defs', null, h('clipPath', { id: id + '-c' }, h('path', { d: HOUSE }))),
          h('g', { clipPath: `url(#${id}-c)` }, h('rect', { className: 'dh-plan-bank', x: 0, y: 0, width: 120, height: 112 }), h('rect', { className: 'dh-plan-mine', x: 0, y: 0, width: 120, height: 112, style: { transform: `translateY(${top}px)` } })),
          h('path', { className: 'dh-plan-line', d: HOUSE })),
        h('p', null, h('strong', null, percent + '%'), h('span', null, `of the ${kind.word} is paid by you`)),
        h('p', { className: 'dh-plan-key' }, h('i', { className: 'is-mine' }), 'Your money', h('i', { className: 'is-bank' }), 'Bank loan')),
      h('div', { className: 'dh-plan-result', 'aria-live': 'polite' },
        h('h3', null, headline),
        noRate ? h('p', { className: 'dh-plan-month' }, 'Type the interest rate to see the monthly payment.')
          : p.loan ? h('p', { className: 'dh-plan-month' }, h('strong', null, m(p.monthly)), h('span', null, `a month for ${years} years`))
          : p.left > 0 && h('p', { className: 'dh-plan-month' }, h('strong', null, m(p.left)), h('span', null, 'stays with you')),
        h('dl', null,
          row('Price', m(price)),
          row('Your money for the price', m(p.down)), p.loan > 0 && row('Bank loan', m(p.loan)),
          p.loan > 0 && !noRate && row(`Interest over ${years} years`, m(p.interest)))),
      p.loan > 0 && h('div', { className: 'dh-plan-loan' },
        h('div', { role: 'group', 'aria-label': 'Years to pay the loan' }, h('span', null, 'Pay it back in'), [5, 10, 15, 20, 25].map(y => h('button', { key: y, type: 'button', 'aria-pressed': y === years, onClick: () => setYears(y) }, `${y} years`))),
        h('label', null, h('span', null, 'Interest a year'), h('input', { inputMode: 'decimal', maxLength: 5, value: rate, onChange: e => { const v = e.target.value; if (/^\d{0,2}(\.\d{0,2})?$/.test(v)) setRate(v); } }), h('span', null, '%'))),
      h('div', { className: 'dh-plan-trust' },
        h('p', { className: 'dh-plan-extra' }, 'Stamp duty and lawyer’s fees are extra, and are not in this plan. ',
          source ? [`In the ${source.province}, the stamp duty on a sale is 3% on the first LKR 100,000 and 4% on the rest of the value the government sets. Source: `,
            h('a', { key: 's', href: source.url, target: '_blank', rel: 'noopener noreferrer' }, `Stamp duty rates, ${source.province} revenue department`), '. '] : null,
          'Ask a lawyer for the exact amount.'),
        kind.note && h('p', { className: 'dh-plan-note' }, kind.note),
        h('details', null, h('summary', null, 'How is this worked out?'),
          h('ul', null,
            h('li', null, 'Your money goes to the price, and a bank loan covers the rest.'),
            h('li', null, 'The monthly payment uses the rate and years you choose, and the same rate for the whole loan. Many bank rates change.'),
            h('li', null, 'Stamp duty, lawyer, valuation and bank fees are not included. Keep some money for them.'))),
        h('p', { className: 'dh-lp-fine' }, 'A plan to help you think, not a loan offer. Your bank decides how much it lends and at what rate. What you type stays on this page. DwellHunt does not save it or see it.')));
  };
}
