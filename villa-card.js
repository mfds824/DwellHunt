// "Two homes, one line" on the homepage: the Light Wall Villa and The Mountain Mansion, two design concepts by Ophiola, share one
// picture. The gold line between them can be dragged, and both homes go from day to night together. The walks are only on dwellhunt.lk.
const ASK = 'https://wa.me/94770153678?text=' + encodeURIComponent('Hi DwellHunt, I saw the homes you can walk through in 3D. I would like to show my property like this. It is a (villa / hotel / new development / other).');
const TAG = '20270101-duo2';
const HOMES = [
  ['villa', './villa/', 'light', 'Walk the villa', 'The Light Wall Villa beside its long pool, from afternoon to night.'],
  ['mansion', './mansion/', 'mansion', 'Walk the mansion', 'The Mountain Mansion and its pool, with the whole glass wall open, from midday to night.'],
];
const clip = (id, kind) => `./assets/villa/${id}.${kind}?v=${TAG}`;
// Each clip is fetched whole and played from memory: dwellhunt.lk does not send parts of a file, and without them an iPhone will not play it.
const films = {};
const fetchFilm = (id) => films[id] = films[id] || fetch(clip(id, 'mp4')).then(r => { if (!r.ok) throw new Error('clip'); return r.blob(); })
  .then(b => URL.createObjectURL(new Blob([b], { type: 'video/mp4' }))).catch(() => { delete films[id]; return ''; });
const hold = (x) => x < 7 ? 0 : x > 93 ? 100 : x; // close to an edge the line goes all the way, so one home fills the picture

export function createVillaCard(React) {
  const h = React.createElement;
  return function VillaCard() {
    const [near, setNear] = React.useState(false), [seen, setSeen] = React.useState(false), [stopped, setStopped] = React.useState(false), [srcs, setSrcs] = React.useState(null), [at, setAt] = React.useState(50), [touched, setTouched] = React.useState(false);
    const stage = React.useRef(null), a = React.useRef(null), b = React.useRef(null), drag = React.useRef(null);
    // Visitors who ask for less motion or less data get still pictures until they press play.
    React.useEffect(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.connection || {}).saveData) setStopped(true);
      const load = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); load.disconnect(); } }, { rootMargin: '400px' });
      const look = new IntersectionObserver(([e]) => setSeen(e.intersectionRatio >= .4), { threshold: [0, .4] });
      load.observe(stage.current); look.observe(stage.current);
      return () => { load.disconnect(); look.disconnect(); };
    }, []);
    React.useEffect(() => {
      if (!near || stopped || srcs) return undefined;
      let live = true;
      Promise.all(HOMES.map(x => fetchFilm(x[2]))).then(u => { if (live && u.every(Boolean)) setSrcs(u); });
      return () => { live = false; };
    }, [near, stopped]);
    const play = seen && !stopped && !!srcs;
    // Both clips run as one: the mansion follows the villa's clock. Night is held for a moment, then the day starts again.
    React.useEffect(() => {
      const v = a.current, m = b.current, box = stage.current; if (!srcs) return undefined;
      if (!play) { v.pause(); m.pause(); return undefined; }
      let wait = 0;
      const go = () => { v.play().catch(() => {}); m.play().catch(() => {}); };
      const same = () => { if (Math.abs(m.currentTime - v.currentTime) > .15 && !v.ended) m.currentTime = v.currentTime; };
      const again = () => { wait = setTimeout(() => { box.classList.add('is-dark'); wait = setTimeout(() => { v.currentTime = m.currentTime = 0; go(); box.classList.remove('is-dark'); }, 450); }, 1500); };
      v.addEventListener('timeupdate', same); v.addEventListener('ended', again);
      if (v.ended) again(); else go();
      return () => { clearTimeout(wait); box.classList.remove('is-dark'); v.removeEventListener('timeupdate', same); v.removeEventListener('ended', again); };
    }, [play, srcs]);
    const move = (e) => { const r = stage.current.getBoundingClientRect(); setAt(hold((e.clientX - r.left) / r.width * 100)); };
    const down = (e) => { if (e.target.closest('a, .vc-play') || e.button > 0) return; drag.current = e.pointerId; setTouched(true); try { stage.current.setPointerCapture(e.pointerId); } catch {} if (e.pointerType === 'mouse' || e.target.closest('.vc-line')) move(e); };
    const slide = (e) => { if (drag.current === e.pointerId) move(e); };
    const up = (e) => { if (drag.current === e.pointerId) drag.current = null; };
    const keys = (e) => { const to = { ArrowLeft: at - 8, ArrowDown: at - 8, ArrowRight: at + 8, ArrowUp: at + 8, Home: 0, End: 100 }[e.key]; if (to === undefined) return; e.preventDefault(); setTouched(true); setAt(hold(to)); };
    const film = (i, ref) => h('video', { ref, className: 'vc-film vc-' + HOMES[i][0], poster: near ? clip(HOMES[i][2], 'webp') : undefined, src: srcs ? srcs[i] : undefined, muted: true, playsInline: true, preload: 'auto', 'aria-label': HOMES[i][4] });
    return h('section', { className: 'vc', 'aria-labelledby': 'vc-title' },
      h('div', { className: 'vc-body' },
        h('div', { className: 'vc-say' },
          h('h2', { id: 'vc-title' }, 'Walk through a home from your phone'),
          h('p', null, 'Drag the line, pick a home, step inside.')),
        h('div', { className: 'vc-stage' + (touched ? '' : ' is-new') + (at < 25 ? ' no-villa' : at > 75 ? ' no-mansion' : ''), ref: stage, style: { '--x': at + '%' }, onPointerDown: down, onPointerMove: slide, onPointerUp: up, onPointerCancel: up },
          film(0, a), film(1, b),
          h('div', { className: 'vc-line', role: 'slider', tabIndex: 0, 'aria-label': 'Line between the villa and the mansion', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(at), 'aria-valuetext': `${Math.round(at)}% villa`, onKeyDown: keys },
            h('span', null, h('svg', { viewBox: '0 0 24 24', width: 24, height: 24, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: 'M9 7l-5 5 5 5M15 7l5 5-5 5' })))),
          HOMES.map(x => h('a', { key: x[0], className: 'vc-in vc-in-' + x[0], href: x[1] }, x[3])),
          h('span', { className: 'vc-note' }, 'Design concepts © 2027 Ophiola'),
          h('button', { type: 'button', className: 'vc-play', 'aria-label': stopped ? 'Play' : 'Pause', onClick: () => { setNear(true); setStopped(!stopped); } },
            h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true' }, h('path', { d: stopped ? 'M8 5l11 7-11 7z' : 'M7 5h3.500v14H7zM13.500 5H17v14h-3.500z', fill: 'currentColor' })))),
        h('div', { className: 'vc-do' },
          h('p', null, 'Want your property shown like this?'),
          h('a', { className: 'vc-go', href: ASK, target: '_blank', rel: 'noopener noreferrer' },
            h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: 'M3 21l1.65-4.95A8.5 8.5 0 1 1 7.900 19.400L3 21z' }), h('path', { d: 'M9 9.500c0 3 2.500 5.500 5.500 5.500l1-1.500-2-1-1 .75a3.500 3.500 0 0 1-1.750-1.750l.75-1-1-2z' })),
            'WhatsApp us'))));
  };
}
