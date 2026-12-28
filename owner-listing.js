import { OWNER_STEPS, CATEGORY_LABELS, OFFERED_TYPES, APARTMENT_TYPES, COMMERCIAL_TYPES, LAND_TYPES, TENANT_TYPES, ANNEX_POSITIONS, KITCHEN_TYPES, TENURES, VIEWS, SALE_SCOPES, rulesFor, createOwnerDraft, validateOwnerStep,
  validateOwnerDraft, publicOwnerListing, ownerSubmission, unusualFigures, floorAreaWarning, saveOwnerDraft, loadOwnerDraft, OWNER_DRAFT_KEY, combineOwnerPhone,
  validatePhotoCount, safeUploadUrl, titleProblem, directRental } from './owner-listing-model.js?v=20261228-bm1';
import { uploadPropertyFile, validatePropertyFile } from './property-upload.js';
import { VIDEO_ACCEPT, VIDEO_HINT, VIDEO_PRIVACY, checkVideo, safeVideoUrl, uploadVideoFile, videoProgress } from './video-upload.js?v=20261227-nb1';
import { placeLine } from './place-line.js?v=20261218-n1';
import { spellingFixes, applySpellingFixes } from './spelling.js?v=20261218-s1';
import { loadAgent } from './agent-profiles.js?v=20261228-bm1';
import { createPlaceBox } from './place-box.js?v=20261228-bm1';
import { createPhoneField } from './phone-field.js?v=20261218-p1';
import { createPriceInput } from './price-input.js?v=20261126-pw2';
import { suggestOwnerTitles, titleFactsKey } from './title-suggestions.js?v=20261228-bm1';
import { descriptionBlocks, listingKeyFacts } from './description-draft.js?v=20261228-bm1';
import { createDescriptionWriter, draftListing } from './description-editor.js?v=20261228-bm1';
import { createNearbyPicker, nearbyBoxes, publicArea } from './nearby.js?v=20261227-nb1';

const primary = 'px-6 py-3 rounded-xl bg-emerald-900 hover:bg-emerald-800 text-white font-bold text-xs disabled:opacity-40';
const secondary = 'px-5 py-2.5 rounded-xl border border-stone-200 text-xs font-bold text-stone-700 hover:bg-stone-50';
const control = 'w-full px-4 py-3 rounded-xl bg-stone-50 border border-stone-200 text-xs sm:text-sm text-stone-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-700';
const DISTRICTS = ['Ampara', 'Anuradhapura', 'Badulla', 'Batticaloa', 'Colombo', 'Galle', 'Gampaha', 'Hambantota', 'Jaffna', 'Kalutara', 'Kandy', 'Kegalle', 'Kilinochchi', 'Kurunegala', 'Mannar', 'Matale', 'Matara', 'Monaragala', 'Mullaitivu', 'Nuwara Eliya', 'Polonnaruwa', 'Puttalam', 'Ratnapura', 'Trincomalee', 'Vavuniya'];
const FEATURES = ['24-hour security', 'Backup power', 'Solar power', 'Air conditioning', 'Hot water', 'Lift access', 'Wheelchair access', 'Internet connection', 'Staff / maid room'];
/** Features that do not fit a type of home are not offered for it. */
const featuresFor = category => FEATURES.filter(f => !(f === 'Lift access' && ['villa', 'annex'].includes(category)) && !(f === 'Staff / maid room' && category === 'annex'));
const SHARED = ['Shared pool', 'Gym', 'Residents’ lounge', 'Children’s play area', 'Visitor parking'];
const WHATSAPP_URL = 'https://wa.me/94770153678?text=' + encodeURIComponent('Hi DwellHunt, I would like to list a property development.');

/** Turns a backend reply into a friendly message. */

export function submissionMessage(code) {
  return ({
    HUMAN_VERIFICATION_REQUIRED: 'The security check expired or failed. Please complete it again and press Send.',
    RATE_LIMITED: 'We have already received several listings from you today. Please try again tomorrow or message us on WhatsApp.',
    INVALID_REQUEST: 'Some details need checking. Please review the sections marked below.',
    PAYLOAD_TOO_LARGE: 'This listing is too large to send. Shorten the description and try again.',
    SIGNED_OUT: 'Your agent sign-in has ended. Your listing is still here — sign in again in a new tab, then press Send.',
  })[code] || 'We could not send your listing just now. Your details are still here — please try again in a few minutes.';
}
/** Sends the reviewed listing to DwellHunt. Throws an Error whose message is safe to show. */
export async function sendOwnerListing(url, submission, token, fetchImpl = fetch) {
  let response;
  try {
    response = await fetchImpl(url, { method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: JSON.stringify({ ...submission, turnstile_token: token }) });
  } catch { throw Object.assign(new Error(submissionMessage('NETWORK')), { code: 'NETWORK' }); }
  let body = {};
  try { body = await response.json(); } catch { /* handled below */ }
  if (!response.ok || body.ok !== true || !body.reference) throw Object.assign(new Error(submissionMessage(body.code)), { code: body.code || 'SERVICE_UNAVAILABLE', fields: body.fields });
  return { reference: String(body.reference), duplicate: body.duplicate === true, status: String(body.status || ''), timesUrl: timesUrl(body.reference, body.times) };
}
/** The page where a private owner chooses viewing times, or '' when the server sent no link for it. */
export function timesUrl(reference, times) {
  if (!times || !/^OL-\d{4}-\d{4}$/.test(String(reference)) || !/^\d{4}-\d{2}-\d{2}$/.test(String(times.week)) || !/^[a-f0-9]{64}$/.test(String(times.key))) return '';
  return `./owner-availability.html?r=${reference}&w=${times.week}&k=${times.key}`;
}

