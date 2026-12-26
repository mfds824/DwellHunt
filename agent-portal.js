/* "List a property" page: a "Who's listing today?" chooser with agents first, the agent application, email-code
 * sign-in and the agent dashboard. Agents send listings through the owner form (owner-listing.js) with their session,
 * so every listing joins the same DwellHunt review. The backend is the Worker's /api/dwellhunt/agents/* routes. */
import { passwordKey, passwordProblem, repeatProblem } from './password-strength.js?v=20261221-pw2';
import { createLeadInbox, createLeadStore } from './agent-leads.js?v=20261228-ag8';
import { createAgentCrm } from './agent-crm.js?v=20261228-ag8';
import { createAgentAnalytics } from './agent-analytics.js?v=20261228-ag8';
import { createAgentTimes } from './agent-times.js?v=20261223-nl1';
import { hasAgency, agencyText } from './agent-profiles.js?v=20261228-ag8';
import { verifiedBadge } from './verified-badge.js?v=20261126-sp3';
import { uploadPropertyFile, validatePropertyFile } from './property-upload.js';
import { VIDEO_ACCEPT, VIDEO_HINT, VIDEO_PRIVACY, checkVideo, safeVideoUrl, uploadVideoFile, videoProgress } from './video-upload.js?v=20261227-nb1';
import { createDescriptionEditor } from './description-editor.js?v=20261228-ag8';
import { createNearbyEditor } from './nearby.js?v=20261227-nb1';
import { formatPriceInput, priceInWords } from './price-input.js?v=20261126-pw2';
import { createPhoneField, phoneWithCode, splitPhone } from './phone-field.js?v=20261218-p1';

const SESSION_KEY = 'dwellhunt_agent_session';
const WHATSAPP_URL = 'https://wa.me/94770153678?text=' + encodeURIComponent('Hi DwellHunt, I would like to list a property development.');

/** "Keep me signed in" uses localStorage; otherwise the sign-in lives in sessionStorage and ends with the browser tab. */
export function loadAgentSession(storage) {
  const stores = storage ? [storage] : [() => globalThis.localStorage, () => globalThis.sessionStorage];
  for (const entry of stores) {
    try {
      const s = JSON.parse((typeof entry === 'function' ? entry() : entry).getItem(SESSION_KEY) || 'null');
      if (s && /^[a-f0-9]{64}$/.test(s.session) && Date.parse(s.expires) > Date.now() && s.agent) return s;
    } catch { /* nothing saved, or storage unavailable */ }
  }
  return null;
}
export function clearAgentSession(storage) {
  for (const get of storage ? [() => storage] : [() => globalThis.localStorage, () => globalThis.sessionStorage]) {
    try { get().removeItem(SESSION_KEY); } catch { /* ignore */ }
  }
  try { window.dispatchEvent(new Event('dh-agent-session')); } catch { /* not in a browser */ }
}
export function saveAgentSession(value, remember = true) {
  clearAgentSession();
  try { (remember ? globalThis.localStorage : globalThis.sessionStorage).setItem(SESSION_KEY, JSON.stringify(value)); } catch { /* private mode */ }
  try { window.dispatchEvent(new Event('dh-agent-session')); } catch { /* not in a browser */ }
}

/** Keeps the saved sign-in's status current, so a newly approved agent loses the "waiting" state without signing in again. */
export function saveAgentStatus(status) {
  for (const get of [() => globalThis.localStorage, () => globalThis.sessionStorage]) {
    try {
      const s = JSON.parse(get().getItem(SESSION_KEY) || 'null');
      if (!s || !s.agent || !status || s.agent.status === status) continue;
      s.agent.status = status;
      get().setItem(SESSION_KEY, JSON.stringify(s));
      window.dispatchEvent(new Event('dh-agent-session'));
    } catch { /* storage unavailable */ }
  }
}

/** Friendly text for backend codes. */
export function agentMessage(code) {
  return ({
    HUMAN_VERIFICATION_REQUIRED: 'The security check expired or failed. Please complete it again.',
    INVALID_REQUEST: 'Some details need checking. Please review the highlighted fields.',
    INVALID_CODE: 'That code is not right. Check the latest email from DwellHunt and try again.',
    CODE_EXPIRED: 'That code has expired. Ask for a new code.',
    CODE_LOCKED: 'Too many wrong tries. Ask for a new code.',
    INVALID_LOGIN: 'That email and password did not work. Check them, or sign in with an email code. After several wrong tries, password sign-in pauses for 15 minutes.',
    PASSWORD_UNAVAILABLE: 'Password sign-in is not available right now. Please use an email code.',
    CODE_REQUIRED: 'For your security, please sign in with a new email code before changing your password.',
    SIGNED_OUT: 'Your sign-in has ended. Please sign in again.',
    RATE_LIMITED: 'Too many requests just now. Please try again later.',
    GOOGLE_FAILED: 'Google sign-in did not work. Please try the Google button again.',
    GOOGLE_UNAVAILABLE: 'Google sign-in is not available right now. Please use your email instead.',
    GOOGLE_NOT_APPROVED: 'There is no agent account for that Google email. Apply first.',
    GOOGLE_EMAIL_CODE: 'For that email address, please sign in with an email code or your password.',
    TIME_TAKEN: 'You already confirmed someone for this time.',
    TIME_PASSED: 'This time has already passed.',
    ALREADY_CONFIRMED: 'This viewing is already confirmed.',
    BUSY_RETRY: 'DwellHunt is busy for a moment. Please complete the security check again and retry.',
    LISTING_NOT_EDITABLE: 'This listing can no longer be changed here. Please message DwellHunt.',
    RENEW_NOT_YET: 'You can renew in the last 7 days before the listing ends.',
  })[code] || 'Something went wrong on our side. Please try again in a few minutes, or message us on WhatsApp.';
}

const RETRYABLE = new Set(['leads', 'leads/update', 'times', 'verify', 'password', 'listings/check', 'me', 'signout', 'profile', 'posts', 'posts/delete', 'telegram']);
/** POSTs to an agent route and returns the JSON body. Calls without a one-time human-check token are retried
 * a few times when the backend is briefly busy. Throws an Error whose message is safe to show. */
export async function agentCall(path, body, fetchImpl = fetch, pause = ms => new Promise(r => setTimeout(r, ms))) {
  for (let attempt = 0; ; attempt++) {
    try { return await agentCallOnce(path, body, fetchImpl); }
    catch (error) { if (error.code !== 'BUSY_RETRY' || !RETRYABLE.has(path) || attempt >= 3) throw error; await pause(1500 * (attempt + 1)); }
  }
}
async function agentCallOnce(path, body, fetchImpl) {
  const base = (globalThis.window?.DWELLHUNT_VIEWING || {}).agentApiUrl;
  if (!base) throw Object.assign(new Error('Agent accounts are being set up. Please try again soon.'), { code: 'NOT_CONFIGURED' });
  let response;
  try {
    response = await fetchImpl(base.replace(/\/$/, '') + '/' + path, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify(body) });
  } catch { throw Object.assign(new Error('We could not reach DwellHunt. Check your connection and try again.'), { code: 'NETWORK' }); }
  let data = {};
  try { data = await response.json(); } catch { /* handled below */ }
  if (!response.ok || data.ok !== true) throw Object.assign(new Error(agentMessage(data.code)), { code: data.code || 'SERVICE_UNAVAILABLE', fields: data.fields });
  return data;
}

/** Splits "+94771234567" for the owner form's country-code and number fields. */
export function phoneParts(phone) {
  const p = String(phone || '');
  return p.startsWith('+94') ? { countryCode: '+94', phoneNumber: p.slice(3) } : { countryCode: '', phoneNumber: '' };
}
export const POST_TOPICS = { listed: 'Just listed', price: 'Price reduced', viewing: 'Viewing slots open', closed: 'Rented / sold', tip: 'Market tip' };
/** The homes a post can be about: live ones, or for "Rented / sold" ones that have ended too. */
export const postHomes = (listings, topic) => (listings || []).filter(l => l.status === 'published' || (topic === 'closed' && ['withdrawn', 'expired'].includes(l.status)));
/** How long a story still shows, from the moment it was shared. */
export function storyLeft(at, now = Date.now()) { const hours = Math.ceil((Date.parse(at) + 24 * 3600000 - now) / 3600000); return hours > 1 ? `${hours} hours left` : 'less than 1 hour left'; }
export const AGENT_STATUS_LABELS = { 'pending review': 'In review', 'changes requested': 'Changes requested', published: 'Live',
  rejected: 'Not approved', expired: 'Ended', withdrawn: 'Closed' };
