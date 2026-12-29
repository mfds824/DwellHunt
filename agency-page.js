/* A registered agency's own page, opened at "#agency=AC-0001". Everything on it comes from the Worker's read-only agency route:
 * the agency's details (kept by DwellHunt) and its linked agents' live homes, posts and 24-hour stories.
 * A part with nothing to show is left out. No sample photos, names or numbers are ever used here.
 * The one exception is "#agency=sample" (agency-sample.js): made up from start to end, and it says so at the top all the time. */
import { isExample, isDemoAgency } from './demo-homes.js?v=20261229-sm1';
import { agencyFromHash, loadAgency, agencyOpenedFrom, leaveAgency, keepPlace, placeOn, isSamplePhoto } from './agency-link.js?v=20261228-bm1';
import { initials, timeAgo, listingPlace, price, languageLine, POST_TOPIC_LABELS } from './agent-profiles.js?v=20261229-sm1';
import { createAgencyJoin } from './agency-join.js?v=20261228-bm1';
import { createSocial } from './social-links.js?v=20261228-bm1';
import { sized as cloudSized } from './deed-art.js?v=20261223-nl1';

const ICONS = {
  home: 'M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM9 22V12h6v10', bed: 'M3 19V6M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6M7 12.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  bath: 'M3 12h18v2a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5zM6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2', size: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  left: 'M20 12H4M10 6l-6 6 6 6', right: 'M4 12h16M14 6l6 6-6 6', check: 'M5 13l4 4L19 7',
  pin: 'M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  call: 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z', chat: 'M4 20l1.3-4A8 8 0 1 1 8.5 19zM9 10h6M9 13h4',
  close: 'M6 6l12 12M18 6L6 18', pause: 'M9 6v12M15 6v12', play: 'M8 5l11 7-11 7z',
};
const safe = url => typeof url === 'string' && (/^https:\/\/res\.cloudinary\.com\//.test(url) || isSamplePhoto(url)) ? url : '';
const sized = (url, width) => isSamplePhoto(url) ? `${url}?auto=format&fit=crop&q=75&w=${width}` : cloudSized(url, width);
const askText = agency => `Hi ${agency.name}, I found you on DwellHunt. I have a question.`;
const digits = n => /^\d{9,15}$/.test(String(n || '')) ? String(n) : '';
export const whatsappLink = (number, text) => digits(number) ? `https://wa.me/${number}?text=${encodeURIComponent(text)}` : '';
/** Opens an office on the map. Uses the address DwellHunt keeps for the agency, nothing about the visitor. */
export const mapLink = address => String(address || '').trim() ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(String(address).trim()) : '';
/** The homes for one choice: 'buy', 'rent' or '' for all. */
export const homesFor = (listings, kind) => !kind ? listings : listings.filter(l => (l.purpose === 'buy') === (kind === 'buy'));
const many = (n, one, more) => n === 1 ? one : more;
const cx = (...names) => names.filter(Boolean).map(n => 'ag-' + n).join(' ');

/** "Homes for sale and rent in Colombo 07, Galle and more", from the live homes only. */
export function homesLine(listings) {
  if (!listings.length) return '';
  const places = [...new Set(listings.map(l => (l.location && (l.location.city || l.location.district)) || '').filter(Boolean))];
  const kinds = [listings.some(l => l.purpose === 'buy') && 'sale', listings.some(l => l.purpose !== 'buy') && 'rent'].filter(Boolean).join(' and ');
  return `${many(listings.length, 'A home', 'Homes')} for ${kinds}` + (places.length ? ' in ' + (places.length > 2 ? places.slice(0, 2).join(', ') + ' and more' : places.join(' and ')) : '');
}
/** Areas the agents chose for themselves, then the towns of their live homes. "Colombo 5" and "Colombo 05" are one place. */
export function agencyAreas(agency) {
  const all = [...(agency.agents || []).flatMap(a => a.areas || []), ...(agency.listings || []).map(l => (l.location && l.location.city) || '')], seen = new Set();
  return all.map(a => String(a).trim().replace(/^colombo[\s-]*0?(\d)$/i, 'Colombo 0$1')).filter(a => { const k = a.toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 8);
}
/** Agents with a story from the last 24 hours, oldest story first for each agent. Checked again here because a page can stay open. */
export function liveStories(agents, now = Date.now()) {
  return (agents || []).map(a => ({ agent: a, stories: (a.stories || []).filter(s => safe(s.photo) && Date.parse(s.expiresAt) > now).reverse() })).filter(x => x.stories.length);
}
/** Three steps for buyers. The video step is there only when an agent here shows homes by video call. */
export function agencySteps(agents) {
  return [['Choose a home you like', 'Look through the photos, the price and the details.'],
    (agents || []).some(a => a.videoViewings === true) && ['See it on a video call', 'Pick a time. The agent walks you through the home, live.'],
    ['Visit when it feels right', 'Meet the agent at the home and take a proper look around.']].filter(Boolean);
}

export function createAgencyPage(React) {
  const h = React.createElement, { SocialNames } = createSocial(React);
  const Icon = ({ n }) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d: ICONS[n] }));
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const Face = ({ agent, width }) => safe(agent.logo) ? h('img', { src: sized(agent.logo, width), alt: '', loading: 'lazy' }) : h('i', null, initials(agent.name || agent.agency));
  const Dots = ({ n, at, go, dark, label }) => n > 1 && h('div', { className: cx('dots', dark && 'dark'), role: 'group', 'aria-label': label },
    Array.from({ length: n }, (_, i) => h('button', { key: i, type: 'button', 'aria-label': `${label} ${i + 1}`, 'aria-current': i === at ? 'true' : 'false', onClick: () => go(i) })));

  function Hero({ agency, line, contact }) {
    const homePhoto = safe((((agency.listings[0] || {}).photos || [])[0] || {}).url);
    const shots = agency.covers.map(safe).filter(Boolean); if (!shots.length && homePhoto) shots.push(homePhoto);
    const [at, setAt] = React.useState(0);
    React.useEffect(() => {
      if (shots.length < 2 || still()) return undefined;
      const t = setTimeout(() => setAt((at + 1) % shots.length), 5200); return () => clearTimeout(t);
    }, [at, shots.length]);
    return h('section', { className: cx('hero') }, h('div', { className: cx('frame', !shots.length && 'plain') },
      shots.map((s, i) => h('div', { key: s, className: cx('shot', i === at && 'on') }, h('img', { src: sized(s, 1900), alt: '' }))),
      h('div', { className: cx('hero-text') },
        h('span', { className: cx('crest'), 'aria-hidden': 'true' }, safe(agency.logo) ? h('img', { src: sized(agency.logo, 300), alt: '' }) : initials(agency.name)),
        h('h1', { id: 'ag-name', tabIndex: -1, className: agency.name.length > 24 ? 'ag-long' : '' }, agency.name),
        line && h('p', null, line),
        h('ul', { className: cx('trust') }, h('li', null, h(Icon, { n: 'check' }), 'Registered with DwellHunt'),
          agency.agents.length > 0 && h('li', null, h(Icon, { n: 'check' }), many(agency.agents.length, 'Verified agent', 'Every agent verified'))),
        (agency.listings.length > 0 || contact) && h('div', { className: cx('hero-ways') }, agency.listings.length > 0 && h('a', { className: cx('btn', 'light'), href: '#ag-homes', onClick: jump('ag-homes') }, many(agency.listings.length, 'See our home', 'See our homes')),
          contact && h('a', { className: cx('btn', 'ghost'), href: '#ag-ask', onClick: jump('ag-ask') }, 'Contact us')),
        h(SocialNames, { links: agency.social })),
      h(Dots, { n: shots.length, at, go: setAt, label: 'Photo' })));
  }
  /** Moves down the page without changing the address, which would close it. */
  const jump = id => e => { e.preventDefault(); document.getElementById(id)?.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' }); };

  function Intro({ agency }) {
    const slides = [agency.about && { key: 'agency', words: agency.about, name: agency.name, note: 'About us', img: safe(agency.aboutPhoto) || safe(agency.logo) },
      ...agency.agents.filter(a => a.bio).map(a => ({ key: a.id, words: a.bio, name: a.name, note: languageLine(a.languages), img: safe(a.logo) }))].filter(Boolean);
    const [at, setAt] = React.useState(0);
    if (!slides.length) return null;
    const move = d => setAt((at + d + slides.length) % slides.length), pictures = slides.some(s => s.img);
    return h('section', { className: cx('in', 'intro', !pictures && 'words-only'), 'aria-label': 'Introductions' },
      h('div', { className: cx('say'), 'data-ag-rise': '' }, h(Dots, { n: slides.length, at, go: setAt, dark: true, label: 'Introduction' }),
        h('div', { className: cx('words') }, slides.map((s, i) => h('blockquote', { key: s.key, className: cx(i === at && 'on', s.words.length > 220 && 'small'), 'aria-hidden': i === at ? undefined : 'true' },
          h('p', null, s.words), h('footer', null, h('b', null, s.name), s.note && h('span', null, s.note))))),
        slides.length > 1 && h('div', { className: cx('arrows') }, h('button', { type: 'button', 'aria-label': 'Previous introduction', onClick: () => move(-1) }, h(Icon, { n: 'left' })),
          h('button', { type: 'button', 'aria-label': 'Next introduction', onClick: () => move(1) }, h(Icon, { n: 'right' })))),
      pictures && h('div', { className: cx('pic'), 'data-ag-rise': '' }, slides.map((s, i) => s.img ? h('img', { key: s.key, className: cx(i === at && 'on'), src: sized(s.img, 900), alt: '' })
        : h('i', { key: s.key, className: cx(i === at && 'on'), 'aria-hidden': 'true' }, initials(s.name)))));
  }

  function Home({ l, big, open, still }) {
    const photo = safe(((l.photos || [])[0] || {}).url), beds = Number(l.bedrooms), baths = Number(l.bathrooms), area = Number(l.floorArea);
    return h('a', { className: cx('home'), href: '#owner-listing=' + l.reference, onClick: e => { e.preventDefault(); open('owner-listing=' + l.reference); }, 'data-ag-rise': still ? undefined : '' },
      h('span', { className: cx('home-pic') }, photo && h('img', { src: sized(photo, big ? 1200 : 700), alt: '', loading: 'lazy' }), h('em', null, isExample(l) ? 'Sample' : l.purpose === 'buy' ? 'For sale' : 'For rent')),
      h('span', { className: cx('home-text') }, h('strong', null, l.title), h('span', null, listingPlace(l)), h('b', null, price(l)),
        h('span', { className: cx('facts') }, beds > 0 && h('span', null, h(Icon, { n: 'bed' }), `${beds} ${many(beds, 'bed', 'beds')}`), baths > 0 && h('span', null, h(Icon, { n: 'bath' }), `${baths} ${many(baths, 'bath', 'baths')}`),
          area > 0 && h('span', null, h(Icon, { n: 'size' }), `${area.toLocaleString('en-US')} ${l.floorUnit || 'sqft'}`))));
  }

  /** Full-screen stories: they move on by themselves; tap the sides to go back or on; hold to pause. */
  const HOLD = 6000;
  function Viewer({ groups, start, onClose, onSeen, open }) {
    const [spot, setSpot] = React.useState({ who: start, which: 0 }), [paused, setPaused] = React.useState(still);
    const shut = () => { box.current?.close(); onClose(); };
    const box = React.useRef(null), bar = React.useRef(null), photo = React.useRef(null), clock = React.useRef({}), next = React.useRef(null);
    const { agent, stories } = groups[spot.who], s = stories[spot.which], l = s.listing, live = !!(l && l.live);
    const turn = d => {
      const which = spot.which + d, who = spot.who + d;
      if (which >= 0 && which < stories.length) setSpot({ who: spot.who, which });
      else if (who >= 0 && who < groups.length) setSpot({ who, which: d > 0 ? 0 : groups[who].stories.length - 1 });
      else if (d > 0) shut(); else clock.current.spent = 0;
    };
    next.current = turn; clock.current.paused = paused;
    React.useEffect(() => { box.current.showModal(); }, []);
    React.useEffect(() => { onSeen(agent.id); }, [agent.id]);
    React.useEffect(() => {
      const c = clock.current; c.spent = 0; c.held = false; let last = 0, frame = requestAnimationFrame(function run(t) {
        if (!c.held && !c.paused && !document.hidden && photo.current && photo.current.complete) c.spent += last ? Math.min(t - last, 100) : 0;
        last = t; if (bar.current) bar.current.style.transform = `scaleX(${Math.min(1, c.spent / HOLD)})`;
        if (c.spent >= HOLD) { next.current(1); return; }
        frame = requestAnimationFrame(run);
      });
      return () => cancelAnimationFrame(frame);
    }, [spot]);
    const press = d => ({ type: 'button', onContextMenu: e => e.preventDefault(),
      onPointerDown: () => { clock.current.held = true; clock.current.at = performance.now(); },
      onPointerUp: () => { clock.current.held = false; }, onPointerLeave: () => { clock.current.held = false; }, onPointerCancel: () => { clock.current.held = false; },
      onClick: e => { if (e.detail && performance.now() - clock.current.at > 350) return; turn(d); } });
    const chat = whatsappLink(agent.whatsapp, `Hi ${agent.name}, I saw your story on DwellHunt` + (l ? ` about ${l.title} (${l.reference}).` : '.') + ' Can you tell me more?');
    return h('dialog', { ref: box, className: cx('viewer'), 'aria-label': 'Agent stories', onClose, onClick: e => { if (e.target === box.current) shut(); },
      onKeyDown: e => { if (e.key === 'ArrowRight') turn(1); if (e.key === 'ArrowLeft') turn(-1); if (e.key === 'Escape') e.stopPropagation(); } },
    h('div', { className: cx('v-card') },
      h('img', { key: s.id, ref: photo, className: cx('v-photo'), src: sized(s.photo, 1100), alt: l ? l.title : '' }), h('div', { className: cx('v-shade'), 'aria-hidden': 'true' }),
      h('button', { ...press(-1), className: cx('v-tap', 'back'), 'aria-label': 'Previous story' }), h('button', { ...press(1), className: cx('v-tap', 'on'), 'aria-label': 'Next story' }),
      h('div', { className: cx('v-top') },
        h('div', { className: cx('v-bars'), 'aria-hidden': 'true' }, stories.map((x, i) => h('i', { key: x.id }, h('b', { key: i === spot.which ? 'now' : i < spot.which ? 'done' : 'wait', ref: i === spot.which ? bar : null, style: { transform: `scaleX(${i < spot.which ? 1 : 0})` } })))),
        h('div', { className: cx('v-line') }, h('div', { className: cx('v-who') }, h('span', { className: cx('v-face') }, h(Face, { agent, width: 140 })), h('span', null, h('b', null, agent.name), timeAgo(s.at))),
          h('button', { type: 'button', 'aria-label': paused ? 'Play' : 'Pause', onClick: () => setPaused(!paused) }, h(Icon, { n: paused ? 'play' : 'pause' })),
          h('button', { type: 'button', 'aria-label': 'Close stories', onClick: shut }, h(Icon, { n: 'close' })))),
      h('div', { className: cx('v-low') }, h('div', { className: cx('v-text'), 'aria-live': 'polite' }, POST_TOPIC_LABELS[s.topic] && h('em', null, POST_TOPIC_LABELS[s.topic]), s.caption && h('p', { className: s.caption.length > 110 ? 'ag-long' : '' }, s.caption)),
        l && h('div', { className: cx('v-home') }, h('b', null, l.title), h('span', null, [l.place, price({ ...l, billingPeriod: l.pricePeriod })].filter(Boolean).join(' · '))),
        (live || chat) && h('div', { className: cx('v-ways', !(live && chat) && !live && 'solo') },
          live && h('button', { type: 'button', className: cx('btn', 'light'), onClick: () => open('owner-listing=' + l.reference) }, 'See the home'),
          chat ? h('a', { className: cx('btn', 'wa'), href: chat, target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { n: 'chat' }), 'WhatsApp')
            : live && h('button', { type: 'button', className: cx('btn', 'call'), onClick: () => open('owner-listing=' + l.reference, true) }, 'Send enquiry')))),
    h('button', { type: 'button', className: cx('v-side', 'back'), 'aria-label': 'Previous story', onClick: () => turn(-1) }, h(Icon, { n: 'left' })),
    h('button', { type: 'button', className: cx('v-side', 'on'), 'aria-label': 'Next story', onClick: () => turn(1) }, h(Icon, { n: 'right' })));
  }

  function Stories({ agents, open }) {
    const [now, setNow] = React.useState(() => Date.now()), [start, setStart] = React.useState(-1), [seen, setSeen] = React.useState([]), row = React.useRef(null);
    React.useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);
    // While a story is on screen the list stays as it was, so nothing jumps.
    const kept = React.useRef([]); if (start < 0) kept.current = liveStories(agents, now);
    const groups = kept.current;
    if (!groups.length) return null;
    return h(React.Fragment, null, h('section', { className: cx('in', 'stories'), 'aria-labelledby': 'ag-stories' },
      h('div', { 'data-ag-rise': '' }, h('h2', { id: 'ag-stories' }, 'Today’s stories'), h('p', null, 'New from our agents. Each story stays for 24 hours.')),
      h('ul', { ref: row }, groups.map(({ agent: a, stories }, i) => h('li', { key: a.id, 'data-ag-rise': '' }, h('button', { type: 'button', className: cx('story', seen.includes(a.id) && 'seen'), 'aria-label': `Open ${a.name}’s ${many(stories.length, 'story', 'stories')}`, onClick: () => setStart(i) },
        h('span', { className: cx('ring') }, h('span', null, h(Face, { agent: a, width: 260 }))), h('b', null, a.name), h('span', null, timeAgo(stories[stories.length - 1].at, now))))))),
    start >= 0 && h(Viewer, { groups, start, open, onSeen: id => setSeen(list => list.includes(id) ? list : [...list, id]), onClose: () => { const at = start; setStart(-1); row.current?.querySelectorAll('button')[at]?.focus({ preventScroll: true }); } }));
  }

  function Page({ agency, open: leave }) {
    const { agents, listings, offices } = agency, [was] = React.useState(() => placeOn(agency.id)), [all, setAll] = React.useState(!!(was && was.all)), [kind, setKind] = React.useState(was ? was.kind : null), page = React.useRef(null);
    const newest = [...listings].sort((a, b) => String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    const chosen = homesFor(newest, kind), homes = all ? chosen : chosen.slice(0, 4), both = listings.length > 2 && ['buy', 'rent'].every(k => homesFor(listings, k).length), areas = agencyAreas(agency), video = agents.filter(a => a.videoViewings === true).length;
    const call = digits(agency.phone), chat = whatsappLink(agency.whatsapp, askText(agency));
    const open = (hash, question) => { keepPlace(agency.id, { top: page.current.parentElement.scrollTop, all, kind }); leave(hash, question); };
    React.useLayoutEffect(() => { if (was) page.current.parentElement.scrollTo({ top: was.top, behavior: 'instant' }); }, []);
    React.useEffect(() => {
      const parts = [...page.current.querySelectorAll('[data-ag-rise]:not(.ag-in-view)')];
      if (still() || !('IntersectionObserver' in window)) { parts.forEach(el => el.classList.add('ag-in-view')); return undefined; }
      const watch = new IntersectionObserver(list => list.forEach(e => { if (e.isIntersecting) { watch.unobserve(e.target); e.target.classList.add('ag-in-view'); } }), { threshold: .1 });
      parts.forEach(el => watch.observe(el)); return () => watch.disconnect();
    }, [all, kind]);
    const numbers = [[listings.length, many(listings.length, 'home live now', 'homes live now')], [agents.length, many(agents.length, 'verified agent', 'verified agents')],
      video > 0 && [video, many(video, 'agent shows homes by video call', 'agents show homes by video call')]].filter(Boolean);
    return h('main', { ref: page },
      h(Hero, { agency: { ...agency, listings: newest }, line: homesLine(listings), contact: !!(call || chat) }),
      h(Stories, { agents, open }),
      listings.length > 0 && h('section', { className: cx('band', 'deep'), id: 'ag-homes' }, h('div', { className: cx('in') },
        h('div', { className: cx('head'), 'data-ag-rise': '' }, h('h2', null, many(listings.length, 'Our home', 'Our homes')), h('p', null, many(listings.length, 'Live on DwellHunt today.', 'All live on DwellHunt today.'))),
        both && h('div', { className: cx('kinds'), role: 'group', 'aria-label': 'Show homes' }, [['', 'All'], ['buy', 'For sale'], ['rent', 'For rent']].map(([k, t]) =>
          h('button', { key: t, type: 'button', 'aria-pressed': (kind || '') === k ? 'true' : 'false', onClick: () => { setKind(k); setAll(false); } }, `${t} (${homesFor(listings, k).length})`))),
        h('div', { className: cx('homes', listings.length === 1 && 'one') }, homes.map(l => h(Home, { key: l.reference, l, open, big: listings.length === 1, still: all || kind !== null }))),
        chosen.length > homes.length && h('p', { className: cx('mid') }, h('button', { type: 'button', className: cx('btn', 'light'), onClick: () => setAll(true) }, `View all ${chosen.length} homes`)))),
      agents.length > 0 && h('section', { className: cx('in', 'team') }, h('div', { className: cx('head'), 'data-ag-rise': '' }, h('h2', null, many(agents.length, 'Your agent', 'Our agents')), h('p', null, 'Verified by DwellHunt.' + (listings.length ? ' Tap to see their homes.' : ''))),
        h('div', { className: cx('three', agents.length === 1 && 'solo', agents.length === 2 && 'two') }, agents.map(a => h('a', { key: a.id, className: cx('agent'), href: '#agent=' + a.id, onClick: e => { e.preventDefault(); open('agent=' + a.id); }, 'data-ag-rise': '' },
          h('span', { className: cx('face') }, h(Face, { agent: a, width: 700 })), h('span', { className: cx('who') }, h('strong', null, a.name), h('span', null, (a.areas || []).slice(0, 2).join(', ') || 'Property agent')), h('span', { className: cx('ok'), title: 'DwellHunt Verified agent' }, h(Icon, { n: 'check' })))))),
      listings.length >= 3 && h('section', { className: cx('band', 'numbers') }, h('div', { className: cx('in') }, h('div', { className: cx('head'), 'data-ag-rise': '' }, h('h2', null, 'At a glance'), h('p', null, 'Counted live from DwellHunt.')),
        h('div', { className: cx('three', numbers.length < 3 && 'two') }, numbers.map(([n, t]) => h('div', { key: t, className: cx('num'), 'data-ag-rise': '' }, h('b', null, n), h('span', null, t)))))),
      areas.length > 0 && h('section', { className: cx('in', 'areas'), 'data-ag-rise': '' }, h('h2', null, 'Where we work'), h('ul', null, areas.map(a => h('li', { key: a }, h(Icon, { n: 'pin' }), a)))),
      h(Intro, { agency }),
      listings.length > 0 && h('section', { className: cx('in', 'steps') }, h('div', { className: cx('steps-head'), 'data-ag-rise': '' }, h('h2', null, 'From first look', h('br'), 'to front door'),
        (call || chat) && h('a', { className: cx('btn'), href: '#ag-ask', onClick: jump('ag-ask') }, 'Ask us a question')),
      h('ol', null, agencySteps(agents).map(([a, b], i) => h('li', { key: a, 'data-ag-rise': '' }, h('i', null, i + 1), h('h3', null, a), h('p', null, b))))),
      (call || chat) && h('section', { className: cx('in', 'question'), id: 'ag-ask' }, h('div', { className: cx('ask'), 'data-ag-rise': '' }, h('h2', null, 'Do you have a question?'), h('p', null, `${call && chat ? 'Call or send a message' : call ? 'Give us a call' : 'Send us a message'}. You talk straight to the agency.`),
        h('div', { className: cx('ways') }, call && h('a', { className: cx('btn', 'call'), href: 'tel:+' + call }, h(Icon, { n: 'call' }), 'Call us'), chat && h('a', { className: cx('btn', 'wa'), href: chat, target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { n: 'chat' }), 'WhatsApp us')))),
      h(News, { agency, open }),
      offices.length > 0 && h('section', { className: cx('band', 'office') }, h('div', { className: cx('in') }, h('h2', null, many(offices.length, 'Our office', 'Our offices')),
        h('div', { className: cx('places') }, offices.map((o, i) => { const map = mapLink(o.address), body = [h(Icon, { key: 'i', n: 'pin' }), h('span', { key: 't' }, o.name && h('b', null, o.name), o.address, map && h('u', null, 'Open the map'))];
          return map ? h('a', { key: i, className: cx('place'), href: map, target: '_blank', rel: 'noopener noreferrer', 'data-ag-rise': '' }, body) : h('div', { key: i, className: cx('place'), 'data-ag-rise': '' }, body); })))));
  }

  /** Phones only: the agency's own numbers stay within reach of the thumb. */
  function PhoneBar({ agency }) {
    const call = digits(agency.phone), chat = whatsappLink(agency.whatsapp, askText(agency));
    return (call || chat) ? h('nav', { className: cx('phone-bar'), 'aria-label': 'Contact the agency' }, call && h('a', { className: cx('btn', 'call'), href: 'tel:+' + call }, h(Icon, { n: 'call' }), 'Call'),
      chat && h('a', { className: cx('btn', 'wa'), href: chat, target: '_blank', rel: 'noopener noreferrer' }, h(Icon, { n: 'chat' }), 'WhatsApp')) : null;
  }

  function News({ agency, open }) {
    const posts = agency.posts.filter(p => safe(p.photo) || safe(p.listing && p.listing.photo)).slice(0, 3);
    if (!posts.length) return null;
    return h('section', { className: cx('in', 'news') }, h('div', { className: cx('head'), 'data-ag-rise': '' }, h('h2', null, 'Latest from our agents')),
      h('div', { className: cx('three', posts.length === 1 && 'solo', posts.length === 2 && 'two') }, posts.map(p => {
        const l = p.listing, live = !!(l && l.live), body = [h('img', { key: 'i', src: sized(safe(p.photo) || l.photo, 700), alt: '', loading: 'lazy' }),
          h('span', { key: 'n', className: cx('note') }, POST_TOPIC_LABELS[p.topic] && h('em', null, POST_TOPIC_LABELS[p.topic]), l && h('strong', null, l.title), p.caption && h('span', null, p.caption.length > 140 ? p.caption.slice(0, 130).replace(/\s+\S*$/, '') + '…' : p.caption), live && h('u', null, 'See the home'))];
        return live ? h('a', { key: p.id, className: cx('post'), href: '#owner-listing=' + l.reference, onClick: e => { e.preventDefault(); open('owner-listing=' + l.reference); }, 'data-ag-rise': '' }, body) : h('article', { key: p.id, className: cx('post'), 'data-ag-rise': '' }, body);
      })));
  }

  const AgencyJoin = createAgencyJoin(React);
  return function AgencyPage() {
    const [id, setId] = React.useState(() => agencyFromHash(location.hash)), [agency, setAgency] = React.useState(undefined), [state, setState] = React.useState('loading'), [shared, setShared] = React.useState(''), [tries, setTries] = React.useState(0);
    const shell = React.useRef(null), [note, setNote] = React.useState(null), noteBox = React.useRef(null), sample = !!(agency && agency.sample);
    // A popover, so the note also shows above an open story.
    React.useEffect(() => { const box = noteBox.current; if (!note || !box) return undefined; try { box.showPopover(); } catch { /* older phones show it on the page */ } const t = setTimeout(() => setNote(null), 3600); return () => clearTimeout(t); }, [note]);
    /** On the sample page nothing leads away: a tap says what it would do on the agency's real page. */
    const stay = e => { const a = e.target.closest('a[href]'), to = a ? a.getAttribute('href') : ''; if (!a || /^#ag-/.test(to)) return; e.preventDefault(); e.stopPropagation(); setNote({ text: agency.note(to), at: Date.now() }); };
    React.useEffect(() => { const sync = () => setId(agencyFromHash(location.hash)); window.addEventListener('hashchange', sync); return () => window.removeEventListener('hashchange', sync); }, []);
    React.useEffect(() => {
      if (!id) { setAgency(undefined); return undefined; }
      let live = true; const title = document.title; shell.current?.scrollTo(0, 0); setState(id === 'join' ? 'join' : 'loading'); setAgency(undefined);
      if (id === 'join') document.title = 'Register your agency | DwellHunt'; else loadAgency(id).then(a => { if (!live) return; setState(a ? 'ready' : a === null ? 'missing' : 'offline'); if (a) { setAgency({ covers: [], offices: [], agents: [], listings: [], posts: [], ...a }); document.title = `${a.sample ? 'Sample agency page' : a.name} | DwellHunt`; } });
      document.body.style.overflow = 'hidden'; document.body.classList.add('ag-open');
      return () => { live = false; document.title = title; document.body.style.overflow = ''; document.body.classList.remove('ag-open'); };
    }, [id, tries]);
    React.useEffect(() => { if (id) (document.getElementById('ag-name') || shell.current)?.focus({ preventScroll: true }); }, [id, state]);
    if (!id) return null;
    const from = agencyOpenedFrom(id);
    const close = () => { keepPlace(id, null); if (from) { location.hash = from; return; } history.replaceState(null, '', location.pathname + location.search); setId(''); };
    const share = async () => {
      const link = location.origin + location.pathname + '#agency=' + id;
      try { if (navigator.share) { await navigator.share({ title: sample ? 'DwellHunt sample agency page' : agency ? agency.name : 'DwellHunt', url: link }); return; } await navigator.clipboard.writeText(link); setShared('Link copied'); }
      catch (e) { if (e && e.name === 'AbortError') return; setShared('Copy failed'); }
      setTimeout(() => setShared(''), 1800);
    };
    const back = /^#owner-listing=/.test(from) ? 'Back to the home' : /^#agent=/.test(from) ? 'Back to the agent' : 'Back to DwellHunt';
    return h('div', { ref: shell, className: 'ag-page', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': agency ? 'ag-name' : undefined, 'aria-label': agency ? undefined : 'Agency', tabIndex: -1, onClickCapture: sample ? stay : undefined,
      onKeyDown: e => { if (e.key === 'Escape' && !e.defaultPrevented && !shell.current.querySelector('dialog[open]')) close(); } },
    h('header', { className: cx('bar') }, h('button', { type: 'button', className: cx('back'), onClick: close, 'aria-label': back }, h(Icon, { n: 'left' }), h('span', null, back)),
      h('span', { className: cx('logo') }, h(Icon, { n: 'home' }), 'DwellHunt'), state === 'join' ? h('span') : h('button', { type: 'button', className: cx('share'), onClick: share, 'aria-live': 'polite' }, shared || 'Share')),
    (sample || isDemoAgency(id)) && h('p', { className: cx('sample') }, h('b', null, 'Sample page'), h('span', null, 'The homes and agents are made up.'), h('span', { className: cx('sample-more') }, 'Yours could look like this.')),
    note && h('p', { ref: noteBox, key: note.at, className: cx('sample-note'), role: 'status', popover: 'manual' }, note.text),
    id === 'join' && h(AgencyJoin, { onClose: close }),
    state === 'loading' && h('p', { role: 'status', className: cx('status') }, 'Opening the agency’s page…'),
    state === 'missing' && h('div', { role: 'status', className: cx('status') }, h('h2', null, 'This agency page is not available'), h('p', null, 'The link may be old. You can still find homes on DwellHunt.'), h('button', { type: 'button', className: cx('btn'), onClick: close }, 'Find a home')),
    state === 'offline' && h('div', { role: 'status', className: cx('status') }, h('h2', null, 'We could not open this page'), h('p', null, 'Please check your internet and try again.'), h('button', { type: 'button', className: cx('btn'), onClick: () => setTries(tries + 1) }, 'Try again')),
    agency && h(Page, { key: agency.id, agency, open: (hash, question) => sample ? setNote({ text: agency.note(hash), at: Date.now() }) : leaveAgency(id, hash, question) }),
    sample && h('section', { className: cx('in', 'join-ask') }, h('h2', null, 'Want a page like this?'), h('p', null, 'Free for now, with no commission on your deals.'), h('button', { type: 'button', className: cx('btn'), onClick: () => { location.hash = 'agency=join'; } }, 'Register your agency')),
    agency && h('footer', { className: cx('foot') }, h('div', { className: cx('foot-in') }, h('span', { className: cx('logo') }, h(Icon, { n: 'home' }), 'DwellHunt'), h('p', null, 'DwellHunt never collects deposits or payments. Visit the home and check the papers before you pay anyone.'), h('p', null, '© 2026 DwellHunt. All rights reserved. ', h('a', { href: './about.html#copyright', style: { textDecoration: 'underline' } }, 'Copyright and photos')), sample && h('p', null, agency.credit))),
    agency && h(PhoneBar, { agency }));
  };
}
