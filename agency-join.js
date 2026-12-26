/* "#agency=join": an agency sends its details to DwellHunt. The page goes live only after the DwellHunt team checks them. */
import { uploadPropertyFile, validatePropertyFile } from './property-upload.js';

/** A Sri Lankan number typed as 077 123 4567, or any number typed with + and its country code. '' when it is not a phone number. */
export function joinPhone(value) {
  const text = String(value || '').trim(), n = text.replace(/\D/g, '');
  if (/^0?[1-9]\d{8}$/.test(n) && !text.startsWith('+')) return '+94' + n.slice(-9);
  return /^[1-9]\d{9,14}$/.test(n) ? '+' + n : '';
}
/** The fields that still need an answer, in the order they are on the page. */
export function joinProblems(f) {
  const bad = [];
  if (f.name.trim().length < 2) bad.push('name');
  if (f.phone.trim() ? !joinPhone(f.phone) : !f.whatsapp.trim()) bad.push('phone');
  if (f.whatsapp.trim() && !joinPhone(f.whatsapp)) bad.push('whatsapp');
  if (f.contactName.trim().length < 2) bad.push('contactName');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.contactEmail.trim())) bad.push('contactEmail');
  if (!joinPhone(f.contactPhone)) bad.push('contactPhone');
  if (!f.consent) bad.push('consent');
  return bad;
}
const HELP = { name: 'Write your agency’s name.', phone: 'Write a full number for calls, or fill in WhatsApp below.', whatsapp: 'Write the full WhatsApp number.', contactName: 'Write your name.',
  contactEmail: 'Write your email, like name@example.com.', contactPhone: 'Write your full phone number.', consent: 'Please tick this box to continue.' };
export const joinBody = (f, token) => ({ name: f.name.trim(), registrationNo: f.registrationNo.trim(), about: f.about.trim(), logo: f.logo ? f.logo.url : '', covers: f.covers.map(c => c.url),
  offices: [f.office1, f.office2].map(x => x.trim()).filter(Boolean), phone: joinPhone(f.phone), whatsapp: joinPhone(f.whatsapp), agents: f.agents.split(/[\n,]+/).map(x => x.trim()).filter(Boolean),
  contactName: f.contactName.trim(), contactEmail: f.contactEmail.trim(), contactPhone: joinPhone(f.contactPhone), consent: f.consent === true, website: f.website, turnstile_token: token });
const MESSAGES = { HUMAN_VERIFICATION_REQUIRED: 'The security check expired. Please complete it again.', INVALID_REQUEST: 'Please check the marked answers.',
  RATE_LIMITED: 'We have many requests today. Please try again tomorrow, or message us on WhatsApp.', BUSY_RETRY: 'DwellHunt is busy for a moment. Please complete the security check and send again.' };
export async function sendJoin(body, fetchImpl = fetch) {
  const base = String((globalThis.window?.DWELLHUNT_VIEWING || {}).agentApiUrl || '').replace(/\/agents\/?$/, '/agencies');
  let r, data = {};
  try { r = await fetchImpl(base + '/signup', { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body) }); }
  catch { throw new Error('We could not reach DwellHunt. Check your internet and send again.'); }
  try { data = await r.json(); } catch { /* handled below */ }
  // Only a saved form has a status. Without one, never say it was received.
  if (!r.ok || data.ok !== true || !data.status) throw Object.assign(new Error(MESSAGES[data.code] || 'Your details were not saved. Please send them again in a few minutes.'), { fields: data.fields });
  return data;
}
/** The same photo chosen twice: the page never shows one photo in two places. */
export const samePhoto = (file, list) => list.some(x => x && x.mark === file.name + '|' + file.size);