export function createOwnerStart(React) {
  const h = React.createElement;
  const choice = (name, value, current, set, text, disabled = false) => h('label', { key: value, 'data-selected': current === value,
    className: `dh-listing-choice p-3.5 rounded-2xl border text-center transition-all ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'} ${current === value ? 'bg-emerald-50/70 text-emerald-950 border-emerald-700 ring-2 ring-emerald-600/20' : 'bg-stone-50 text-emerald-900 border-emerald-700 hover:bg-emerald-50'}` },
    h('input', { type: 'radio', name, value, checked: current === value, disabled, onChange: () => set(value), className: 'sr-only' }), h('span', { className: 'font-bold text-sm' }, text),
    current === value && h('span', { className: 'dh-listing-check', 'aria-hidden': 'true' }, '✓'));
  /** agent (optional): a signed-in agent starting a new listing; onAgencyPortal then returns to their dashboard. */
  return function OwnerStart({ onContinue, onAgencyPortal, agent }) {
    const [purpose, setPurpose] = React.useState('');
    const [category, setCategory] = React.useState('');
    React.useEffect(() => { if (purpose === 'buy' && category === 'room') setCategory(''); }, [purpose]);
    return h('div', { className: 'dh-owner py-12 bg-stone-50 min-h-screen' }, h('div', { className: 'max-w-3xl mx-auto px-4 sm:px-6 lg:px-8' },
      h('div', { className: 'text-center max-w-xl mx-auto mb-10' },
        h('span', { className: 'inline-flex px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold mb-2' }, agent ? 'AGENT LISTING · ' + String(agent.agency || '').toUpperCase() : 'FOR PROPERTY OWNERS'),
        h('h1', { className: 'text-3xl sm:text-4xl font-black text-stone-900 tracking-tight' }, agent ? 'New listing' : 'List your property'),
        h('p', { className: 'text-stone-500 text-sm mt-2' }, agent ? 'Choose rent or sale and the property type. At the end you can publish straight away, or send it to DwellHunt to verify first.'
          : purpose === 'rent' ? 'Tell us about your home in 7 short steps. DwellHunt checks every listing. Renters then call or WhatsApp you directly.'
            : 'Tell us about your home in 7 short steps. DwellHunt checks every listing, keeps your phone number private and screens enquiries for you.')),
      h('section', { className: 'bg-white rounded-3xl p-6 sm:p-10 border border-stone-200/90 shadow-sm space-y-8' },
        h('fieldset', { className: 'space-y-3' }, h('legend', { className: 'text-xs font-bold text-stone-700 uppercase tracking-wider mb-2' }, 'I want to'),
          h('div', { className: 'grid grid-cols-2 gap-3' }, choice('owner-purpose', 'rent', purpose, setPurpose, 'Rent it out'), choice('owner-purpose', 'buy', purpose, setPurpose, 'Sell it'))),
        h('fieldset', { className: 'space-y-3' }, h('legend', { className: 'text-xs font-bold text-stone-700 uppercase tracking-wider mb-2' }, 'Property type'),
          h('div', { className: 'grid grid-cols-2 gap-3' }, OFFERED_TYPES.map(([value, text]) =>
            choice('owner-category', value, category, setCategory, text)))),
        h('div', { className: 'flex flex-wrap items-center justify-between gap-4' },
          h('span', { className: 'dh-owner-hint', role: 'status' }, purpose && category ? `${purpose === 'buy' ? 'Selling' : 'Renting out'} · ${CATEGORY_LABELS[category]}` : 'Choose both options to continue'),
          h('button', { type: 'button', className: primary, disabled: !purpose || !category, onClick: () => onContinue(purpose, category) }, 'Continue')),
        // Agents and development listings are offered on the "Who's listing today?" page, so owners see only their own form.
        agent && h('div', { className: 'dh-owner-note' }, h('button', { type: 'button', className: 'underline font-bold', onClick: onAgencyPortal }, '← Back to your dashboard')))));
  };
}