/** The dashboard's tabs, in order. The last one is remembered for the visit. */
export const DASH_TABS = [['leads', 'Leads'], ['pipeline', 'Pipeline'], ['analytics', 'Analytics'], ['times', 'Times'], ['listings', 'Listings'], ['account', 'Account']];
const TAB_KEY = 'dwellhunt_agent_tab';
/** Outline icons for the tabs (shown in the phone's bottom bar). */
const TAB_ICONS = {
  leads: ['M22 12h-6l-2 3h-4l-2-3H2', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'],
  pipeline: ['M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z', 'M8 7v7', 'M12 7v4', 'M16 7v9'],
  analytics: ['M3 3v18h18', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
  times: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  listings: ['m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9 22V12h6v10'],
  account: ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z'],
};
const isOpenLead = l => !['deal', 'not interested', 'did not come'].includes(l.status || 'new');
const needsReply = l => ['new', 'follow-up'].includes(l.status || 'new');
export function firstTab(hash = '', storage = globalThis.sessionStorage) {
  if (/^#agents=profile/.test(hash)) return 'account';
  let saved = ''; try { saved = storage?.getItem(TAB_KEY) || ''; } catch { /* storage can be blocked */ }
  return DASH_TABS.some(([key]) => key === saved) ? saved : 'leads';
}
const niceDate = iso => { const t = Date.parse(iso); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : ''; };

export function createListPropertyPage(React, { OwnerStart, OwnerListing, createOwnerDraft }) {
  const h = React.createElement, DescriptionEditor = createDescriptionEditor(React), NearbyEditor = createNearbyEditor(React);
  const PhoneField = createPhoneField(React);
  const primary = 'dh-agent-primary', secondary = 'dh-agent-secondary';

  /** Cloudflare human check for one action; returns [token, reset]. */
  function useHumanCheck(ref, action, active) {
    const [token, setToken] = React.useState('');
    const widget = React.useRef(null);
    React.useEffect(() => {
      const config = window.DWELLHUNT_VIEWING || {};
      if (!active || !ref.current || !config.turnstileSiteKey) return;
      let cancelled = false;
      const load = () => window.turnstile ? Promise.resolve(window.turnstile) : new Promise((resolve, reject) => {
        const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
        s.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('unavailable')); s.onerror = reject; document.head.append(s);
      });
      load().then(api => {
        if (cancelled || !ref.current) return;
        widget.current = api.render(ref.current, { sitekey: config.turnstileSiteKey, action, theme: 'light', size: 'flexible',
          callback: setToken, 'expired-callback': () => setToken(''), 'error-callback': () => setToken('') });
      }).catch(() => { /* the send button explains that the check is needed */ });
      return () => { cancelled = true; try { if (widget.current !== null && window.turnstile) window.turnstile.remove(widget.current); } catch { /* ignore */ } widget.current = null; setToken(''); };
    }, [active, action]);
    const reset = () => { setToken(''); try { if (widget.current !== null) window.turnstile?.reset(widget.current); } catch { /* ignore */ } };
    return [token, reset];
  }

  /** Google's own "Continue with Google" button. Shown only when a Google client ID is configured. */
  function GoogleButton({ onCredential, text = 'continue_with' }) {
    const box = React.useRef(null), latest = React.useRef(onCredential);
    latest.current = onCredential;
    const clientId = (window.DWELLHUNT_VIEWING || {}).googleClientId;
    React.useEffect(() => {
      if (!clientId || !box.current) return;
      let cancelled = false;
      const load = () => window.google?.accounts?.id ? Promise.resolve() : new Promise((resolve, reject) => {
        const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client?hl=en'; s.async = true;
        s.onload = resolve; s.onerror = reject; document.head.append(s);
      });
      load().then(() => {
        if (cancelled || !box.current) return;
        window.google.accounts.id.initialize({ client_id: clientId, callback: r => latest.current(r.credential) });
        window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', text, shape: 'pill', locale: 'en', width: Math.min(box.current.offsetWidth || 320, 400) });
      }).catch(() => { /* blocked or offline: the email sign-in still works */ });
      return () => { cancelled = true; };
    }, [clientId, text]);
    return clientId ? h('div', { ref: box, className: 'dh-agent-google' }) : null;
  }

  const KNOWN_KEY = 'dwellhunt_agent_known';
  const markKnown = () => { try { localStorage.setItem(KNOWN_KEY, '1'); } catch { /* private mode */ } };
  const isKnown = () => { try { return localStorage.getItem(KNOWN_KEY) === '1'; } catch { return false; } };
  const tabs = (active, onApply, onSignIn) => h('div', { className: 'dh-agent-tabs', role: 'tablist', 'aria-label': 'Agent portal' },
    h('button', { type: 'button', role: 'tab', 'aria-selected': active === 'apply', className: active === 'apply' ? 'is-active' : '', onClick: onApply }, 'New agent? Apply'),
    h('button', { type: 'button', role: 'tab', 'aria-selected': active === 'signin', className: active === 'signin' ? 'is-active' : '', onClick: onSignIn }, 'Approved? Sign in'));
  const input = (id, label, value, onChange, extra = {}) => h('div', { className: 'dh-agent-field' },
    h('label', { htmlFor: id }, label), h('input', { id, value, onChange: e => onChange(e.target.value), ...extra }));
  const shell = (...children) => h('div', { className: 'dh-owner dh-agent py-12 bg-stone-50 min-h-screen' }, h('div', { className: 'dh-agent-wrap' }, ...children));

  /** A password box with a Show/Hide button; autoComplete tells the browser when to offer to save or fill it. */
  function PasswordField({ id, label, value, onChange, autoComplete, hint }) {
    const [show, setShow] = React.useState(false);
    return h('div', { className: 'dh-agent-field' }, h('label', { htmlFor: id }, label),
      h('div', { className: 'dh-agent-password' },
        h('input', { id, name: 'password', type: show ? 'text' : 'password', value, onChange: e => onChange(e.target.value), autoComplete, maxLength: 128, required: true, 'aria-describedby': hint ? id + '-hint' : undefined }),
        h('button', { type: 'button', onClick: () => setShow(v => !v), 'aria-label': show ? 'Hide password' : 'Show password' }, show ? 'Hide' : 'Show')),
      hint && h('p', { id: id + '-hint', className: 'dh-agent-hint' }, hint));
  }

  /** start: "password" (normal), "first" (no password yet) or "email" (reset or change it). The last two begin with an emailed code. */
  function SignIn({ onSignedIn, onApply, onBack, start = 'password', knownEmail = '' }) {
    const [email, setEmail] = React.useState(knownEmail);
    const [password, setPassword] = React.useState('');
    const [newPassword, setNewPassword] = React.useState('');
    const [again, setAgain] = React.useState('');
    const [remember, setRemember] = React.useState(true);
    const [code, setCode] = React.useState('');
    const [step, setStep] = React.useState(start === 'password' ? 'password' : 'email');
    // Why the code is sent: 'first' creates a password, 'reset' replaces one, '' only signs in.
    const [reason, setReason] = React.useState({ first: 'first', email: 'reset' }[start] || '');
    const [pending, setPending] = React.useState(null);
    const [state, setState] = React.useState({ busy: false, message: '' });
    const check = React.useRef(null);
    const [token, reset] = useHumanCheck(check, 'agent_signin', (step === 'password' || step === 'email') && step);
    const go = next => { setStep(next); setHeld(''); setState({ busy: false, message: '' }); };
    const problem = message => setState({ busy: false, message });
    const emailOk = () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    const keep = r => { markKnown(); const session = { session: r.session, expires: r.expires, agent: r.agent }; saveAgentSession(session, remember); return session; };
    const login = async event => {
      event.preventDefault();
      if (!emailOk()) return problem('Enter the email address you applied with.');
      if (!password) return problem('Enter your DwellHunt password. If you have not made one yet, choose “Create my password” above.');
      if (!token) return problem('Please complete the security check.');
      setState({ busy: true, message: '' });
      try { onSignedIn(keep(await agentCall('login', { email: email.trim(), passwordKey: await passwordKey(password, email), remember, turnstile_token: token }))); }
      catch (error) { reset(); problem(error.message); }
    };
    const askCode = async event => {
      event.preventDefault();
      if (!emailOk()) return problem('Enter the email address you applied with.');
      if (!token) return problem('Please complete the security check.');
      setState({ busy: true, message: '' });
      try { await agentCall('code', { email: email.trim(), turnstile_token: token }); markKnown(); go('code'); }
      catch (error) { reset(); problem(error.message); }
    };
    const verify = async event => {
      event.preventDefault();
      if (!/^\d{6}$/.test(code.replace(/\s/g, ''))) return problem('Enter the 6-digit code from the email.');
      setState({ busy: true, message: '' });
      try {
        const r = await agentCall('verify', { email: email.trim(), code: code.replace(/\s/g, ''), remember });
        const session = keep(r);
        if (r.passwordSet === false || reason) { setPending(session); go('create'); } else onSignedIn(session);
      } catch (error) { problem(error.message); if (['CODE_EXPIRED', 'CODE_LOCKED'].includes(error.code)) { setCode(''); setStep('email'); } }
    };
    const create = async event => {
      event.preventDefault();
      const weak = passwordProblem(newPassword, email) || repeatProblem(newPassword, again);
      if (weak) return problem(weak);
      setState({ busy: true, message: '' });
      try { await agentCall('password', { session: pending.session, email: email.trim(), passwordKey: await passwordKey(newPassword, email) }); onSignedIn(pending); }
      catch (error) { problem(error.message); }
    };
    const [held, setHeld] = React.useState(''); // Google answered before the security check did
    const sendGoogle = async (credential, checked) => {
      setState({ busy: true, message: '' });
      try { onSignedIn(keep(await agentCall('google', { credential, remember, turnstile_token: checked }))); }
      catch (error) { reset(); problem(error.message); }
    };
    const google = credential => token ? sendGoogle(credential, token) : (setState({ busy: false, message: '' }), setHeld(credential));
    React.useEffect(() => {
      if (!held || !token) return;
      setHeld(''); sendGoogle(held, token);
    }, [held, token]);
    const emailField = input('dh-agent-signin-email', 'Email address', email, setEmail, { type: 'email', name: 'username', autoComplete: 'username', required: true });
    const captcha = h('div', { ref: check, key: step, className: 'dh-captcha', 'aria-label': 'Security check' });
    const keepBox = h('label', { className: 'dh-agent-remember' },
      h('input', { type: 'checkbox', checked: remember, onChange: e => setRemember(e.target.checked) }),
      h('span', null, 'Keep me signed in on this device for 30 days', h('small', null, 'Leave this unticked on a shared computer.')));
    const error = state.message && h('p', { role: 'alert', className: 'dh-agent-error' }, state.message);
    const link = (label, onClick) => h('button', { type: 'button', className: 'dh-agent-link', onClick }, label);
    const submit = (busy, label) => h('button', { type: 'submit', className: primary, disabled: state.busy }, state.busy ? busy : label);
    const notice = h('p', { className: 'dh-agent-notice' }, 'No account yet? ', link('Apply first', onApply), '. DwellHunt usually approves within 1 working day.');
    const waiting = held && h('p', { role: 'status', className: 'dh-agent-hint' }, 'Google is ready. You’ll be signed in as soon as the security check finishes.');
    const toCode = why => { setReason(why); go('email'); };
    const form = {
      password: () => h('form', { key: 'password', onSubmit: login, noValidate: true, className: 'dh-agent-form' },
        h('div', { className: 'dh-agent-first' },
          h('div', null, h('strong', null, 'First time signing in?'), h('span', null, 'You don’t have a password yet. Create one now.')),
          h('button', { type: 'button', className: secondary, onClick: () => toCode('first') }, 'Create my password')),
        emailField,
        h(PasswordField, { id: 'dh-agent-password', label: 'Your DwellHunt password', value: password, onChange: setPassword, autoComplete: 'current-password',
          hint: 'The password you created for DwellHunt, not your email password.' }),
        h('div', { className: 'dh-agent-row' }, link('Forgot password?', () => toCode('reset'))),
        keepBox, captcha, error, submit('Signing in…', 'Sign in'), h(GoogleButton, { onCredential: google }), waiting,
        h('button', { type: 'button', className: secondary, onClick: () => toCode('') }, 'Email me a code instead'), notice),
      email: () => h('form', { key: 'email', onSubmit: askCode, noValidate: true, className: 'dh-agent-form' },
        h('p', { className: 'dh-agent-lead' }, reason ? 'Two short steps:' : 'We’ll email you a 6-digit code.'),
        reason && h('ol', { className: 'dh-agent-two' },
          h('li', null, 'We email you a 6-digit code, to check it’s really you.'),
          h('li', null, reason === 'first' ? 'You choose a password. Next time, sign in with your email and that password.' : 'You choose a new password.')),
        emailField, keepBox, captcha, error, submit('Sending…', 'Email me a code'), reason !== 'reset' && h(GoogleButton, { onCredential: google }), waiting,
        link(reason === 'first' ? 'I already have a password' : 'Sign in with a password', () => { setReason(''); go('password'); }), notice),
      code: () => h('form', { key: 'code', onSubmit: verify, noValidate: true, className: 'dh-agent-form' },
        h('p', { className: 'dh-agent-lead' }, `If you have applied with ${email.trim()}, a 6-digit code arrives within a minute. Check your spam folder too. The code expires in 10 minutes.`),
        h('p', { className: 'dh-agent-notice' }, 'No email? Codes go only to the email you applied with, so you may need to ', link('apply first', onApply), '.'),
        input('dh-agent-code', '6-digit code', code, setCode, { inputMode: 'numeric', autoComplete: 'one-time-code', maxLength: 7, required: true }),
        reason && h('p', { className: 'dh-agent-hint' }, 'Next, you’ll choose your password.'),
        error, submit('Checking…', 'Continue'),
        link('Use a different email or send a new code', () => { setCode(''); go('email'); })),
      create: () => h('form', { key: 'create', onSubmit: create, noValidate: true, className: 'dh-agent-form' },
        h('p', { className: 'dh-agent-lead' }, 'Your email is confirmed. Choose a password just for DwellHunt. Next time, sign in with your email and this password.'),
        h('input', { type: 'email', name: 'username', value: email.trim(), readOnly: true, autoComplete: 'username', className: 'dh-agent-hidden-user', tabIndex: -1, 'aria-hidden': 'true' }),
        h(PasswordField, { id: 'dh-agent-new-password', label: reason === 'reset' ? 'New password' : 'Create a password', value: newPassword, onChange: v => { setNewPassword(v); problem(''); }, autoComplete: 'new-password',
          hint: 'At least 10 characters. Three unrelated words work well.' }),
        h(PasswordField, { id: 'dh-agent-again', label: 'Type the password again', value: again, onChange: v => { setAgain(v); problem(''); }, autoComplete: 'new-password' }),
        again && h('p', { role: 'status', className: 'dh-agent-match' + (repeatProblem(newPassword, again) ? '' : ' is-ok') }, repeatProblem(newPassword, again) ? 'The passwords don’t match yet' : '✓ The passwords match'),
        h('p', { className: 'dh-agent-hint' }, 'Your browser may offer to save it. Saving signs out your other devices.'),
        error, submit('Saving…', 'Save password'),
        h('button', { type: 'button', className: secondary, disabled: state.busy, onClick: () => onSignedIn(pending) }, 'Skip for now')),
    };
    return shell(
      h('button', { type: 'button', className: 'dh-agent-back', onClick: onBack }, '← Back'),
      h('section', { className: 'dh-agent-card' },
        h('p', { className: 'dh-agent-eyebrow' }, 'Agent portal'),
        step !== 'create' && tabs('signin', onApply, () => {}),
        h('h1', null, { password: 'Sign in as an agent', email: { first: 'Create your password', reset: 'Reset your password' }[reason] || 'Sign in with an email code', code: 'Check your email', create: reason === 'reset' ? 'Choose a new password' : 'Create your password' }[step]),
        form[step]()));
  }

  const APPLY_REASONS = [
    ['Serious buyers come first', 'Each buyer is marked HOT, WARM or Later, so you know who to call first.'],
    ['Hear about new buyers at once', 'Connect our Telegram bot. It messages you when a buyer asks about your home.'],
    ['Your WhatsApp reply is ready', 'We write the first message for you. Check it, change it and send it.'],
    ['Viewings at times that suit you', 'Set the times you are free. Buyers choose from them.']];
  /** A picture of "Reply next" with made-up buyers. It uses the dashboard's own styles, and nothing in it can be pressed. */
  function ApplySample() {
    const button = text => h('span', { key: text, className: 'dh-agent-secondary' }, text);
    return h('figure', { className: 'dh-apply-sample' },
      h('div', { className: 'dh-crm', 'aria-hidden': 'true' }, h('div', { className: 'dh-next' },
        h('div', { className: 'dh-next-head' }, h('p', { className: 'dh-next-label' }, 'Reply next'), h('span', { className: 'dh-apply-tag' }, 'Sample')),
        h('p', { className: 'dh-next-why' }, 'New buyer · waiting 2 hours'),
        h('div', { className: 'dh-lead', 'data-score': 'HOT' },
          h('div', { className: 'dh-lead-top' }, h('strong', null, 'Buyer A'), h('span', { className: 'dh-lead-priority', 'data-priority': 'HOT' }, 'HOT'), h('span', { className: 'dh-lead-stage' }, 'New')),
          h('p', { className: 'dh-agent-meta' }, '3-bedroom apartment · Wants to view on Saturday'),
          h('div', { className: 'dh-lead-actions' }, ['Call', 'WhatsApp', 'Email'].map(button))),
        h('div', { className: 'dh-next-then' }, h('p', null, 'Then'), h('ol', null,
          h('li', null, h('b', null, 'Buyer B'), h('span', null, 'WARM · waiting 1 day')),
          h('li', null, h('b', null, 'Buyer C'), h('span', null, 'Later · has a question')))))),
      h('figcaption', null, 'A sample of the agent dashboard. These buyers are not real.'));
  }

  function Apply({ onSignIn, onFirst, onBack }) {
    const formBox = React.useRef(null);
    const [f, setF] = React.useState({ name: '', agency: '', independent: false, email: '', phoneCountry: 'LK', countryCode: '+94', phoneNumber: '', registrationNo: '', consent: false });
    const [state, setState] = React.useState({ busy: false, message: '', fields: [], done: false });
    const check = React.useRef(null);
    const [token, reset] = useHumanCheck(check, 'agent_signup', !state.done);
    const set = key => value => setF(old => ({ ...old, [key]: value }));
    const phone = phoneWithCode(f.countryCode, f.phoneNumber);
    const submit = async event => {
      event.preventDefault();
      const missing = [];
      if (f.name.trim().length < 2) missing.push('name');
      if (!f.independent && f.agency.trim().length < 2) missing.push('agency');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) missing.push('email');
      if (!/^\+[1-9]\d{6,14}$/.test(phone)) missing.push('phone');
      if (!f.consent) missing.push('consent');
      if (missing.length) { setState({ busy: false, message: 'Please complete the highlighted fields.', fields: missing, done: false }); return; }
      if (!token) { setState({ busy: false, message: 'Please complete the security check.', fields: [], done: false }); return; }
      setState({ busy: true, message: '', fields: [], done: false });
      try {
        const r = await agentCall('signup', { name: f.name.trim(), agency: f.independent ? f.name.trim() : f.agency.trim(), email: f.email.trim(), phone, registrationNo: f.registrationNo.trim(),
          consent: true, showPhone: true, turnstile_token: token });
        // Only a saved application has a status. Without one, never say "Application received".
        if (!r.status) throw new Error('Your application was not saved. Please press Send application again.');
        markKnown();
        if (r.duplicate && r.status === 'approved') { reset(); setState({ busy: false, message: '', fields: [], done: false, approved: true }); return; }
        setState({ busy: false, message: '', fields: [], done: true, already: !!r.duplicate });
      } catch (error) { reset(); setState({ busy: false, message: error.message, fields: error.fields || [], done: false }); }
    };
    const bad = key => state.fields.includes(key) || undefined;
    if (state.done) return shell(h('section', { className: 'dh-agent-card dh-agent-center' },
      h('div', { className: 'dh-agent-icon is-ok', 'aria-hidden': 'true' }, '✓'),
      h('h1', null, state.already ? 'You’ve already applied' : 'Application received'),
      h('p', { className: 'dh-agent-lead' }, state.already
        ? `Your application for ${f.email.trim()} is waiting for approval. We’ll email you as soon as it’s approved, usually within 1 working day.`
        : `Thank you, ${f.name.trim()}. Our team will check your details, usually within 1 working day, and may call or WhatsApp you. We’ll email ${f.email.trim()} as soon as your account is approved.`),
      h('p', { className: 'dh-agent-notice' }, state.already ? 'You don’t have to wait to get ready: sign in now with that email and set up your profile. Nothing is shown publicly until you’re approved.'
        : 'You don’t have to wait to get ready: create your password now and set up your profile. Nothing is shown publicly until you’re approved.'),
      h('button', { type: 'button', className: secondary, onClick: state.already ? onSignIn : () => onFirst(f.email.trim()) }, state.already ? 'Sign in and set up my profile' : 'Create my password')));
    return shell(
      h('button', { type: 'button', className: 'dh-agent-back', onClick: onBack }, '← Back'),
      h('div', { className: 'dh-apply' },
      h('section', { className: 'dh-apply-pitch', 'aria-label': 'What agents get' },
        tabs('apply', () => {}, onSignIn),
        h('p', { className: 'dh-agent-eyebrow' }, 'For agents and agencies'),
        h('h1', null, 'Know which buyer to call first'),
        h('p', { className: 'dh-apply-lead' }, 'List your homes, get buyer enquiries and book viewings in one place.'),
        h('p', { className: 'dh-apply-free' }, h('strong', null, 'Free for agents now.'), ' No commission on your deals. We’ll tell you before any price changes.'),
        h('button', { type: 'button', className: primary + ' dh-apply-jump', onClick: () => formBox.current && formBox.current.scrollIntoView({ block: 'start' }) }, 'Apply now'),
        h(ApplySample),
        h('ul', { className: 'dh-apply-reasons' }, APPLY_REASONS.map(([title, text]) => h('li', { key: title }, h('strong', null, title), h('span', null, text))))),
      h('section', { ref: formBox, className: 'dh-agent-card dh-apply-form', 'aria-label': 'Agent application' },
        h('h2', null, 'Apply for an agent account'),
        h('p', { className: 'dh-agent-lead' }, 'We check every agent before they can list, so buyers know who they are dealing with.'),
        h('ol', { className: 'dh-agent-steps' },
          h('li', null, h('strong', null, 'Apply'), h('span', null, 'About 2 minutes')),
          h('li', null, h('strong', null, 'Set up'), h('span', null, 'Sign in and add your profile')),
          h('li', null, h('strong', null, 'Go live'), h('span', null, 'After we approve you, usually 1 working day'))),
        h('form', { onSubmit: submit, noValidate: true, className: 'dh-agent-form' },
          input('dh-agent-name', 'Your full name', f.name, set('name'), { autoComplete: 'name', 'aria-invalid': bad('name') }),
          !f.independent && input('dh-agent-agency', 'Agency or company name', f.agency, set('agency'), { autoComplete: 'organization', 'aria-invalid': bad('agency') }),
          h('label', { className: 'dh-agent-check' }, h('input', { type: 'checkbox', checked: f.independent, onChange: e => set('independent')(e.target.checked) }),
            h('span', null, 'I work on my own, not with an agency')),
          input('dh-agent-email', 'Work email', f.email, set('email'), { type: 'email', autoComplete: 'email', 'aria-invalid': bad('email') }),
          h(PhoneField, { id: 'dh-agent-phone', label: 'Phone / WhatsApp', className: 'dh-agent-field', invalid: !!bad('phone'),
            value: { country: f.phoneCountry, code: f.countryCode, number: f.phoneNumber },
            onChange: v => setF(old => ({ ...old, phoneCountry: v.country, countryCode: v.code, phoneNumber: v.number })) }),
          h('p', { className: 'dh-agent-hint' }, 'Buyers will see this number on your listings once you’re approved, so they can call or WhatsApp you.'),
          input('dh-agent-reg', 'Agent registration number (optional)', f.registrationNo, set('registrationNo'), { maxLength: 40 }),
          h('label', { className: 'dh-agent-consent', 'data-invalid': bad('consent') },
            h('input', { type: 'checkbox', checked: f.consent, onChange: e => set('consent')(e.target.checked) }),
            h('span', null, 'DwellHunt may use these details to check my application and contact me, and may show my phone number to buyers on my listings and profile, as described in the ', h('a', { href: './privacy.html', target: '_blank', rel: 'noopener noreferrer' }, 'privacy policy'), '.')),
          h('div', { ref: check, className: 'dh-captcha', 'aria-label': 'Security check' }),
          state.approved && h('p', { role: 'alert', className: 'dh-agent-notice' }, 'This email already has an approved agent account. ',
            h('button', { type: 'button', className: 'dh-agent-link', onClick: onSignIn }, 'Sign in instead →')),
          state.message && h('p', { role: 'alert', className: 'dh-agent-error' }, state.message),
          h('button', { type: 'submit', className: primary, disabled: state.busy }, state.busy ? 'Sending…' : 'Send application')))));
  }

  /** Uploads one photo with the same checks as listing photos; returns its Cloudinary address. */
  async function uploadPhoto(file) {
    const problem = validatePropertyFile(file);
    if (problem) throw new Error(problem);
    return (await uploadPropertyFile(file)).url;
  }

  const AGENT_LANGUAGES = ['English', 'Sinhala', 'Tamil', 'Hindi', 'Mandarin', 'Arabic', 'Russian', 'German', 'French', 'Japanese'];
  function ProfileEditor({ session, profile, pending, onSaved }) {
    const [f, setF] = React.useState({ bio: profile.bio || '', areas: (profile.areas || []).join(', '), logo: profile.logo || '',
      videoViewings: profile.videoViewings === true, showWhatsApp: profile.showWhatsApp === true,
      callOther: !!profile.callPhone, callPhone: splitPhone(profile.callPhone), languages: Array.isArray(profile.languages) ? profile.languages : [] });
    const toggleLanguage = l => setF(o => ({ ...o, languages: o.languages.includes(l) ? o.languages.filter(x => x !== l) : [...o.languages, l] }));
    const [state, setState] = React.useState({ busy: false, message: '', ok: false });
    const pick = React.useRef(null);
    const a = session.agent || {};
    const upload = async e => {
      const file = e.target.files && e.target.files[0]; e.target.value = '';
      if (!file) return;
      setState({ busy: true, message: 'Uploading photo…', ok: false });
      try { const url = await uploadPhoto(file); setF(o => ({ ...o, logo: url })); setState({ busy: false, message: 'Photo uploaded. Press Save profile to keep it.', ok: true }); }
      catch (error) { setState({ busy: false, message: error.message || 'The photo could not be uploaded.', ok: false }); }
    };
    const save = async e => {
      e.preventDefault(); setState({ busy: true, message: '', ok: false });
      try {
        await agentCall('profile', { session: session.session, bio: f.bio, areas: f.areas.split(',').map(x => x.trim()).filter(Boolean), logo: f.logo,
          videoViewings: f.videoViewings, showWhatsApp: f.showWhatsApp, callPhone: f.showWhatsApp && f.callOther ? phoneWithCode(f.callPhone.code, f.callPhone.number) : '', languages: f.languages });
        setState({ busy: false, message: 'Profile saved. Buyers can see it now.', ok: true }); onSaved();
      } catch (error) { setState({ busy: false, message: (error.fields || []).includes('callPhone') ? 'Please check the number for calls, for example 11 234 5678 with Sri Lanka (+94) chosen.' : error.message, ok: false }); }
    };
    return h('form', { id: 'dh-agent-profile', className: 'dh-agent-panel', onSubmit: save },
      h('div', { className: 'dh-agent-panel-head' }, h('h2', { className: 'dh-agent-h2' }, pending ? 'Your profile (not public yet)' : 'Your public profile'),
        a.id && !pending && h('a', { className: 'dh-agent-link', href: './#agent=' + a.id, target: '_blank', rel: 'noopener' }, 'View public profile ↗')),
      h('div', { className: 'dh-agent-logo-row' },
        h('span', { className: 'dh-agent-logo' }, f.logo ? h('img', { src: f.logo, alt: 'Your profile photo' }) : String(a.agency || '?').slice(0, 2).toUpperCase()),
        h('input', { ref: pick, type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true, onChange: upload }),
        h('button', { type: 'button', className: secondary, onClick: () => pick.current && pick.current.click(), disabled: state.busy }, f.logo ? 'Change profile photo' : 'Add profile photo'),
        f.logo && h('button', { type: 'button', className: 'dh-agent-link', onClick: () => setF(o => ({ ...o, logo: '' })) }, 'Remove')),
      h('div', { className: 'dh-agent-field' }, h('label', { htmlFor: 'dh-agent-bio' }, hasAgency(a) ? 'About your agency' : 'About you and your work'),
        h('textarea', { id: 'dh-agent-bio', rows: 3, maxLength: 600, value: f.bio, onChange: e => setF(o => ({ ...o, bio: e.target.value })), placeholder: 'What you specialise in and how long you have worked…' })),
      h('div', { className: 'dh-agent-field' }, h('label', { htmlFor: 'dh-agent-areas' }, 'Areas you specialise in (separate with commas)'),
        h('input', { id: 'dh-agent-areas', value: f.areas, onChange: e => setF(o => ({ ...o, areas: e.target.value })), placeholder: 'Colombo 05, Colombo 07, Rajagiriya' })),
      h('fieldset', { className: 'dh-agent-field dh-agent-choices' }, h('legend', null, 'Languages you can speak with buyers'),
        h('div', { className: 'dh-agent-chips' }, AGENT_LANGUAGES.map(l => h('label', { key: l, className: 'dh-agent-chip' + (f.languages.includes(l) ? ' is-on' : '') },
          h('input', { type: 'checkbox', checked: f.languages.includes(l), onChange: () => toggleLanguage(l) }), l)))),
      h('label', { className: 'dh-agent-check' },
        h('input', { type: 'checkbox', checked: f.videoViewings, onChange: e => setF(o => ({ ...o, videoViewings: e.target.checked })) }),
        h('span', null, h('strong', null, 'Offer video viewings'), h('span', { className: 'dh-agent-check-note' }, 'Show homes live to buyers who can’t visit. Buyers can then pick “Video call” when they ask about your listings. Your profile also shows a “Video viewings” badge.'))),
      state.message && h('p', { role: state.ok || state.busy ? 'status' : 'alert', className: state.ok ? 'dh-confirm is-ok' : state.busy ? 'dh-confirm is-busy' : 'dh-confirm is-error' }, state.message),
      h('label', { className: 'dh-agent-check' },
        h('input', { type: 'checkbox', checked: f.showWhatsApp, onChange: e => setF(o => ({ ...o, showWhatsApp: e.target.checked })) }),
        h('span', null, h('strong', null, 'Let buyers WhatsApp or call me from my listings'), h('span', { className: 'dh-agent-check-note' }, 'Your listings show WhatsApp and Call buttons next to the enquiry form. The numbers become visible to the public. Chats and calls are not saved in Your leads; enquiries sent through the form are.'))),
      f.showWhatsApp && h('fieldset', { className: 'dh-agent-field dh-agent-choices' }, h('legend', null, 'Which number should buyers use?'),
        h('label', { className: 'dh-agent-check' }, h('input', { type: 'radio', name: 'dh-agent-call', checked: !f.callOther, onChange: () => setF(o => ({ ...o, callOther: false })) }),
          h('span', null, `Use ${a.phone || 'my application number'} for WhatsApp and calls`)),
        h('label', { className: 'dh-agent-check' }, h('input', { type: 'radio', name: 'dh-agent-call', checked: f.callOther, onChange: () => setF(o => ({ ...o, callOther: true })) }),
          h('span', null, 'WhatsApp on that number, calls on a different number')),
        f.callOther && h(PhoneField, { id: 'dh-agent-call-phone', label: 'Number for calls', className: 'dh-agent-field',
          value: f.callPhone, onChange: v => setF(o => ({ ...o, callPhone: v })) })),
      h('button', { type: 'submit', className: primary, disabled: state.busy }, state.busy ? 'Saving…' : 'Save profile'));
  }

  /** Agents who joined before numbers were shown by default: one tap puts Call and WhatsApp on their listings. */
  function ShowNumber({ session, profile, onSaved }) {
    const [state, setState] = React.useState({ busy: false, message: '' });
    const a = session.agent || {};
    const turnOn = async () => {
      setState({ busy: true, message: '' });
      // The profile is saved as a whole, so everything already on it is sent back unchanged.
      try { await agentCall('profile', { session: session.session, bio: profile.bio || '', areas: profile.areas || [], logo: profile.logo || '', videoViewings: profile.videoViewings === true,
        languages: profile.languages || [], showWhatsApp: true, callPhone: '' }); onSaved(); }
      catch (error) { setState({ busy: false, message: error.message }); }
    };
    return h('div', { className: 'dh-agent-first dh-agent-number' },
      h('div', null, h('strong', null, 'Buyers can’t call or WhatsApp you yet'),
        h('span', null, `Show ${a.phone || 'your number'} on your listings and profile. Everyone who visits DwellHunt will be able to see it.`)),
      h('button', { type: 'button', className: primary, disabled: state.busy, onClick: turnOn }, state.busy ? 'Saving…' : 'Show my number'),
      state.message && h('p', { role: 'alert', className: 'dh-agent-error' }, state.message));
  }

  /** A live listing's verification: verified, requested, or a button to ask for it. */
  function CheckState({ session, listing: l, onChanged }) {
    const [state, setState] = React.useState({ busy: false, message: '' });
    if (l.check === 'checked') return h('small', { className: 'dh-agent-check-ok' }, '✓ Verified property');
    if (l.check === 'requested') return h('small', null, 'Verification requested');
    if (l.check !== 'not checked') return null;
    const ask = async () => {
      setState({ busy: true, message: '' });
      try { await agentCall('listings/check', { session: session.session, reference: l.reference }); onChanged(); }
      catch (error) { setState({ busy: false, message: error.message }); }
    };
    return h(React.Fragment, null,
      h('button', { type: 'button', className: 'dh-agent-link', disabled: state.busy, onClick: ask }, state.busy ? 'Sending…' : 'Request verification'),
      state.message && h('small', { role: 'alert', className: 'dh-agent-error-text' }, '⚠ ', state.message));
  }

  /** Words for the change history under a listing. */
  const historyLine = c => c.field === 'Renewed' ? `Renewed, now until ${c.now}`
    : c.field === 'Status' ? 'Marked rented / sold' : c.field === 'Under offer' ? (c.now === 'yes' ? 'Marked under offer' : 'Under offer removed')
    : c.field === 'Price' ? `Price ${c.old ? Number(c.old).toLocaleString('en-US') + ' → ' : ''}${Number(c.now).toLocaleString('en-US')}`
    : c.field === 'Floor plan' || c.field === 'Home tour video' ? `${c.field} ${c.now}` : 'Description changed';
  const RENEW_TICKS = [['available', 'It is still available'], ['price', 'The price is still right'], ['photos', 'The photos still show it as it is']];

  const MEDIA = {
    floorPlan: { title: 'Floor plan', add: 'Add a floor plan', swap: 'Change the floor plan', hint: 'JPG, PNG or WebP, up to 5 MB.', accept: 'image/jpeg,image/png,image/webp', check: validatePropertyFile, upload: uploadPropertyFile },
    tourVideo: { title: 'Home tour video', add: 'Add a home tour video', swap: 'Change the video', hint: VIDEO_HINT, accept: VIDEO_ACCEPT, check: checkVideo, upload: uploadVideoFile },
  };
  // The same reasons as Apps Script ListingMedia.gs DH_LISTING_MEDIA_REASONS.
  const WHY = { people: 'It shows a person or family photos.', home: 'It does not look like the same home as the photos.', copied: 'It seems to belong to someone else, or shows another company’s name.',
    private: 'It shows a phone number, a house or vehicle number, or a document.', unsuitable: 'It is not suitable for DwellHunt.' };
  /** One file on a live listing. A new file waits for DwellHunt's check; removing one works at once. */
  function MediaPart({ kind, session, listing: l, onChanged }) {
    const m = MEDIA[kind], picker = React.useRef(null), stop = React.useRef(null), now = l[kind], status = (l.media || {})[kind];
    const [agree, setAgree] = React.useState(false), [state, setState] = React.useState({ busy: '', message: '', ok: true });
    const run = async work => {
      try { setState({ busy: '', ok: true, message: await work() }); setAgree(false); onChanged(); }
      catch (error) { setState(stop.current?.signal.aborted ? { busy: '', ok: true, message: 'Upload cancelled. Your listing has not changed.' } : { busy: '', ok: false, message: error.message }); }
      finally { stop.current = null; }
    };
    const pick = async event => {
      const file = event.target.files[0]; event.target.value = '';
      if (!file) return;
      setState({ busy: 'Checking the file…', message: '', ok: true });
      const problem = await m.check(file);
      if (problem) { setState({ busy: '', message: problem, ok: false }); return; }
      const cancel = stop.current = new AbortController();
      const progress = p => !cancel.signal.aborted && setState({ cancel: true, busy: kind === 'tourVideo' ? videoProgress(p) : `Uploading… ${p}%. Keep this page open.`, message: '', ok: true });
      progress(0);
      run(async () => {
        const { url } = await m.upload(file, { onProgress: progress, signal: cancel.signal });
        if (cancel.signal.aborted) throw new Error('Upload cancelled.');
        setState({ busy: 'Saving…', message: '', ok: true });
        await agentCall('listings/edit', { session: session.session, reference: l.reference, op: 'media', kind, url, confirm: true });
        return 'Sent. It shows on your listing after DwellHunt checks it.';
      });
    };
    const remove = () => { setState({ busy: 'Removing…', message: '', ok: true });
      run(async () => { await agentCall('listings/edit', { session: session.session, reference: l.reference, op: 'media_remove', kind }); return `${m.title} removed.`; }); };
    return h('div', { className: 'dh-edit-media' },
      h('strong', null, m.title),
      now && (kind === 'floorPlan' ? h('img', { src: now, alt: 'Floor plan on this listing', loading: 'lazy' }) : safeVideoUrl(now) && h('video', { src: now, controls: true, playsInline: true, preload: 'none', 'aria-label': 'Home tour video on this listing' })),
      status === 'waiting' && h('p', { className: 'dh-edit-wait' }, now ? 'Your new file is waiting for DwellHunt to check it. Buyers still see the old one.' : 'Waiting for DwellHunt to check it. Buyers cannot see it yet.'),
      status === 'rejected' && h('p', { className: 'dh-agent-hint' }, `DwellHunt could not show your last file. ${WHY[(l.media || {})[kind + 'Why']] || ''} Please upload another one.`.replace('  ', ' ')),
      h('p', { className: 'dh-agent-meta' }, m.hint),
      h('label', { className: 'dh-agent-check' }, h('input', { type: 'checkbox', checked: agree, disabled: !!state.busy, onChange: e => setAgree(e.target.checked) }),
        h('span', null, kind === 'floorPlan' ? 'It is of this home and I have the right to use it.' : `It is of this home and I have the right to use it. ${VIDEO_PRIVACY}`)),
      h('div', { className: 'dh-edit-media-actions' },
        h('button', { type: 'button', className: 'dh-agent-secondary', disabled: !agree || !!state.busy, onClick: () => picker.current?.click() }, now || status === 'waiting' ? m.swap : m.add),
        (now || status === 'waiting') && h('button', { type: 'button', className: 'dh-agent-link', disabled: !!state.busy, onClick: remove }, 'Remove'),
        h('input', { ref: picker, hidden: true, type: 'file', accept: m.accept, onChange: pick })),
      state.busy && h('p', { role: 'status', className: 'dh-agent-meta' }, state.busy),
      state.busy && state.cancel && h('button', { type: 'button', className: 'dh-agent-secondary dh-edit-media-cancel', onClick: () => stop.current?.abort() }, 'Cancel upload'),
      state.message && h('p', { role: state.ok ? 'status' : 'alert', className: state.ok ? 'dh-confirm is-ok' : 'dh-confirm is-error' }, state.message));
  }

  /** Edit my listings: rented / sold, under offer, renew (after three ticks), price and description. Type, place, sizes and photos stay locked. */
  function ListingEditor({ session, listing: l, onChanged }) {
    const [open, setOpen] = React.useState(false), [sure, setSure] = React.useState(false);
    const [price, setPrice] = React.useState(formatPriceInput(String(l.price || '')));
    const [ticks, setTicks] = React.useState({}), [state, setState] = React.useState({ busy: false, message: '', ok: true });
    const live = l.status === 'published';
    const send = async (body, done) => {
      setState({ busy: true, message: '', ok: true });
      try { await agentCall('listings/edit', { session: session.session, reference: l.reference, ...body }); setState({ busy: false, message: done, ok: true }); setSure(false); setTicks({}); onChanged(); return true; }
      catch (error) { setState({ busy: false, message: error.message, ok: false }); return false; }
    };
    const priceNumber = Number(String(price).replace(/[,\s]/g, ''));
    const changed = {};
    if (priceNumber !== Number(l.price || 0)) changed.price = priceNumber;
    const bigRise = l.verified && changed.price && Number(l.price) > 0 && changed.price > Number(l.price) * 1.3;
    const priceOk = !changed.price || (Number.isFinite(priceNumber) && priceNumber > 0);
    if (!open) return h('div', { className: 'dh-edit-bar' },
      h('button', { type: 'button', className: 'dh-agent-secondary', onClick: () => setOpen(true), 'aria-expanded': false }, 'Edit'),
      l.underOffer && h('span', { className: 'dh-edit-offer' }, 'Under offer'),
      l.canRenew && h('span', { className: 'dh-edit-due' }, live ? 'Ends soon: renew it' : 'Ended: renew it'),
      state.message && h('small', { role: 'status', className: 'dh-agent-check-ok' }, state.message));
    return h('div', { className: 'dh-edit' },
      h('div', { className: 'dh-edit-head' }, h('h3', null, 'Edit this listing'),
        h('button', { type: 'button', className: 'dh-agent-link', onClick: () => { setOpen(false); setState({ busy: false, message: '', ok: true }); } }, 'Close')),
      live && h('section', { className: 'dh-edit-part' },
        h('h4', null, 'Is it still available?'),
        h('label', { className: 'dh-edit-switch' }, h('input', { type: 'checkbox', checked: l.underOffer, disabled: state.busy,
          onChange: e => send({ op: 'offer', value: e.target.checked }, e.target.checked ? 'Marked under offer.' : 'Under offer removed.') }),
          h('span', null, h('strong', null, 'Under offer'), h('small', null, 'Someone made an offer. The listing stays live with an “Under offer” label.'))),
        !sure ? h('button', { type: 'button', className: 'dh-agent-secondary', disabled: state.busy, onClick: () => setSure(true) }, 'Rented / sold')
          : h('div', { className: 'dh-edit-confirm', role: 'alertdialog', 'aria-label': 'Confirm rented or sold' },
              h('p', null, 'Take this listing off DwellHunt? Buyers will no longer see it. You cannot undo this.'),
              h('button', { type: 'button', className: primary, disabled: state.busy, onClick: () => send({ op: 'sold' }, 'Done. The listing is off DwellHunt.') }, state.busy ? 'Saving…' : 'Yes, it is rented / sold'),
              h('button', { type: 'button', className: 'dh-agent-link', onClick: () => setSure(false) }, 'No, keep it'))),
      l.canRenew && h('section', { className: 'dh-edit-part' },
        h('h4', null, live ? 'Renew for 1 more month' : 'This listing has ended. Renew it?'),
        RENEW_TICKS.map(([k, label]) => h('label', { key: k, className: 'dh-agent-check' },
          h('input', { type: 'checkbox', checked: ticks[k] === true, onChange: e => setTicks(t => ({ ...t, [k]: e.target.checked })) }), h('span', null, label))),
        h('button', { type: 'button', className: primary, disabled: state.busy || RENEW_TICKS.some(([k]) => ticks[k] !== true),
          onClick: () => send({ op: 'renew', confirm: { available: true, price: true, photos: true } }, 'Renewed for 1 more month.') }, 'Renew 1 month')),
      h('section', { className: 'dh-edit-part' },
        h('h4', null, 'Price'),
        h('label', null, `Price (${l.currency || 'LKR'}${l.pricePeriod ? ' per ' + l.pricePeriod : ''})`,
          h('input', { inputMode: 'numeric', value: price, onChange: e => setPrice(formatPriceInput(e.target.value)), 'aria-invalid': !priceOk || undefined })),
        priceNumber >= 100000 && priceInWords(String(priceNumber), l.currency || 'LKR') && h('p', { className: 'dh-agent-meta' }, priceInWords(String(priceNumber), l.currency || 'LKR')),
        bigRise && h('p', { className: 'dh-agent-hint' }, 'This is a rise of more than 30%. The listing stays live, and DwellHunt will check it again.'),
        h('button', { type: 'button', className: primary, disabled: state.busy || !changed.price || !priceOk,
          onClick: () => send({ op: 'details', ...changed }, 'Saved. Buyers see the change now.') }, state.busy ? 'Saving…' : 'Save price')),
      h('section', { className: 'dh-edit-part' }, h('h4', null, 'Description'),
        h(DescriptionEditor, { listing: l, busy: state.busy, onSave: description => send({ op: 'details', description }, 'Saved. Buyers see the new description now.') })),
      // Left out while Apps Script does not send the list.
      Array.isArray(l.nearby) && h('section', { className: 'dh-edit-part' }, h('h4', null, 'What is nearby'),
        h('p', { className: 'dh-agent-meta' }, 'Buyers see these as boxes on the listing page.'),
        h(NearbyEditor, { listing: l, busy: state.busy, onSave: nearby => send({ op: 'details', nearby }, 'Saved. Buyers see the places now.') })),
      l.media && h('section', { className: 'dh-edit-part' }, h('h4', null, 'Floor plan and video'),
        Object.keys(MEDIA).map(kind => h(MediaPart, { key: kind, kind, session, listing: l, onChanged }))),
      h('p', { className: 'dh-edit-locked' }, 'Type, sale or rent, location, sizes and photos stay as they were checked. To change these, send a new listing or message DwellHunt.'),
      l.history && l.history.length > 0 && h('section', { className: 'dh-edit-part' }, h('h4', null, 'Recent changes'),
        h('ul', { className: 'dh-edit-history' }, l.history.map((c, n) => h('li', { key: n }, h('span', null, historyLine(c)), h('small', null, niceDate(c.at)))))),
      state.message && h('p', { role: state.ok ? 'status' : 'alert', className: state.ok ? 'dh-confirm is-ok' : 'dh-confirm is-error' }, state.message));
  }

  /** Write a story (24 hours, on the agency's page) or a post. The home's name and price always come from the listing. */
  function PostForm({ session, listings, agencyPage, onChanged, asked, onAsked }) {
    const empty = { kind: agencyPage ? 'story' : 'post', topic: 'listed', listingRef: '', photo: '', caption: '' };
    const [open, setOpen] = React.useState(false), [f, setF] = React.useState(empty), [state, setState] = React.useState({ busy: '', message: '', ok: false });
    const panel = React.useRef(null);
    // The button at the top of the dashboard opens the form here, whichever tab the agent was on.
    React.useEffect(() => {
      if (!asked) return;
      setOpen(true); onAsked();
      requestAnimationFrame(() => panel.current?.scrollIntoView({ block: 'start' }));
    }, [asked]);
    const homes = postHomes(listings, f.topic), ref = homes.some(l => l.reference === f.listingRef) ? f.listingRef : (homes[0] || {}).reference || '', max = f.kind === 'story' ? 150 : 300;
    const say = (message, ok = false) => setState({ busy: '', message, ok });
    const chips = (name, legend, items) => h('fieldset', { className: 'dh-agent-field dh-agent-choices' }, h('legend', null, legend), h('div', { className: 'dh-agent-chips' }, items.map(([key, label]) =>
      h('label', { key, className: 'dh-agent-chip' + (f[name] === key ? ' is-on' : '') }, h('input', { type: 'radio', name: 'dh-post-' + name, checked: f[name] === key, onChange: () => { setF(o => ({ ...o, [name]: key })); say(''); } }), label))));
    const pick = async e => {
      const file = e.target.files && e.target.files[0]; e.target.value = ''; if (!file) return;
      setState({ busy: 'photo', message: '', ok: false });
      try { const url = await uploadPhoto(file); setF(o => ({ ...o, photo: url })); say(''); } catch (error) { say(error.message); }
    };
    const send = async e => {
      e.preventDefault(); if (state.busy) return;
      if (!ref) return say('Choose one of your homes first.');
      if (f.kind === 'story' && !f.photo) return say('Add a photo for your story.');
      setState({ busy: 'send', message: '', ok: false });
      try { await agentCall('posts', { session: session.session, kind: f.kind, topic: f.topic, listingRef: ref, photo: f.photo, caption: f.caption.trim().slice(0, max) });
        setF(empty); setOpen(false); say(f.kind === 'story' ? 'Your story is live for 24 hours.' : 'Your post is live.', true); onChanged(); }
      catch (error) { say((error.fields || []).includes('price') ? '“Price reduced” works after you lower the price in Edit listing.' : error.message); }
    };
    const note = state.message && h('p', { role: state.ok ? 'status' : 'alert', className: state.ok ? 'dh-confirm is-ok' : 'dh-confirm is-error' }, state.message);
    const noHome = !postHomes(listings, 'listed').length && !postHomes(listings, 'closed').length;
    return h('div', { ref: panel, className: 'dh-agent-panel dh-post-new' }, h('h2', { className: 'dh-agent-h2' }, agencyPage ? 'Stories and posts' : 'Posts'),
      h('p', { className: 'dh-agent-meta' }, agencyPage ? 'Tell buyers what is new. Stories and posts show on ' : 'Tell buyers what is new. Posts show on your public profile.', agencyPage && h('a', { className: 'dh-agent-link', href: './#agency=' + agencyPage.id, target: '_blank', rel: 'noopener' }, agencyPage.name + '’s page')),
      !open && note,
      noHome ? h('p', { className: 'dh-agent-hint' }, `You need a live home first. When one of your homes is live, you can share a ${agencyPage ? 'story or post' : 'post'} about it here.`)
      : !open ? h('div', null, h('button', { type: 'button', className: primary, onClick: () => { say(''); setOpen(true); } }, agencyPage ? 'Add a story or post' : 'Add a post'))
      : h('form', { className: 'dh-agent-form', onSubmit: send },
        agencyPage && chips('kind', 'What do you want to share?', [['story', 'Story, for 24 hours'], ['post', 'Post, until you remove it']]),
        chips('topic', 'What is it about?', Object.entries(POST_TOPICS).filter(([key]) => key !== 'tip')),
        homes.length ? h('div', { className: 'dh-agent-field' }, h('label', { htmlFor: 'dh-post-home' }, 'Which home?'), h('select', { id: 'dh-post-home', value: ref, onChange: e => { const listingRef = e.target.value; setF(o => ({ ...o, listingRef })); } }, homes.map(l => h('option', { key: l.reference, value: l.reference }, l.title))))
          : h('p', { className: 'dh-agent-hint' }, f.topic === 'closed' ? 'You have no closed listing yet. Close the listing first.' : 'You have no live home for this.'),
        h('div', { className: 'dh-agent-field' }, h('label', { htmlFor: 'dh-post-photo' }, f.kind === 'story' ? 'Photo' : 'Photo (optional)'),
          f.photo ? h('div', { className: 'dh-post-photo' }, h('img', { src: f.photo, alt: 'Your photo' }), h('button', { type: 'button', className: 'dh-agent-link', onClick: () => setF(o => ({ ...o, photo: '' })) }, 'Remove'))
            : h('input', { id: 'dh-post-photo', type: 'file', accept: 'image/jpeg,image/png,image/webp', disabled: !!state.busy, onChange: pick }),
          state.busy === 'photo' && h('p', { role: 'status', className: 'dh-agent-hint' }, 'Uploading…')),
        h('div', { className: 'dh-agent-field' }, h('label', { htmlFor: 'dh-post-text' }, 'Short message (optional)'),
          h('textarea', { id: 'dh-post-text', rows: 2, maxLength: max, value: f.caption, onChange: e => { const caption = e.target.value; setF(o => ({ ...o, caption })); }, placeholder: 'I am free to show this home on Saturday.' }), h('p', { className: 'dh-agent-hint' }, `${f.caption.length} of ${max} letters`)),
        note, h('div', { className: 'dh-post-send' }, h('button', { type: 'submit', className: primary, disabled: !!state.busy }, state.busy === 'send' ? 'Sharing…' : f.kind === 'story' ? 'Share story' : 'Share post'),
          h('button', { type: 'button', className: secondary, onClick: () => { setOpen(false); say(''); } }, 'Cancel'))));
  }

  function MyPosts({ session, posts: all, onChanged }) {
    const [busy, setBusy] = React.useState(''), posts = all.filter(p => !p.expired);
    if (!posts.length) return null;
    const remove = async id => { setBusy(id); try { await agentCall('posts/delete', { session: session.session, postId: id }); onChanged(); } catch { /* the list refreshes on the next load */ } setBusy(''); };
    return h('div', { className: 'dh-agent-panel' }, h('h2', { className: 'dh-agent-h2' }, posts.some(p => p.kind === 'story') ? 'Your stories and posts' : 'Your posts'),
      h('ul', { className: 'dh-agent-list' }, posts.map(p => h('li', { key: p.id },
        h('div', null, h('p', { className: 'dh-agent-title' }, p.caption || '(no message)'),
          h('p', { className: 'dh-agent-meta' }, `${p.kind === 'story' ? 'Story · ' + storyLeft(p.at) + ' · ' : ''}${POST_TOPICS[p.topic] || 'Post'} · ${niceDate(p.at)}${p.listingRef ? ' · ' + p.listingRef : ''}`)),
        h('button', { type: 'button', className: 'dh-agent-link', disabled: busy === p.id, onClick: () => remove(p.id) }, busy === p.id ? 'Deleting…' : 'Delete')))));
  }

  /** "Connect Telegram": a one-time link to the DwellHunt Agents bot, shown only once that bot is set up. */
  function TelegramConnect({ session, telegram }) {
    const [state, setState] = React.useState({ busy: false, link: '', message: '' });
    if (!telegram || !telegram.available) return null;
    const getLink = reconnect => {
      setState({ busy: true, link: '', message: '' });
      agentCall('telegram', { session: session.session, reconnect })
        .then(r => setState({ busy: false, link: r.link || '', ok: r.status === 'connected', message: r.status === 'connected' ? 'Telegram is already connected.' : r.link ? '' : 'Telegram is not available right now.' }))
        .catch(error => setState({ busy: false, link: '', ok: false, message: error.message }));
    };
    return h('div', { className: 'dh-agent-telegram' },
      h('p', null, telegram.connected ? '✅ Telegram connected. New enquiries and listing updates arrive in the DwellHunt Agents bot.'
        : 'See new buyers on Telegram at once. Tap a button to mark what happened. We also tell you when a listing is approved or needs renewing.'),
      state.link
        ? h('a', { className: primary, href: state.link, target: '_blank', rel: 'noopener noreferrer' }, 'Open Telegram to connect')
        : h('button', { type: 'button', className: telegram.connected ? 'dh-agent-link' : secondary, disabled: state.busy, onClick: () => getLink(telegram.connected) },
            state.busy ? 'Getting your link…' : telegram.connected ? 'Connect a different Telegram account' : 'Connect Telegram'),
      state.link && h('p', { className: 'dh-agent-meta' }, 'Tap Start in Telegram. The link works once and expires in 7 days.'),
      state.message && h('p', { className: state.ok ? 'dh-confirm is-ok' : 'dh-confirm is-error', role: 'status' }, state.message));
  }

  const LeadInbox = createLeadInbox(React, agentCall);
  const useLeads = createLeadStore(React, agentCall);
  const { Pipeline } = createAgentCrm(React, agentCall);
  const Analytics = createAgentAnalytics(React);
  const AgentTimes = createAgentTimes(React, agentCall);

  function Dashboard({ session, onCreate, onSignedOut, onChangePassword }) {
    const [data, setData] = React.useState({ loading: true, listings: [], posts: [], profile: null, telegram: null, passwordSet: false, message: '' });
    const [tick, setTick] = React.useState(0);
    const refresh = () => setTick(t => t + 1);
    const [tab, setTabNow] = React.useState(() => firstTab(location.hash));
    const [focus, setFocus] = React.useState(''), [share, setShare] = React.useState(false);
    const tabsRef = React.useRef(null);
    const setTab = (key, lead = '') => {
      setTabNow(key); setFocus(lead);
      try { sessionStorage.setItem(TAB_KEY, key); } catch { /* storage can be blocked */ }
      if (!lead) tabsRef.current?.scrollIntoView({ block: 'nearest' });
    };
    const pendingNow = (data.status || (session.agent || {}).status) === 'pending';
    const store = useLeads(pendingNow ? { session: '' } : session);
    React.useEffect(() => {
      let live = true;
      agentCall('me', { session: session.session })
        .then(r => { if (live) saveAgentStatus(r.agent?.status); if (live) setData({ loading: false, listings: r.listings || [], posts: r.posts || [], profile: r.profile || { bio: '', areas: [], logo: '' }, telegram: r.telegram || null, agencyPage: r.agencyPage || null, passwordSet: r.passwordSet === true, status: r.agent?.status, message: '' }); })
        .catch(error => { if (!live) return; if (error.code === 'SIGNED_OUT') { clearAgentSession(); onSignedOut(); } else setData(o => ({ ...o, loading: false, message: error.message })); });
      return () => { live = false; };
    }, [session.session, tick]);
    // "Edit profile" from the top-bar menu lands on the profile form once it has loaded.
    React.useEffect(() => {
      if (!data.profile || location.hash !== '#agents=profile') return;
      const timer = setTimeout(() => document.getElementById('dh-agent-profile')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 700);
      return () => clearTimeout(timer);
    }, [!!data.profile]);
    const signOut = () => { agentCall('signout', { session: session.session }).catch(() => {}); clearAgentSession(); onSignedOut(); };
    // Setting a password always needs a fresh emailed code, so this starts the code sign-in.
    const changePassword = () => { agentCall('signout', { session: session.session }).catch(() => {}); clearAgentSession(); onChangePassword(data.passwordSet); };
    const a = session.agent || {};
    // Waiting for approval: only the profile and password work (the backend refuses everything else).
    const pending = (data.status || a.status) === 'pending';
    return shell(
      h('section', { className: 'dh-agent-card dh-crm' },
        h('div', { className: 'dh-agent-dash-head' },
          h('div', null, h('p', { className: 'dh-agent-eyebrow' }, 'Agent portal · ', pending ? 'Waiting for approval' : verifiedBadge(h, 'sm')),
            h('h1', null, a.name || 'Your dashboard'), h('p', { className: 'dh-agent-lead' }, `${agencyText(a)}${a.id ? ' · ' + a.id : ''}`)),
          h('div', { className: 'dh-agent-dash-actions' },
            h('button', { type: 'button', className: primary, onClick: onCreate, disabled: pending }, pending ? 'New listing (after approval)' : '+ New listing'),
            !pending && !data.loading && !data.message && h('button', { type: 'button', className: secondary, onClick: () => { setTab('listings'); setShare(true); } }, data.agencyPage ? 'Add a story' : 'Add a post'),
            // Approved agents find these under Account.
            pending && !data.loading && h('button', { type: 'button', className: secondary, onClick: changePassword }, data.passwordSet ? 'Change password' : 'Create password'),
            pending && h('button', { type: 'button', className: secondary, onClick: signOut }, 'Sign out'))),
        pending && h('p', { className: 'dh-agent-notice', role: 'status' }, 'We’re checking your details. This usually takes 1 working day. Set up your profile below while you wait. Nothing is public yet, and listings and posts unlock when you’re approved.'),
        !data.loading && !pending && !data.message && data.profile && data.profile.showWhatsApp !== true && h(ShowNumber, { session, profile: data.profile, onSaved: refresh }),
        // Waiting agents see only their account. Approved agents get one tab at a time.
        !pending && h('nav', { ref: tabsRef, className: 'dh-crm-tabs', 'aria-label': 'Dashboard' }, DASH_TABS.map(([key, label]) =>
          h('button', { key, type: 'button', 'aria-current': tab === key ? 'page' : undefined, onClick: () => setTab(key) },
            h('svg', { className: 'dh-crm-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, TAB_ICONS[key].map(d => h('path', { key: d, d }))), h('span', null, label),
            key === 'leads' && store.data.leads.some(needsReply)
              ? h('span', { className: 'dh-crm-dot', 'aria-label': 'needs a reply' }) : null))),
        !pending && tab === 'leads' && !store.data.loading && !store.data.message && h('div', { className: 'dh-crm-today' },
          [['Need a reply', store.data.leads.filter(needsReply).length, 'alert'],
           ['Viewings confirmed', store.data.leads.filter(l => l.time && l.time.confirmed && l.time.ahead).length],
           ['Open leads', store.data.leads.filter(isOpenLead).length]].map(([k, n, kind]) =>
            h('div', { key: k, 'data-kind': kind }, h('span', null, k), h('b', null, n)))),
        !pending && tab === 'leads' && h(LeadInbox, { session, store, focus }),
        !pending && tab === 'pipeline' && h(Pipeline, { session, store, onOpen: id => setTab('leads', id) }),
        !pending && tab === 'analytics' && h(Analytics, { store, listings: data.listings, onGo: go => go.lead ? setTab('leads', go.lead) : setTab(go.tab) }),
        !pending && tab === 'times' && h(AgentTimes, { session }),
        !pending && tab === 'account' && !data.loading && h('div', { className: 'dh-crm-account' },
          h('button', { type: 'button', className: secondary, onClick: changePassword }, data.passwordSet ? 'Change password' : 'Create password'),
          h('button', { type: 'button', className: secondary, onClick: signOut }, 'Sign out')),
        !pending && tab === 'account' && !data.loading && h(TelegramConnect, { session, telegram: data.telegram }),
        !pending && tab === 'listings' && h('h2', { className: 'dh-agent-h2' }, 'Your listings'),
        pending || tab !== 'listings' ? null : data.loading ? h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your listings…')
          : data.message ? h('p', { role: 'alert', className: 'dh-agent-error' }, data.message)
          : !data.listings.length ? h('div', { className: 'dh-agent-empty' }, h('p', null, 'You haven’t sent any listings yet.'),
              h('p', null, 'Publish straight away, or send a listing to DwellHunt to verify first. Listings stay live for 1 month, and buyer enquiries are emailed to you.'))
          : h('ul', { className: 'dh-agent-list' }, data.listings.map(l => h('li', { key: l.reference },
              h('div', null, h('p', { className: 'dh-agent-title' }, l.title || l.reference),
                h('p', { className: 'dh-agent-meta' }, [l.reference, l.city, l.price ? `${l.currency} ${Number(l.price).toLocaleString('en-US')}${l.pricePeriod ? ' / ' + l.pricePeriod : ''}` : ''].filter(Boolean).join(' · '))),
              h('div', { className: 'dh-agent-status', 'data-status': l.status },
                AGENT_STATUS_LABELS[l.status] || l.status,
                l.status === 'published' && l.expiresAt ? h('small', null, 'until ' + niceDate(l.expiresAt)) : null,
                l.status === 'pending review' && l.sentAt ? h('small', null, 'sent ' + niceDate(l.sentAt)) : null,
                l.status === 'published' && h(CheckState, { session, listing: l, onChanged: refresh })),
              l.editable && h(ListingEditor, { key: l.reference, session, listing: l, onChanged: refresh }))))),
      !data.loading && data.profile && (pending || tab === 'listings' || tab === 'account') && h('div', { className: 'dh-agent-panels' },
        !pending && tab === 'listings' && h(PostForm, { session, listings: data.listings, agencyPage: data.agencyPage, onChanged: refresh, asked: share, onAsked: () => setShare(false) }),
        !pending && tab === 'listings' && h(MyPosts, { session, posts: data.posts, onChanged: refresh }),
        // Turning the number on above reloads this form, so its next save does not switch it off again.
        (pending || tab === 'account') && h(ProfileEditor, { key: 'profile' + (data.profile.showWhatsApp === true), session, profile: data.profile, pending, onSaved: refresh })));
  }

  function AgentPortal({ onBack }) {
    const [session, setSession] = React.useState(() => loadAgentSession());
    const [view, setView] = React.useState(() => loadAgentSession() ? 'dashboard'
      : /^#agents=signin/.test(location.hash) || isKnown() ? 'signin' : 'apply');
    const [draft, setDraft] = React.useState(null);
    const [start, setStart] = React.useState('password');
    React.useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); }, [view, !!draft]);
    const [knownEmail, setKnownEmail] = React.useState('');
    const signedOut = (next = 'password', email = '') => { setStart(next); setKnownEmail(email); setSession(null); setDraft(null); setView('signin'); };
    if (session && draft) return h(OwnerListing, { draft, onDraftChange: setDraft, agent: session, onStart: () => { setDraft(null); setView('dashboard'); } });
    if (session && view === 'create') return h(OwnerStart, { agent: session.agent, onAgencyPortal: () => setView('dashboard'),
      onContinue: (purpose, category) => {
        const a = session.agent || {};
        // The agent's verified identity is used by the backend; these fill the owner form's contact step.
        setDraft({ ...createOwnerDraft({ listingRole: 'owner', listingPurpose: purpose, propertyCategory: category }),
          ownerName: a.name || '', email: a.email || '', ...phoneParts(a.phone), preferredContact: 'whatsapp', step: 1 });
      } });
    if (session && view === 'dashboard') return h(Dashboard, { session, onCreate: () => setView('create'), onSignedOut: () => signedOut(), onChangePassword: had => signedOut(had ? 'email' : 'first', (session.agent || {}).email || '') });
    if (view === 'apply') return h(Apply, { onSignIn: () => { setStart('password'); setView('signin'); }, onFirst: email => { setStart('first'); setKnownEmail(email); setView('signin'); }, onBack });
    return h(SignIn, { start, knownEmail, onBack, onApply: () => setView('apply'), onSignedIn: s => { setSession(s); setView('dashboard'); } });
  }

  function Chooser({ onAgent, onOwner }) {
    const icon = d => h('svg', { className: 'dh-agent-choice-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d }));
    const point = text => h('li', null, h('span', { 'aria-hidden': 'true' }, '✓'), text);
    return shell(
      h('div', { className: 'dh-agent-hero' },
        h('span', { className: 'dh-agent-pill' }, 'FOR AGENTS, AGENCIES AND OWNERS'),
        h('h1', null, 'List a property on DwellHunt'),
        h('p', null, 'Who’s listing today?')),
      h('div', { className: 'dh-agent-choices' },
        h('section', { className: 'dh-agent-choice dh-agent-choice-main' },
          h('div', { className: 'dh-agent-choice-top' }, icon('M4 8h16v11H4zM9 8V5h6v3M4 13h16'), h('span', { className: 'dh-agent-tag' }, 'Most listings')),
          h('h2', null, 'I’m an agent or agency'),
          h('p', null, 'Free for agents now. Know which buyer to call first, and keep your homes and viewings in one place.'),
          h('ul', null, point('Serious buyers shown first'), point('New buyers sent to you on Telegram'), point('WhatsApp replies ready to send')),
          h('button', { type: 'button', className: primary, onClick: onAgent }, 'Agent sign-in or apply →'),
          h('a', { className: 'dh-agent-small', href: '#agency=join' }, 'Run an agency? Get a page for it'),
          h('a', { className: 'dh-agent-small', href: WHATSAPP_URL, target: '_blank', rel: 'noopener noreferrer' }, 'Development or housing project? Talk to us')),
        h('section', { className: 'dh-agent-choice' },
          h('div', { className: 'dh-agent-choice-top' }, icon('M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6')),
          h('h2', null, 'I own the property'),
          h('p', null, 'Free for owners. 7 short steps, and your phone number stays private.'),
          h('ul', null, point('Annex, apartment or villa'), point('Checked by DwellHunt'), point('Enquiries screened for you')),
          h('button', { type: 'button', className: secondary, onClick: onOwner }, 'List my property'))));
  }

  return function ListPropertyPage({ startAgent = false }) {
    const [mode, setMode] = React.useState(startAgent ? 'agent' : '');
    const [ownerDraft, setOwnerDraft] = React.useState(null);
    React.useEffect(() => { window.scrollTo({ top: 0, behavior: 'smooth' }); }, [mode]);
    if (mode === 'agent') return h(AgentPortal, { onBack: () => setMode('') });
    if (mode === 'owner') return ownerDraft
      ? h(OwnerListing, { draft: ownerDraft, onDraftChange: setOwnerDraft, onStart: () => { setOwnerDraft(null); setMode(''); } })
      : h(OwnerStart, { onAgencyPortal: () => setMode('agent'),
          onContinue: (purpose, category) => setOwnerDraft(createOwnerDraft({ listingRole: 'owner', listingPurpose: purpose, propertyCategory: category })) });
    return h(Chooser, { onAgent: () => setMode('agent'), onOwner: () => setMode('owner') });
  };
}
