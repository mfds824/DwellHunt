// One phone bar for every phone number on the site (18 Dec 2026): [flag +94 ▾][77 123 4567].
// Sri Lanka is chosen for you and pinned first in the list; any country can be picked or typed.
import { createCountryCodePicker } from './country-code-picker.js?v=20261218-p1';
import { COUNTRY_CODES } from './country-calling-codes.js';

/** The full number with its country code: ('+94', '077 123 4567') → '+94771234567'. A number typed with its own
 * "+" or "00" code keeps that code. Empty when no digits were typed. */
export function phoneWithCode(code, number) {
  const raw = String(number || '').trim();
  if (/^(\+|00)/.test(raw)) { const digits = raw.replace(/\D/g, '').replace(/^00/, ''); return digits ? '+' + digits : ''; }
  const local = raw.replace(/\D/g, '').replace(/^0+/, '');
  return local ? String(code || '+94').replace(/[^\d+]/g, '') + local : '';
}

/** Splits a saved number back into the bar: '+94112345678' → { country: 'LK', code: '+94', number: '112345678' }.
 * Sri Lanka wins when codes overlap; an unknown code becomes a manual one. */
// Where several countries share a code, the one most people mean: +44 UK, +1 US, +7 Russia, +61 Australia.
const MAIN = ['GB', 'US', 'RU', 'AU', 'IT', 'NO', 'FI', 'MA', 'SH'];
const rank = iso => { const i = MAIN.indexOf(iso); return i < 0 ? MAIN.length : i; };
export function splitPhone(saved) {
  const digits = String(saved || '').replace(/\D/g, '').replace(/^00/, '');
  if (!digits) return { country: 'LK', code: '+94', number: '' };
  const fits = COUNTRY_CODES.filter(c => digits.startsWith(c.code.replace(/\D/g, '')))
    .sort((a, b) => (b.iso === 'LK') - (a.iso === 'LK') || b.code.length - a.code.length || rank(a.iso) - rank(b.iso));
  const best = fits[0];
  return best ? { country: best.iso, code: best.code, number: digits.slice(best.code.replace(/\D/g, '').length) }
    : { country: 'manual', code: '+' + digits.slice(0, 3), number: digits.slice(3) };
}

export function createPhoneField(React) {
  const h = React.createElement;
  const Picker = createCountryCodePicker(React);
  /** value: { country, code, number }; onChange gets the same shape back. */
  return function PhoneField({ id, label, value, onChange, optional = false, hint, invalid = false, error = '', className = '' }) {
    invalid = invalid || !!error;
    const v = value || { country: 'LK', code: '+94', number: '' };
    const set = patch => onChange({ ...v, ...patch });
    return h('div', { className: 'dh-phone-field ' + className },
      h('label', { htmlFor: id, className: 'dh-phone-label' }, label, optional ? ' (optional)' : ''),
      h('div', { className: 'dh-phone-row' + (invalid ? ' is-invalid' : '') },
        h(Picker, { compact: true, idPrefix: id, country: v.country, code: v.code, label: 'Country code', required: false,
          onSelect: (country, code) => set({ country, code: country === 'manual' ? v.code : code }) }),
        v.country === 'manual' && h('input', { className: 'dh-phone-cc', 'aria-label': 'Country code', value: v.code, placeholder: '+94', inputMode: 'tel',
          maxLength: 5, onChange: e => set({ code: e.target.value }) }),
        h('input', { id, type: 'tel', inputMode: 'tel', autoComplete: 'tel-national', value: v.number, 'aria-invalid': invalid || undefined,
          placeholder: v.code === '+94' ? '77 123 4567' : 'Phone number', onChange: e => set({ number: e.target.value }),
          'aria-describedby': [hint ? id + '-hint' : '', error ? id + '-error' : ''].filter(Boolean).join(' ') || undefined })),
      hint && h('p', { id: id + '-hint', className: 'dh-phone-hint' }, hint),
      error && h('p', { id: id + '-error', className: 'dh-phone-error', role: 'alert' }, error));
  };
}