export function createOwnerListing(React) {
  const h = React.createElement;
  const PhoneField = createPhoneField(React), PlaceBox = createPlaceBox(React);
  const PriceInput = createPriceInput(React), DescriptionWriter = createDescriptionWriter(React), NearbyPicker = createNearbyPicker(React);
  const button = (label, onClick, className = secondary, rest = {}) => h('button', { type: 'button', className, onClick, ...rest }, label);
  /** agent (optional): { session, agent } of a signed-in agent; the listing is then sent to the agent route. */
  return function OwnerListing({ draft, onDraftChange, onStart, agent, loadTimes, onTimes }) {
    const d = draft, selection = d.selection, rules = rulesFor(selection.propertyCategory);
    const sale = selection.listingPurpose === 'buy', shortStay = !sale && d.rentalType === 'short-stay';
    const [errors, setErrors] = React.useState({});
    const [saveEnabled, setSaveEnabled] = React.useState(!!d.deviceSavingEnabled);
    const [saveState, setSaveState] = React.useState('');
    const [resume, setResume] = React.useState(null);
    const [notice, setNotice] = React.useState('');
    const [fileError, setFileError] = React.useState('');
    const [titleSuggestions, setTitleSuggestions] = React.useState(null);
    const [send, setSend] = React.useState({ phase: 'idle', message: '', reference: '' });
    // Verified agents choose: publish straight away (a plain listing) or send it to DwellHunt to verify first.
    const [publishNow, setPublishNow] = React.useState(true);
    // An agent's own profile says whether they offer video viewings (null until it is known).
    const [agentVideo, setAgentVideo] = React.useState(null);
    const agentId = agent && agent.agent && agent.agent.id;
    React.useEffect(() => {
      if (!agentId) return;
      let live = true;
      loadAgent(agentId).then(a => { if (live && a) setAgentVideo(a.videoViewings === true); });
      return () => { live = false; };
    }, [agentId]);
    // After an agent sends a listing: offer their viewing times once, only if buyers cannot see any yet.
    const [askTimes, setAskTimes] = React.useState(false);
    React.useEffect(() => {
      if (send.phase !== 'done' || !agent || !loadTimes) return undefined;
      let live = true;
      loadTimes().then(r => { if (live) setAskTimes(!(r.times && r.times.share)); }).catch(() => {});
      return () => { live = false; };
    }, [send.phase]);
    const [token, setToken] = React.useState('');
    const files = React.useRef(new Map());
    const heading = React.useRef(null), captcha = React.useRef(null), widget = React.useRef(null);
    const photoPicker = React.useRef(null), floorPlanPicker = React.useRef(null), videoPicker = React.useRef(null), stopVideo = React.useRef(null);
    const [videoState, setVideoState] = React.useState({ checking: false, error: '', percent: 0 });
    const latest = React.useRef(d); latest.current = d;
    const patch = changes => onDraftChange(value => ({ ...value, ...changes }));
    const change = (key, value) => {
      onDraftChange(old => { const next = { ...old, [key]: value }; if (key === 'city' || key === 'district') next.nearby = [];
        // A monthly rent must not stay as a nightly rate, or a 12-month lease as 12 nights.
        if (key === 'rentalType' && value !== old.rentalType) Object.assign(next, { price: '', minimumDuration: '', utilities: [], unusualConfirmed: false });
        if (key === 'countryCode' || key === 'phoneNumber') next.phone = combineOwnerPhone(next.countryCode, next.phoneNumber); return next; });
      setErrors(old => { const next = { ...old }; delete next[key]; if (key === 'publicBuildingName' || key === 'locationPrecision') delete next.title; return next; });
    };
    const go = step => { patch({ step }); setErrors({}); setNotice(''); };
    React.useEffect(() => { try { const saved = loadOwnerDraft(localStorage); if (saved && saved.draft.id !== d.id) setResume(saved); } catch { /* an old or damaged copy is ignored */ } }, []);
    React.useEffect(() => { heading.current?.focus(); window.scrollTo({ top: 0, behavior: 'smooth' }); }, [d.step, send.phase === 'done']);
    React.useEffect(() => {
      if (!saveEnabled || send.phase === 'done') return;
      const timer = setTimeout(() => {
        try { const at = saveOwnerDraft(localStorage, latest.current); setSaveState(`Saved on this browser at ${new Date(at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`); }
        catch { setSaveState('Could not save on this browser. Keep this page open.'); }
      }, 400);
      return () => clearTimeout(timer);
    }, [d, saveEnabled]);
    React.useEffect(() => () => { for (const p of [...latest.current.photos, latest.current.floorPlan, latest.current.tourVideo].filter(Boolean)) if (p.previewUrl) URL.revokeObjectURL(p.previewUrl); }, []);
    // Cloudflare human check on the review step (action "owner_listing").
    React.useEffect(() => {
      if (d.step !== 6 || send.phase === 'done' || !captcha.current) return;
      const config = window.DWELLHUNT_VIEWING || {};
      if (!config.turnstileSiteKey) return;
      let cancelled = false;
      const load = () => window.turnstile ? Promise.resolve(window.turnstile) : new Promise((resolve, reject) => {
        const s = document.createElement('script'); s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
        s.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error('unavailable')); s.onerror = reject; document.head.append(s);
      });
      load().then(api => {
        if (cancelled || !captcha.current) return;
        widget.current = api.render(captcha.current, { sitekey: config.turnstileSiteKey, action: 'owner_listing', theme: 'light', size: 'flexible',
          callback: value => setToken(value), 'expired-callback': () => setToken(''), 'error-callback': () => setToken('') });
      }).catch(() => setSend(old => ({ ...old, message: 'The security check could not load. Refresh the page and try again.' })));
      return () => { cancelled = true; try { if (widget.current !== null && window.turnstile) window.turnstile.remove(widget.current); } catch { /* ignore */ } widget.current = null; setToken(''); };
    }, [d.step, send.phase === 'done']);

    // Spelling help on the words buyers read: the browser underlines mistakes, and common property words get a
    // "Did you mean…?" the lister can accept or dismiss. Nothing changes without a tap.
    const [keepSpelling, setKeepSpelling] = React.useState([]);
    const SPELL_KEYS = ['title', 'building'];
    const spelling = key => {
      if (!SPELL_KEYS.includes(key)) return null;
      const fixes = spellingFixes(d[key]).filter(f => !keepSpelling.includes(f.from));
      if (!fixes.length) return null;
      return h('div', { className: 'dh-spell', role: 'status' },
        h('span', null, 'Did you mean ', h('strong', null, `“${applySpellingFixes(d[key], fixes)}”`), '?'),
        h('button', { type: 'button', className: 'dh-spell-use', onClick: () => change(key, applySpellingFixes(d[key], fixes)) }, 'Use this'),
        h('button', { type: 'button', className: 'dh-spell-keep', onClick: () => setKeepSpelling(old => [...old, ...fixes.map(f => f.from)]) }, 'Keep as typed'));
    };
    const field = (key, label, { type = 'text', optional = false, options, hint, action, place, ...extra } = {}) => {
      const id = `dh-owner-${key}`, error = errors[key];
      const props = { id, name: key, value: d[key], required: !optional, className: control, 'aria-invalid': !!error,
        'aria-describedby': [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined, onChange: event => change(key, event.target.value),
        ...(SPELL_KEYS.includes(key) ? { spellCheck: true, lang: 'en' } : {}), ...extra };
      const labelText = `${label}${optional ? ' (optional)' : ''}`;
      return h('div', { key, className: 'dh-owner-field' },
        action ? h('div', { className: 'dh-owner-title-heading' }, h('label', { htmlFor: id, className: 'block text-xs font-bold text-stone-700' }, labelText), action)
          : h('label', { htmlFor: id, className: 'block text-xs font-bold text-stone-700 mb-2' }, labelText),
        options ? h('select', props, h('option', { value: '' }, 'Choose…'), options.map(option => { const [value, text] = Array.isArray(option) ? option : [option, option]; return h('option', { key: value, value }, text); }))
          : place ? h(PlaceBox, { ...props, district: d.district, onPick: value => change(key, value) })
          : type === 'textarea' ? h('textarea', { ...props, rows: 5 })
          // Numbers use a text box that accepts only digits (and a decimal point where allowed), so arrow keys and the mouse
          // wheel cannot change a count by accident. Phones still show the number keypad.
          : type === 'number' ? (({ min, max, step, ...rest }) => h('input', { ...rest, type: 'text', inputMode: step === 'any' ? 'decimal' : 'numeric', autoComplete: 'off',
            value: rest.value ?? '', onChange: event => {
              const decimal = step === 'any', text = event.target.value.replace(decimal ? /[^\d.]/g : /\D/g, '');
              change(key, decimal ? text.replace(/(\..*)\./g, '$1') : text);
            } }))(props)
          : h('input', { ...props, type }),
        hint && h('p', { id: `${id}-hint`, className: 'dh-owner-hint' }, hint), spelling(key), error && h('p', { id: `${id}-error`, className: 'dh-owner-error' }, error));
    };
    const check = (key, label, hint) => h('div', { key, className: 'dh-owner-field' },
      h('label', { className: 'dh-owner-checkbox' }, h('input', { type: 'checkbox', name: key, checked: !!d[key], onChange: e => change(key, e.target.checked) }), h('span', null, label)),
      hint && h('p', { className: 'dh-owner-hint' }, hint), errors[key] && h('p', { className: 'dh-owner-error' }, errors[key]));
    const checks = (key, label, options) => h('fieldset', { key, className: 'dh-owner-field dh-listing-group' },
      h('legend', { className: 'block text-xs font-bold text-stone-700 mb-2' }, label),
      h('div', { className: 'dh-owner-checks' }, options.map(option => { const [value, text] = Array.isArray(option) ? option : [option, option];
        return h('label', { key: value, className: 'dh-owner-checkbox' }, h('input', { type: 'checkbox', checked: d[key].includes(value),
          onChange: e => change(key, e.target.checked ? [...d[key], value] : d[key].filter(item => item !== value)) }), text); })));
    const grid = (...children) => h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-4' }, ...children);
    const note = text => h('p', { className: 'dh-owner-note' }, text);

    // Photos are kept on this device until "Send for review"; nothing is uploaded before then.
    const pickFiles = (event, kind = 'photo') => {
      const picked = [...event.target.files]; event.target.value = '';
      if (kind === 'photo') { const limit = validatePhotoCount(latest.current.photos.length, picked.length); if (limit) { setFileError(limit); return; } }
      if (kind === 'floorPlan' && latest.current.floorPlan) { setFileError('Remove the current floor plan before choosing another.'); return; }
      setFileError('');
      const items = [];
      for (const file of picked) {
        const error = validatePropertyFile(file);
        if (error) { setFileError(`${file.name}: ${error}`); continue; }
        const item = { id: crypto.randomUUID(), name: file.name, kind, status: 'selected', url: '', previewUrl: URL.createObjectURL(file), error: '' };
        files.current.set(item.id, file); items.push(item);
      }
      onDraftChange(old => ({ ...old, photos: kind === 'photo' ? [...old.photos, ...items] : old.photos, floorPlan: kind === 'floorPlan' && items.length ? items[0] : old.floorPlan }));
      setErrors(old => { const next = { ...old }; delete next.photos; return next; });
    };
    const pickVideo = async event => {
      const file = event.target.files[0]; event.target.value = '';
      if (!file) return;
      setVideoState({ checking: true, error: '', percent: 0 });
      const error = await checkVideo(file);
      setVideoState({ checking: false, error, percent: 0 });
      if (error) return;
      const item = { id: crypto.randomUUID(), name: file.name, kind: 'tourVideo', status: 'selected', url: '', previewUrl: URL.createObjectURL(file), error: '' };
      files.current.set(item.id, file); patch({ tourVideo: item });
    };
    const removeFile = item => {
      if (item.previewUrl) URL.revokeObjectURL(item.previewUrl); files.current.delete(item.id);
      onDraftChange(old => ({ ...old, photos: old.photos.filter(p => p.id !== item.id), floorPlan: old.floorPlan?.id === item.id ? null : old.floorPlan,
        tourVideo: old.tourVideo?.id === item.id ? null : old.tourVideo }));
    };
    const reorder = (id, move) => onDraftChange(old => {
      const photos = [...old.photos], index = photos.findIndex(p => p.id === id), target = move === 'cover' ? 0 : index + move;
      if (index < 0 || target < 0 || target >= photos.length) return old;
      photos.splice(target, 0, photos.splice(index, 1)[0]); return { ...old, photos };
    });
    const tile = (item, index) => h('li', { key: item.id, className: 'dh-owner-photo' },
      item.kind === 'tourVideo' ? h('video', { src: item.previewUrl || item.url, controls: true, playsInline: true, preload: 'metadata', 'aria-label': 'Home tour video' })
      : item.previewUrl || item.url ? h('img', { src: item.previewUrl || item.url, alt: item.kind === 'photo' ? `Property photo ${index + 1}` : 'Floor plan' }) : h('div', { className: 'dh-owner-photo-placeholder' }, 'Add this photo again'),
      h('strong', null, item.name), item.kind === 'photo' && h('span', { className: 'dh-owner-hint' }, index === 0 ? 'Cover photo' : `Photo ${index + 1}`),
      item.status === 'uploading' && h('p', { role: 'status', className: 'dh-owner-hint' }, 'Uploading…'),
      item.status === 'failed' && h('p', { className: 'dh-owner-error', role: 'alert' }, item.error || 'This photo needs attention. Remove it and add it again.'),
      h('div', { className: 'dh-owner-photo-actions' }, item.kind === 'photo' && h(React.Fragment, null,
        button('Move earlier', () => reorder(item.id, -1), secondary, { disabled: index === 0 }), button('Move later', () => reorder(item.id, 1), secondary, { disabled: index === d.photos.length - 1 }),
        button(index === 0 ? 'Cover photo' : 'Make cover', () => reorder(item.id, 'cover'), secondary, { disabled: index === 0 })),
        button('Remove', () => removeFile(item), secondary, { 'aria-label': `Remove ${item.name}` })));

    // Three cards instead of a drop-down, each showing the exact words a buyer would read.
    const locationChoice = () => {
      const typed = d.city && d.district;
      const district = d.district || 'Colombo', city = d.city || 'Colombo 05', street = d.street || '12 Park Road';
      // The same line buyers will read, including the project name when it is ticked.
      const building = rules.building && d.publicBuildingName ? d.building : '';
      const options = [['district', 'District only', placeLine({ building, district })],
        ['area', 'Area only (recommended)', placeLine({ building, city, district })],
        ['exact', 'Full street address', placeLine({ building, address: street, city, district }, true)]];
      return h('fieldset', { key: 'locationPrecision', className: 'dh-listing-group dh-location-choice' },
        h('legend', { className: 'font-bold text-stone-900 mb-2' }, 'What location should buyers see?'),
        options.map(([value, title, shown], index) => h('label', { key: value, 'data-selected': d.locationPrecision === value },
          h('input', { type: 'radio', id: index ? undefined : 'dh-owner-locationPrecision', name: 'locationPrecision', value,
            checked: d.locationPrecision === value, onChange: () => change('locationPrecision', value) }),
          h('span', null, h('strong', null, title), h('small', null, `${typed ? 'Buyers see' : 'For example'}: ${shown}`)))),
        d.locationPrecision === 'district' && d.nearby.length > 0 && h('p', { role: 'status', className: 'dh-desc-hint' }, 'The places nearby will not be shown, because their names would show people the area.'),
        errors.locationPrecision && h('p', { role: 'alert', className: 'text-rose-700 text-xs' }, errors.locationPrecision));
    };
    const preview = publicOwnerListing({ ...d, photos: d.photos.map(p => p.previewUrl && !p.url ? { ...p, status: 'ready', url: 'https://res.cloudinary.com/preview' } : p) });
    const previewPhotos = d.photos.map(p => p.previewUrl || p.url).filter(Boolean);
    const priceText = () => `${d.currency} ${d.price ? Number(d.price).toLocaleString('en-US') : '—'}${sale ? '' : shortStay ? ' / night' : d.billingPeriod === 'year' ? ' / year' : d.billingPeriod === 'quarter' ? ' / quarter' : ' / month'}`;
    const locationText = placeLine(preview.location);
    const keyFacts = () => h('ul', { className: 'dh-owner-key-facts' }, listingKeyFacts(d).map((fact, i) => h('li', { key: fact.label }, i > 0 && h('span', { 'aria-hidden': true }, '·'), h('span', { 'aria-hidden': true }, fact.icon), h('span', null, fact.label))));
    const description = value => h('div', { className: 'dh-owner-description' }, descriptionBlocks(value).map((b, i) => b.type === 'list'
      ? h('ul', { key: i, className: 'dh-owner-description-features' }, b.items.map((item, j) => h('li', { key: j }, item))) : h('p', { key: i }, b.text)));
    const publicCard = () => h('section', { className: 'dh-owner-full-preview', 'aria-label': 'How your listing will look' },
      previewPhotos[0] ? h('img', { className: 'dh-owner-cover', src: previewPhotos[0], alt: 'Cover photo' }) : h('div', { className: 'dh-owner-photo-placeholder' }, 'Your cover photo appears here'),
      h('div', { className: 'dh-owner-preview-content' },
        h('p', { className: 'text-xs font-bold text-emerald-900' }, `${sale ? 'For sale' : shortStay ? 'Short stay' : 'For rent'} · ${CATEGORY_LABELS[selection.propertyCategory]}`),
        h('h3', { className: 'text-xl font-bold text-stone-900' }, preview.title || 'Your listing title'),
        h('p', { className: 'font-bold text-emerald-900' }, priceText()), h('p', null, locationText || 'Location'), keyFacts(),
        description(preview.description || 'Your description'),
        preview.nearby && h('div', { className: 'dh-owner-near' }, h('p', { className: 'text-xs font-bold text-emerald-900' }, 'What is nearby'), nearbyBoxes(h, preview.nearby, { link: false })),
        h('p', { className: 'dh-owner-hint' }, agent ? `Listed by ${(agent.agent && agent.agent.agency) || preview.contact.displayName} · DwellHunt Verified agent · Enquiries through DwellHunt`
          : `Listed by ${preview.contact.displayName} · Verified by DwellHunt · ${directRental(d) ? 'Renters contact you directly' : 'Enquiries through DwellHunt'}`)));

    const pets = !sale && field('petsAllowed', 'Pets', { optional: true, options: [['yes', 'Pets allowed'], ['no', 'No pets'], ['ask', 'Ask first']] });
    const terms = () => sale ? h(React.Fragment, null,
        grid(field('currency', 'Currency', { options: ['LKR', 'USD', 'GBP', 'AED'] }),
          h(PriceInput, { value: String(d.price), onChange: value => change('price', value), currency: d.currency, label: 'Asking price', error: errors.price, className: control })),
        check('negotiable', 'The price is negotiable'),
        field('saleAvailability', 'Availability', { options: ['Available now', 'Available on agreement', 'Under construction'] }))
      : h(React.Fragment, null,
        field('rentalType', 'Type of rental', { options: [['long-term', 'Long-term rental (months or years)'], ['short-stay', 'Short stay (nightly)']] }),
        shortStay ? grid(field('currency', 'Currency', { options: ['LKR', 'USD', 'GBP', 'AED'] }), h(PriceInput, { value: String(d.price ?? ''), onChange: value => change('price', value), currency: d.currency, label: 'Nightly rate', error: errors.price, className: control }),
            field('minimumDuration', 'Minimum nights', { type: 'number', min: 1, step: 1 }), field('maxGuests', 'Most guests allowed', { type: 'number', min: 1, step: 1 }),
            field('checkInTime', 'Check-in from', { type: 'time' }), field('checkOutTime', 'Check-out by', { type: 'time' }), pets)
          : h(React.Fragment, null, grid(field('currency', 'Currency', { options: ['LKR', 'USD', 'GBP', 'AED'] }),
            h(PriceInput, { value: String(d.price ?? ''), onChange: value => change('price', value), currency: d.currency, label: 'Rent', error: errors.price, className: control }),
            field('billingPeriod', 'Rent is paid', { options: [['month', 'Monthly'], ['quarter', 'Quarterly (every 3 months)'], ['year', 'Yearly']] }),
            field('minimumDuration', 'Minimum lease (months)', { type: 'number', min: 1, step: 1 }),
            field('advanceMonths', 'Advance (months of rent)', { type: 'number', min: 0, max: 24, step: 1, hint: 'Rent paid in advance before moving in. Enter 0 if none.' }),
            Number(d.advanceMonths) > 0 && field('firstRent', 'The first rent payment', { options: [['extra', 'Paid on top of the advance'], ['included', 'Already part of the advance']] }),
            h(PriceInput, { id: 'dh-owner-securityDeposit', name: 'securityDeposit', required: false, value: String(d.securityDeposit ?? ''),
              onChange: value => change('securityDeposit', value), currency: d.currency, label: 'Refundable security deposit', error: errors.securityDeposit, className: control }),
            field('noticePeriod', 'Notice period (months)', { type: 'number', min: 0, step: 1, optional: true }),
            field('availableFrom', 'Available from', { type: 'date' })),
            checks('tenantTypes', 'Suitable for (optional)', TENANT_TYPES),
            grid(pets,
              field('separateMeters', 'Electricity & water meters', { optional: true, options: [['yes', 'Separate meters'], ['no', 'Shared meters'], ['partly', 'Separate for one of them']] })),
            rules.apartment && check('maintenanceIncluded', 'Maintenance charges are included in the rent')),
        checks('utilities', 'Included in the price (optional)', shortStay ? ['Electricity', 'Internet', 'Cleaning', 'Cook'] : ['Water', 'Electricity', 'Internet', 'Gas', 'Cleaning']),
        shortStay && field('availabilityNote', 'Availability notes', { type: 'textarea', optional: true, hint: 'For example blocked dates or seasonal rates. Guests ask you about their dates directly.' }));
    const sections = [
      () => h(React.Fragment, null, note(!agent && directRental(d) ? 'Your phone number is shown on your listing, so renters can call or WhatsApp you directly. Your name and email are never shown.' : 'Only DwellHunt sees these details. Your phone number and email are never shown on the website.'), grid(
        field('ownerName', 'Your name', { autoComplete: 'name' }), field('email', 'Email', { type: 'email', autoComplete: 'email' }),
        h(PhoneField, { key: 'phone', id: 'dh-owner-phoneNumber', label: 'Phone / WhatsApp', className: 'dh-owner-field', hint: 'We call or WhatsApp you once to verify the listing.',
          value: { country: d.phoneCountry || 'LK', code: d.countryCode || '+94', number: d.phoneNumber || '' }, error: errors.countryCode || errors.phoneNumber,
          onChange: v => { onDraftChange(old => ({ ...old, phoneCountry: v.country, countryCode: v.code, phoneNumber: v.number, phone: combineOwnerPhone(v.code, v.number) }));
            setErrors(old => { const n = { ...old }; delete n.countryCode; delete n.phoneNumber; return n; }); } }),
        field('preferredContact', 'Best way to reach you', { options: [['whatsapp', 'WhatsApp'], ['phone', 'Phone call'], ['email', 'Email']] }))),
      () => h(React.Fragment, null, note('Your street address stays private. You choose what the public sees in the Visibility step.'), grid(
        field('district', 'District', { options: DISTRICTS }), field('city', 'City / area', { placeholder: 'e.g. Colombo 05, Nugegoda, Kandy', place: true }),
        !rules.landOnly && field('street', 'Street address', { autoComplete: 'street-address' }),
        rules.building && field('building', 'Apartment project name', { placeholder: 'e.g. Prime Residencies' }), rules.building && field('unit', 'Unit / apartment number', { optional: true }),
        rules.apartment && field('apartmentType', 'Apartment type', { optional: true, options: APARTMENT_TYPES }),
        rules.commercial && field('commercialType', 'Type of space', { optional: true, options: COMMERCIAL_TYPES }))),
      () => h(React.Fragment, null,
        rules.annex && sale && field('saleScope', 'What does the sale include?', { options: SALE_SCOPES, hint: d.saleScope === 'with-house' ? 'Below, count the rooms and floor area of the house and the annex together.' : d.saleScope === 'annex-only' ? 'Below, count the rooms and floor area of the annex only.' : undefined }),
        grid(
        rules.rooms && field('bedrooms', 'Bedrooms', { type: 'number', min: 0, step: 1 }), rules.rooms && field('bathrooms', 'Bathrooms', { type: 'number', min: 0, step: 1 }),
        rules.roomOnly && field('bathroomType', 'Bathroom', { options: [['attached', 'Attached bathroom'], ['shared', 'Shared bathroom']] }),
        rules.floorArea && field('floorArea', 'Floor area', { type: 'number', min: 1, step: 'any', hint: floorAreaWarning(d) ? '⚠ ' + floorAreaWarning(d) : undefined }), rules.floorArea && field('floorUnit', 'Unit', { options: [['sqft', 'Square feet'], ['sqm', 'Square metres']] }),
        rules.land && field('landArea', 'Land area', { type: 'number', min: 0.01, step: 'any' }), rules.land && field('landUnit', 'Unit', { options: [['perches', 'Perches'], ['acres', 'Acres'], ['sqft', 'Square feet'], ['sqm', 'Square metres']] }),
        rules.landOnly && field('landType', 'Land type', { options: LAND_TYPES }), rules.floors && field('floors', 'Number of floors', { type: 'number', min: 1, step: 1 }),
        !rules.landOnly && field('furnishing', 'Furnishing', { options: [['unfurnished', 'Unfurnished'], ['semi-furnished', 'Partly furnished'], ['fully-furnished', 'Fully furnished']] }),
        !rules.landOnly && field('condition', 'Condition', { options: ['New', 'Good condition', 'Needs renovation', ...(sale ? ['Under construction'] : [])] }),
        !rules.landOnly && !rules.roomOnly && field('parking', 'Parking spaces', { type: 'number', min: 0, step: 1 }),
        !rules.landOnly && !rules.roomOnly && Number(d.parking) > 0 && field('parkingType', 'Parking type', { optional: true, options: [['covered', 'Covered'], ['open', 'Open'], ['street', 'On the street']] }),
        rules.annex && field('annexPosition', 'Where is the annex?', { options: ANNEX_POSITIONS }),
        rules.annex && field('separateEntrance', 'Entrance', { options: [['yes', 'Own separate entrance'], ['no', 'Shared entrance with the main house']] }),
        rules.annex && field('kitchenType', 'Kitchen', { options: KITCHEN_TYPES }),
        rules.annex && !sale && field('ownerOnPremises', 'Does the owner live on the same property?', { optional: true, options: [['yes', 'Yes, in the main house'], ['no', 'No']] }),
        rules.annex && sale && field('landArea', d.saleScope === 'annex-only' ? 'Land share with the annex' : 'Total land area', { type: 'number', min: 0.01, step: 'any' }),
        rules.annex && sale && field('landUnit', 'Unit', { options: [['perches', 'Perches'], ['acres', 'Acres'], ['sqft', 'Square feet'], ['sqm', 'Square metres']] }),
        rules.homeFacts && sale && field('tenure', 'Ownership', { optional: true, options: TENURES, hint: 'Buyers see this as your own statement, not as something DwellHunt has checked.' }),
        rules.homeFacts && sale && field('roadWidth', 'Road width in feet', { type: 'number', min: 3, step: 'any', optional: true }),
        rules.homeFacts && sale && field('yearBuilt', 'Year built', { type: 'number', min: 1700, step: 1, optional: true }),
        rules.apartment && field('floorNumber', 'Floor number', { type: 'number', min: -10, step: 1, hint: '0 = ground floor.' }),
        rules.apartment && h(PriceInput, { id: 'dh-owner-maintenance', name: 'maintenance', required: false, value: String(d.maintenance ?? ''),
          onChange: value => change('maintenance', value), currency: d.currency, label: 'Maintenance charge per month', error: errors.maintenance, className: control })),
        rules.apartment && h(React.Fragment, null, check('balcony', 'Balcony'), field('view', 'View', { optional: true, options: VIEWS, hint: 'The main view from the windows or balcony.' }),
          checks('sharedFacilities', 'Building facilities (optional)', SHARED)),
        rules.outdoor && h(React.Fragment, null, check('garden', 'Garden'), check('pool', 'Private pool')),
        !rules.apartment && !rules.landOnly && field('view', 'View', { optional: true, options: VIEWS, hint: 'The main view from the property.' }),
        !rules.landOnly && checks('features', 'Features (optional)', featuresFor(d.selection.propertyCategory))),
      () => h(React.Fragment, null, terms(),
        unusualFigures(d).length > 0 && h('div', { className: 'dh-owner-note space-y-2' }, h('strong', null, 'Please double-check:'),
          h('ul', { className: 'list-disc pl-5' }, unusualFigures(d).map(w => h('li', { key: w }, w))),
          check('unusualConfirmed', 'These figures are correct'))),
      () => h(React.Fragment, null,
        field('title', 'Listing title', { maxLength: 96, action: button('✨ Suggest titles', () => setTitleSuggestions({ facts: titleFactsKey(d), titles: suggestOwnerTitles(d) })) }),
        titleSuggestions && h('section', { className: 'dh-owner-title-suggestions', 'aria-label': 'Title suggestions' },
          h('p', { role: 'status', className: 'dh-owner-hint' }, titleSuggestions.facts !== titleFactsKey(d) ? 'Your details changed. Press “Suggest titles” again for up-to-date suggestions.'
            : !titleSuggestions.titles.length ? 'We could not build a title from these details without showing something private. Please write your own title.'
            : 'Choose a title below, or write your own.'),
          titleSuggestions.titles.map((title, i) => h('div', { key: i, className: 'dh-owner-title-option' }, h('span', null, title),
            button('Use this title', () => { change('title', title); setTitleSuggestions(null); }, `${secondary} disabled:opacity-40`,
              { disabled: titleSuggestions.facts !== titleFactsKey(d), 'aria-label': `Use this title: ${title}` })))),
        h('section', { className: 'space-y-4', 'aria-labelledby': 'dh-owner-photos-label' },
          h('h3', { id: 'dh-owner-photos-label', className: 'block text-xs font-bold text-stone-700' }, 'Photos'),
          note('Take photos in daylight and show every main room. Please remove family photos and personal items before you shoot. Your photos are only uploaded when you send the listing.'),
          button('Add photos', () => photoPicker.current?.click(), primary),
          h('input', { ref: photoPicker, hidden: true, type: 'file', accept: 'image/jpeg,image/png,image/webp', multiple: true, onChange: pickFiles }),
          h('p', { className: 'dh-owner-hint' }, `${d.photos.length} of 8 photos · JPG, PNG or WebP up to 5 MB each`),
          fileError && h('p', { className: 'dh-owner-error', role: 'alert' }, fileError), errors.photos && h('p', { className: 'dh-owner-error' }, errors.photos),
          h('ol', { className: 'dh-owner-photos' }, d.photos.map(tile)),
          h('div', { className: 'flex flex-wrap items-center gap-3' }, button('Add a floor plan (optional)', () => floorPlanPicker.current?.click(), secondary, { disabled: !!d.floorPlan }),
            h('input', { ref: floorPlanPicker, hidden: true, type: 'file', accept: 'image/jpeg,image/png,image/webp', onChange: e => pickFiles(e, 'floorPlan') })),
          d.floorPlan && h('ul', { className: 'dh-owner-photos' }, tile(d.floorPlan, 0)),
          h('div', { className: 'flex flex-wrap items-center gap-3' }, button(videoState.checking ? 'Checking the video…' : 'Add a home tour video (optional)', () => videoPicker.current?.click(), secondary, { disabled: !!d.tourVideo || videoState.checking }),
            h('input', { ref: videoPicker, hidden: true, type: 'file', accept: VIDEO_ACCEPT, onChange: pickVideo })),
          h('p', { className: 'dh-owner-hint' }, `${VIDEO_HINT} ${VIDEO_PRIVACY}`),
          videoState.error && h('p', { className: 'dh-owner-error', role: 'alert' }, videoState.error),
          d.tourVideo && h('ul', { className: 'dh-owner-photos' }, tile(d.tourVideo, 0))),
        h('section', { className: 'dh-desc is-open', 'aria-labelledby': 'dh-owner-description-title' },
          h('h3', { id: 'dh-owner-description-title', className: 'block text-xs font-bold text-stone-700' }, 'Description'),
          h(DescriptionWriter, { listing: draftListing(preview), text: d.description, onText: value => change('description', value), id: 'dh-owner-description', error: errors.description }),
          h('p', { className: 'dh-desc-hint' }, 'Avoid personal details. We remove them from the public listing.')),
        h('section', { className: 'dh-desc is-open', 'aria-labelledby': 'dh-owner-nearby-title' },
          h('h3', { id: 'dh-owner-nearby-title', className: 'block text-xs font-bold text-stone-700' }, 'What is nearby (optional)'),
          h(NearbyPicker, { area: publicArea(draftListing(preview)), places: d.nearby, onPlaces: value => change('nearby', value), home: rules.landOnly ? 'land' : 'home' }))),
      () => h(React.Fragment, null,
        !agent && note(directRental(d) ? 'Renters see your phone number and contact you directly. Your name, email and unit number are never shown.' : 'Enquiries and viewing requests come to DwellHunt first. We check them, then pass genuine ones to you. Your phone number and email are never shown.'),
        locationChoice(),
        rules.building && check('publicBuildingName', `Show the apartment project name “${d.building || 'project'}” on the listing`, 'Your unit number is never shown.'),
        // Every private owner's listing is viewed by video first; there is no choice to make here.
        agent && h('div', { className: 'dh-owner-field' }, h('strong', null, 'How buyers view this property'),
          note('Buyers send an enquiry from the listing. It comes straight to you by email, on Telegram if connected, and in “Your leads” on your dashboard. You arrange the viewing.'
            + (agentVideo === true ? ' Your profile says you offer video viewings, so buyers may ask for a video call.'
              : agentVideo === false ? ' To offer video calls, turn on “Offer video viewings” in your profile.' : ''))),
        !agent && d.selection.listingRole !== 'agent' && h('div', { className: 'dh-owner-field' }, h('strong', null, (directRental(d) ? 'How renters view your home' : 'How buyers view your home')),
          note(directRental(d) ? 'Renters call or WhatsApp you, and you agree the time with them. You can show them the home on a video call first. DwellHunt does not take part in the dates, the rent or the payments.' : 'Every viewing starts with a 30-minute video call at times you choose each week on Telegram. DwellHunt checks each request and sends it to you to accept or decline. If you accept, DwellHunt sends you both the call link, so your phone number stays private, and you walk them through the home on your phone. After the call, buyers who want to see more can ask for a 1-hour in-person visit at your times, and you approve each one.')),
        d.title && titleProblem(d) && h('div', { role: 'alert', className: 'dh-owner-error-summary' }, h('p', null, titleProblem(d)), button('Choose a new title', () => go(4))),
        h('h3', { className: 'font-bold text-stone-900' }, 'How your listing will look'), publicCard()),
      () => send.phase === 'done' ? null : h(React.Fragment, null,
        validateOwnerDraft(d).map(section => h('div', { className: 'dh-owner-error-summary', key: section.step }, h('strong', null, `${OWNER_STEPS[section.step]} needs attention`),
          h('ul', null, Object.values(section.errors).map(error => h('li', { key: error }, error))), button('Fix this', () => go(section.step)))),
        publicCard(),
        agent ? h('fieldset', { className: 'dh-listing-group dh-publish-choice' }, h('legend', { className: 'font-bold text-stone-900 mb-2' }, 'How do you want to publish it?'),
          [[true, 'Publish now', 'It goes live straight away for 1 month with your DwellHunt Verified badge. You can ask DwellHunt to verify it later.'],
           [false, 'Send to DwellHunt to verify first', 'Our team reviews it, usually within 1 working day. It then goes live as a “Verified property”.']]
            .map(([value, title, text]) => h('label', { key: title, className: 'dh-publish-option', 'data-selected': publishNow === value },
              h('input', { type: 'radio', name: 'dh-publish', checked: publishNow === value, onChange: () => setPublishNow(value), disabled: busy }),
              h('span', null, h('strong', null, title), h('small', null, text)))))
        : h('div', { className: 'dh-owner-note space-y-1' }, h('strong', null, 'What happens next'),
          h('ol', { className: 'list-decimal pl-5 space-y-1' }, h('li', null, 'You get an email with your reference number.'),
            h('li', null, 'Within 1 working day DwellHunt calls or WhatsApps you to verify the listing. We’ll ask you to share one proof of ownership, such as a utility bill or a deed page, by WhatsApp.'),
            h('li', null, 'Once verified, your listing goes live for 1 month. We’ll remind you before it ends so you can renew it.'))),
        h('fieldset', { className: 'dh-listing-group space-y-4' }, h('legend', { className: 'font-bold text-stone-900 mb-2' }, 'Please confirm'),
          check('authorized', 'I own this property, or I have the owner’s permission to list it.'), check('accurate', 'The details are accurate to the best of my knowledge.'),
          check('photoPermission', 'The photos and any video are of this property and I have the right to use them.'),
          check('consent', 'DwellHunt may use my details to verify this listing and contact me about enquiries, as described in the privacy policy.'),
          !agent && directRental(d) && check('showNumber', 'Show my phone number on this listing, so renters can call or WhatsApp me directly.')),
        h('div', { ref: captcha, className: 'dh-captcha', 'aria-label': 'Security check' }),
        send.message && h('p', { role: send.phase === 'error' ? 'alert' : 'status', className: send.phase === 'error' ? 'dh-owner-error-summary dh-confirm is-error' : send.phase === 'cancelled' ? 'dh-owner-note' : 'dh-owner-note dh-confirm is-busy' }, send.message),
        send.phase === 'uploading' && send.cancel && button('Cancel video upload', () => stopVideo.current?.abort()),
        send.phase === 'cancelled' && button('Choose another video', () => { setSend({ phase: 'idle', message: '', reference: '' }); go(4); })),
    ];
    const sendForReview = async () => {
      const problems = validateOwnerDraft({ ...latest.current }, true);
      if (problems.length) { setErrors(Object.assign({}, ...problems.filter(s => s.step === 6).map(s => s.errors))); setSend({ phase: 'error', message: 'Please complete the items marked above.', reference: '' }); return; }
      const config = window.DWELLHUNT_VIEWING || {};
      const sendUrl = agent ? config.agentListingUrl : config.ownerListingUrl;
      if (!sendUrl) { setSend({ phase: 'error', message: 'Listing submission is being set up. Please try again later or message us on WhatsApp.', reference: '' }); return; }
      if (!token) { setSend({ phase: 'error', message: 'Please complete the security check above.', reference: '' }); return; }
      try {
        setSend({ phase: 'uploading', message: 'Uploading your photos…', reference: '' });
        let current = latest.current;
        for (const item of [...current.photos, current.floorPlan].filter(Boolean)) {
          if (item.status === 'ready' && safeUploadUrl(item.url)) continue;
          const file = files.current.get(item.id);
          if (!file) throw Object.assign(new Error(`Please remove “${item.name}” and add it again.`), { code: 'PHOTO' });
          onDraftChange(old => ({ ...old, photos: old.photos.map(p => p.id === item.id ? { ...p, status: 'uploading' } : p), floorPlan: old.floorPlan?.id === item.id ? { ...old.floorPlan, status: 'uploading' } : old.floorPlan }));
          let url;
          try { url = (await uploadPropertyFile(file)).url; }
          catch (error) {
            onDraftChange(old => ({ ...old, photos: old.photos.map(p => p.id === item.id ? { ...p, status: 'failed', error: error.message } : p) }));
            throw Object.assign(new Error(`“${item.name}” could not be uploaded. Check your connection and press Send again.`), { code: 'PHOTO' });
          }
          const done = p => p.id === item.id ? { ...p, status: 'ready', url, error: '' } : p;
          current = { ...current, photos: current.photos.map(done), floorPlan: current.floorPlan && done(current.floorPlan) };
          onDraftChange(old => ({ ...old, photos: old.photos.map(done), floorPlan: old.floorPlan && done(old.floorPlan) }));
        }
        const tour = current.tourVideo;
        if (tour && !(tour.status === 'ready' && safeVideoUrl(tour.url))) {
          const file = files.current.get(tour.id), mark = changes => onDraftChange(old => ({ ...old, tourVideo: old.tourVideo?.id === tour.id ? { ...old.tourVideo, ...changes } : old.tourVideo }));
          if (!file) throw Object.assign(new Error('Please remove the home tour video and add it again.'), { code: 'PHOTO' });
          mark({ status: 'uploading', error: '' });
          const cancel = stopVideo.current = new AbortController();
          const uploading = percent => !cancel.signal.aborted && setSend({ phase: 'uploading', message: videoProgress(percent), reference: '', cancel: true });
          uploading(0);
          let url;
          try { url = (await uploadVideoFile(file, { onProgress: uploading, signal: cancel.signal })).url; }
          catch (error) {
            if (error.cancelled) { removeFile(tour); throw Object.assign(new Error('Video upload cancelled. Your listing has not been sent. Choose another video, or send the listing without one.'), { cancelled: true }); }
            mark({ status: 'failed', error: error.message }); throw Object.assign(new Error(`${error.message} You can also remove the video and send the listing without it.`), { code: 'PHOTO' }); }
          mark({ status: 'ready', url });
          current = { ...current, tourVideo: { ...tour, status: 'ready', url, error: '' } };
        }
        setSend({ phase: 'sending', message: 'Sending your listing to DwellHunt…', reference: '' });
        const result = await sendOwnerListing(sendUrl, agent ? { ...ownerSubmission(current), session: agent.session, publishNow } : ownerSubmission(current), token);
        try { localStorage.removeItem(OWNER_DRAFT_KEY); } catch { /* nothing saved */ }
        setSaveEnabled(false); patch({ status: 'sent', deviceSavingEnabled: false });
        setSend({ phase: 'done', message: '', reference: result.reference, live: result.status === 'published', timesUrl: agent ? '' : result.timesUrl });
      } catch (error) {
        setToken(''); try { if (widget.current !== null) window.turnstile?.reset(widget.current); } catch { /* ignore */ }
        setSend({ phase: error.cancelled ? 'cancelled' : 'error', message: error.message, reference: '' });
      }
    };
    const continueStep = event => {
      event.preventDefault();
      if (d.step === 6) { sendForReview(); return; }
      const found = validateOwnerStep(d, d.step); setErrors(found);
      if (Object.keys(found).length) { requestAnimationFrame(() => document.querySelector('.dh-owner [aria-invalid="true"], .dh-owner-error-summary')?.focus()); return; }
      go(Math.min(6, d.step + 1));
    };
    const restore = () => { files.current.clear(); onDraftChange({ ...resume.draft, deviceSavingEnabled: true }); setSaveEnabled(true); setResume(null); setNotice('Your saved listing is back. Please add any photos that weren’t uploaded yet.'); };
    const busy = ['uploading', 'sending'].includes(send.phase);

    const offerTimes = !!send.timesUrl || askTimes;
    if (send.phase === 'done') return h('div', { className: 'dh-owner py-12 bg-stone-50 min-h-screen' }, h('div', { className: 'max-w-2xl mx-auto px-4 sm:px-6 lg:px-8' },
      h('section', { className: 'bg-white rounded-3xl p-6 sm:p-10 border border-stone-200/90 shadow-sm space-y-5 text-center' },
        h('div', { className: 'dh-agent-icon is-ok', 'aria-hidden': true }, '✓'),
        h('h1', { ref: heading, tabIndex: -1, className: 'text-2xl sm:text-3xl font-black text-stone-900' }, send.live ? 'Your listing is live' : 'Your listing has been sent'),
        h('p', null, 'Your reference number is'), h('p', { className: 'text-2xl font-black text-emerald-900 tracking-wider' }, send.reference),
        h('div', { className: 'dh-owner-note text-left space-y-1' }, h('strong', null, 'What happens next'),
          send.live ? h('ol', { className: 'list-decimal pl-5 space-y-1' }, h('li', null, `It’s live on DwellHunt for 1 month. We’ve emailed the details to ${d.email}.`),
            h('li', null, 'It shows your DwellHunt Verified badge.'),
            d.tourVideo && h('li', null, 'Your home tour video shows after DwellHunt checks it.'),
            h('li', null, 'To make it a “Verified property”, press “Request verification” next to it on your dashboard.'))
          : h('ol', { className: 'list-decimal pl-5 space-y-1' }, h('li', null, `We’ve emailed the details to ${d.email}.`),
            agent ? h('li', null, 'DwellHunt will review it, usually within 1 working day, and may contact you to confirm you are authorised to advertise it.')
              : h('li', null, 'Within 1 working day DwellHunt will call or WhatsApp you to verify the listing and ask for one proof of ownership.'),
            h('li', null, agent ? 'Once approved, it goes live for 1 month, and buyer enquiries are emailed to you.' : 'Once verified, your listing goes live for 1 month, and we pass genuine enquiries to you.'))),
        offerTimes && h('div', { className: 'dh-owner-note dh-sent-times' }, h('strong', null, 'Choose your viewing times'),
          h('p', null, agent ? 'When can you show your homes? You do this once, and buyers see your free times on all your live listings.'
            : 'When can you show your home on a video call? It takes about a minute. Buyers can ask for these times once your listing is live.'),
          !agent && h('p', null, 'Viewing requests come to you on Telegram. When your listing goes live, we email you a link to join. Buyers see your times after you join.'),
          agent ? button('Choose my times', onTimes, primary)
            : h('a', { className: primary + ' inline-block', href: send.timesUrl, target: '_blank', rel: 'noopener' }, 'Choose my times'),
          h('p', { className: 'dh-owner-hint' }, agent ? 'You can also do this later, in “Times” on your dashboard.' : 'No time now? You can choose later on Telegram.')),
        send.live && h('a', { className: secondary, href: '#owner-listing=' + send.reference, target: '_blank', rel: 'noopener' }, 'View your listing'),
        button(agent ? 'Back to your dashboard' : 'Back to DwellHunt', onStart, offerTimes ? secondary : primary))));

    return h('div', { className: 'dh-owner py-12 bg-stone-50 min-h-screen' }, h('div', { className: 'max-w-4xl mx-auto px-4 sm:px-6 lg:px-8' },
      h('div', { className: 'text-center max-w-xl mx-auto mb-8' },
        h('span', { className: 'inline-flex px-3 py-1 rounded-full bg-emerald-100 text-emerald-900 text-xs font-bold mb-2' }, agent ? 'AGENT LISTING · ' + String((agent.agent && agent.agent.agency) || '').toUpperCase() : 'OWNER LISTING'),
        h('h1', { className: 'text-3xl sm:text-4xl font-black text-stone-900 tracking-tight' }, agent ? 'New listing' : 'List your property'),
        h('p', { className: 'text-stone-500 text-xs sm:text-sm mt-1' }, `${sale ? 'For sale' : 'For rent'} · ${CATEGORY_LABELS[selection.propertyCategory]}`)),
      resume && h('div', { className: 'dh-owner-note mb-6' }, h('p', null, `You have a listing saved on this browser from ${new Date(resume.savedAt).toLocaleString()}.`), button('Continue that listing', restore)),
      notice && h('p', { role: 'status', className: 'dh-owner-note mb-6' }, notice),
      h('nav', { 'aria-label': 'Progress', className: 'dh-owner-progress bg-white rounded-2xl p-4 border border-stone-200/90 shadow-2xs mb-6' },
        h('p', { className: 'w-full text-xs font-bold text-emerald-900' }, `Step ${d.step + 1} of ${OWNER_STEPS.length}`),
        OWNER_STEPS.map((name, step) => button(`${step + 1}. ${name}`, () => go(step), step === d.step ? 'dh-owner-step dh-owner-step-active' : 'dh-owner-step', { key: name, 'aria-current': step === d.step ? 'step' : undefined, disabled: busy }))),
      h('section', { className: 'bg-white rounded-3xl p-6 sm:p-10 border border-stone-200/90 shadow-sm' },
        h('h2', { ref: heading, tabIndex: -1, className: 'text-xl font-bold text-stone-900 mb-4' }, OWNER_STEPS[d.step]),
        h('form', { noValidate: true, onSubmit: continueStep, className: 'space-y-6' },
          d.step < 6 && Object.keys(errors).length > 0 && h('div', { role: 'alert', className: 'dh-owner-error-summary', tabIndex: -1 }, 'Please check the highlighted fields.'),
          sections[d.step](),
          h('div', { className: 'dh-owner-navigation pt-4 flex justify-between' },
            button(d.step === 0 ? 'Back' : 'Previous step', () => d.step === 0 ? onStart() : go(d.step - 1), secondary, { disabled: busy }),
            h('button', { type: 'submit', className: primary, disabled: busy }, d.step === 6 ? (busy ? send.message : agent && publishNow ? 'Publish now' : 'Send for review') : d.step === 5 ? 'Review & send' : 'Continue')))),
      h('div', { className: 'mt-6 text-center' }, h('label', { className: 'dh-owner-checkbox inline-flex' },
        h('input', { type: 'checkbox', checked: saveEnabled, onChange: e => { setSaveEnabled(e.target.checked); patch({ deviceSavingEnabled: e.target.checked }); if (!e.target.checked) { try { localStorage.removeItem(OWNER_DRAFT_KEY); } catch { /* ignore */ } setSaveState(''); } } }),
        'Save my progress on this browser'),
        h('p', { className: 'dh-owner-hint', role: 'status' }, saveState.startsWith('Saved') ? h('span', { className: 'dh-confirm-inline' }, saveState) : saveState || 'Anyone using this browser could open it. Photos need to be added again if you come back later.'))));
  };
}

// Kept for callers that create drafts directly.
export { createOwnerDraft };