export function createAgencyJoin(React) {
  const h = React.createElement;
  function useCheck(box, on) {
    const [token, setToken] = React.useState(''), widget = React.useRef(null);
    React.useEffect(() => {
      const key = (window.DWELLHUNT_VIEWING || {}).turnstileSiteKey; if (!on || !box.current || !key) return undefined;
      let gone = false;
      const load = () => window.turnstile ? Promise.resolve(window.turnstile) : new Promise((resolve, reject) => {
        const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
        s.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('unavailable')); s.onerror = reject; document.head.append(s);
      });
      load().then(api => { if (!gone && box.current) widget.current = api.render(box.current, { sitekey: key, action: 'agency_signup', theme: 'light', size: 'flexible', callback: setToken, 'expired-callback': () => setToken(''), 'error-callback': () => setToken('') }); }).catch(() => { /* Send says the check is needed */ });
      return () => { gone = true; try { if (widget.current !== null) window.turnstile?.remove(widget.current); } catch { /* already gone */ } widget.current = null; };
    }, [on]);
    return [token, () => { setToken(''); try { if (widget.current !== null) window.turnstile?.reset(widget.current); } catch { /* shows again on the next try */ } }];
  }
  return function AgencyJoin({ onClose }) {
    const [f, setF] = React.useState({ name: '', registrationNo: '', about: '', logo: null, covers: [], office1: '', office2: '', phone: '', whatsapp: '', agents: '', contactName: '', contactEmail: '', contactPhone: '', consent: false, website: '' });
    const [state, setState] = React.useState({ busy: '', message: '', bad: [], done: false }), form = React.useRef(null), box = React.useRef(null), [token, reset] = useCheck(box, !state.done);
    const set = key => e => { const value = e.target.type === 'checkbox' ? e.target.checked : e.target.value; setF(o => ({ ...o, [key]: value })); setState(s => s.bad.includes(key) ? { ...s, bad: s.bad.filter(x => x !== key), message: '' } : s); };
    const show = bad => requestAnimationFrame(() => form.current?.querySelector(`[name="${bad[0]}"]`)?.focus());
    const pick = kind => async e => {
      const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
      const problem = validatePropertyFile(file) || (samePhoto(file, [f.logo, ...f.covers]) && 'You already added this photo. Please choose a different one.');
      if (problem) { setState(s => ({ ...s, photo: problem })); return; }
      setState(s => ({ ...s, busy: kind, photo: '' }));
      try { const { url } = await uploadPropertyFile(file), photo = { url, mark: file.name + '|' + file.size }; setF(o => kind === 'logo' ? { ...o, logo: photo } : { ...o, covers: [...o.covers, photo].slice(0, 3) }); setState(s => ({ ...s, busy: '' })); }
      catch (error) { setState(s => ({ ...s, busy: '', photo: error.message })); }
    };
    const send = async e => {
      e.preventDefault(); if (state.busy) return;
      const bad = joinProblems(f); if (bad.length) { setState(s => ({ ...s, message: 'Please check the marked answers.', bad })); show(bad); return; }
      if (!token) { setState(s => ({ ...s, message: 'Please complete the security check.', bad: [] })); return; }
      setState({ busy: 'send', message: '', bad: [], done: false });
      try { await sendJoin(joinBody(f, token)); setState({ busy: '', message: '', bad: [], done: true }); }
      catch (error) { reset(); setState({ busy: '', message: error.message, bad: error.fields || [], done: false }); if (error.fields) show(error.fields); }
    };
    React.useEffect(() => { if (!state.done) return; const title = document.getElementById('ag-joined'); title?.focus({ preventScroll: true }); title?.closest('dialog, .ag-page')?.scrollTo(0, 0); window.scrollTo(0, 0); }, [state.done]);
    if (state.done) return h('div', { className: 'ag-join ag-joined', role: 'status' }, h('h1', { id: 'ag-joined', tabIndex: -1 }, 'We have your details'),
      h('p', null, `Thank you, ${f.contactName.trim()}. We will check them, usually within 1 working day, and may call you.`), h('p', null, `We will email ${f.contactEmail.trim()} when your page is ready. Nothing is public until then.`),
      h('button', { type: 'button', className: 'ag-btn', onClick: onClose }, 'Go to DwellHunt'));
    const wrong = key => state.bad.includes(key) && HELP[key] && h('small', { className: 'ag-wrong' }, HELP[key]);
    const field = (key, label, { hint, area, ...extra } = {}) => h('label', { className: 'ag-field' }, h('span', null, label), hint && h('small', null, hint),
      h(area ? 'textarea' : 'input', { name: key, value: f[key], onChange: set(key), 'aria-invalid': state.bad.includes(key) || undefined, ...extra }), wrong(key));
    const photo = (item, remove, label) => h('span', { key: item.url, className: 'ag-thumb' }, h('img', { src: item.url, alt: label }), h('button', { type: 'button', onClick: remove }, 'Remove'));
    const choose = (kind, text) => h('label', { className: 'ag-choose', 'aria-disabled': !!state.busy }, h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', disabled: !!state.busy, onChange: pick(kind) }), state.busy === kind ? 'Uploading…' : text);
    return h('form', { ref: form, className: 'ag-join', onSubmit: send, noValidate: true },
      h('h1', { tabIndex: -1 }, 'Show all your homes in one place'),
      h('p', { className: 'ag-join-lead' }, 'Get a page for your agency, and let buyers call you directly. Free for now, with no commission on your deals. This form takes about 5 minutes.'),
      // Take this line away when three agencies have been helped.
      h('p', { className: 'ag-join-help' }, 'We help the first 3 agencies add their agents and homes.'),
      h('p', null, h('a', { className: 'ag-text-link', href: './#agency=sample', target: '_blank', rel: 'noopener' }, 'See a sample page')),
      h('fieldset', null, h('legend', null, 'Your agency'),
        field('name', 'Agency name', { maxLength: 120, autoComplete: 'organization' }), field('registrationNo', 'Business registration number (if you have one)', { maxLength: 40, hint: 'Only DwellHunt sees this.' }),
        field('about', 'About your agency', { area: true, rows: 4, maxLength: 600, hint: 'Two or three sentences: who you help and where you work.' })),
      h('fieldset', null, h('legend', null, 'Photos'),
        h('div', { className: 'ag-field' }, h('span', null, 'Logo'), f.logo ? photo(f.logo, () => setF(o => ({ ...o, logo: null })), 'Your logo') : choose('logo', 'Add your logo')),
        h('div', { className: 'ag-field' }, h('span', null, 'Large photos for the top of the page'), h('small', null, 'Up to 3 of your own photos. Wide photos look best.'),
          h('div', { className: 'ag-thumbs' }, f.covers.map((c, i) => photo(c, () => setF(o => ({ ...o, covers: o.covers.filter(x => x !== c) })), 'Photo ' + (i + 1))), f.covers.length < 3 && choose('cover', 'Add a photo'))), state.photo && h('p', { role: 'alert', className: 'ag-problem' }, state.photo)),
      h('fieldset', null, h('legend', null, 'How buyers reach you'), h('p', { className: 'ag-public' }, 'Everyone can see these on your page.'),
        field('phone', 'Number for calls', { type: 'tel', inputMode: 'tel', maxLength: 20, placeholder: '011 234 5678' }), field('whatsapp', 'WhatsApp number', { type: 'tel', inputMode: 'tel', maxLength: 20, placeholder: '077 123 4567' }),
        field('office1', 'Office address', { maxLength: 160 }), field('office2', 'Second office (if you have one)', { maxLength: 160 })),
      h('fieldset', null, h('legend', null, 'Your agents'),
        field('agents', 'Agents who are on DwellHunt', { area: true, rows: 3, maxLength: 1200, hint: 'Write the email each agent uses on DwellHunt, one on each line. We tell each agent when we add them. No agents yet? Leave this empty.' })),
      h('fieldset', null, h('legend', null, 'Who should we talk to?'), h('p', { className: 'ag-public' }, 'Only DwellHunt sees these.'),
        field('contactName', 'Your name', { maxLength: 120, autoComplete: 'name' }), field('contactEmail', 'Your email', { type: 'email', maxLength: 254, autoComplete: 'email' }), field('contactPhone', 'Your phone number', { type: 'tel', inputMode: 'tel', maxLength: 20, autoComplete: 'tel' })),
      h('input', { className: 'ag-trap', name: 'website', value: f.website, onChange: set('website'), tabIndex: -1, autoComplete: 'off', 'aria-hidden': 'true' }),
      h('label', { className: 'ag-consent' }, h('input', { type: 'checkbox', name: 'consent', checked: f.consent, onChange: set('consent'), 'aria-invalid': state.bad.includes('consent') || undefined }),
        h('span', null, 'I may act for this agency. DwellHunt may check these details, contact me and show the agency’s details to buyers, as the ', h('a', { href: './privacy.html', target: '_blank', rel: 'noopener noreferrer' }, 'privacy policy'), ' says.', wrong('consent'))),
      h('div', { ref: box, className: 'ag-check', 'aria-label': 'Security check' }), state.message && h('p', { role: 'alert', className: 'ag-problem' }, state.message),
      h('button', { type: 'submit', className: 'ag-btn', disabled: !!state.busy }, state.busy === 'send' ? 'Sending…' : 'Send my details'));
  };
}
