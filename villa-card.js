// The "living window" on the homepage: short clips of the Light Wall Villa, a design concept by Ophiola. Each tab plays one clip and
// then opens the next; on Light the visitor slides the sun. The villa itself (villa/) is only on dwellhunt.lk.
const VILLA = 'https://dwellhunt.lk/villa/';
const ASK = 'https://wa.me/94770153678?text=' + encodeURIComponent('Hi DwellHunt, I saw the Light Wall Villa by Ophiola. I would like to talk about my own villa.');
const TAG = '20270101-vc1';
const SCENES = [
  ['light', 'Light', 'Slide the sun from morning to night.', 'The front of the villa. A tree shadow crosses the tall wall as evening comes.'],
  ['rain', 'Rain', 'In heavy rain, roof water runs down bronze chains.', 'Heavy rain on the pool, then water running down a bronze chain.'],
  ['air', 'Air', 'Open the screens and the breeze crosses the living room.', 'The living room cut open, with two lines showing the breeze.'],
  ['walk', 'Walk inside', 'Come in by the front door, at sunset.', 'Walking through the front door into the tall living room.'],
  ['rooms', 'Rooms', 'Wood, stone and warm light, up close.', 'Evening light in the library, then the bath beside a small garden.'],
];
const clip = (id, kind) => `./assets/villa/${id}.${kind}?v=${TAG}`;
// The whole clip is fetched first and played from memory: dwellhunt.lk does not send parts of a file, and without them an iPhone
// will not play a video and no browser can slide through one.
const films = {};
const fetchFilm = (id) => films[id] = films[id] || fetch(clip(id, 'mp4')).then(r => { if (!r.ok) throw new Error('clip'); return r.blob(); })
  .then(b => URL.createObjectURL(new Blob([b], { type: 'video/mp4' }))).catch(() => { delete films[id]; return ''; });
const word = (t) => t < .17 ? 'Morning' : t < .45 ? 'Day' : t < .8 ? 'Evening' : 'Night';

export function createVillaCard(React) {
  const h = React.createElement;
  return function VillaCard() {
    const [at, setAt] = React.useState(0), [near, setNear] = React.useState(false), [seen, setSeen] = React.useState(false), [stopped, setStopped] = React.useState(false), [sun, setSun] = React.useState(0), [held, setHeld] = React.useState(false), [loaded, setLoaded] = React.useState({});
    const stage = React.useRef(null), film = React.useRef(null), bar = React.useRef(null), tabs = React.useRef(null);
    const [id, name, text, alt] = SCENES[at], light = id === 'light';
    // Visitors who ask for less motion or less data get still pictures until they press play.
    React.useEffect(() => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.connection || {}).saveData) setStopped(true);
      const load = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); load.disconnect(); } }, { rootMargin: '400px' });
      const look = new IntersectionObserver(([e]) => setSeen(e.intersectionRatio >= .4), { threshold: [0, .4] });
      load.observe(stage.current); look.observe(stage.current);
      return () => { load.disconnect(); look.disconnect(); };
    }, []);
    const wanted = near && (!stopped || held), src = loaded.id === id ? loaded.url : undefined;
    React.useEffect(() => {
      if (!wanted) return undefined;
      let live = true;
      fetchFilm(id).then(url => { if (!live || !url) return; setLoaded({ id, url }); if (!stopped) fetchFilm(SCENES[(at + 1) % SCENES.length][0]); });
      return () => { live = false; };
    }, [wanted, id]);
    const play = near && seen && !stopped && !held;
    React.useEffect(() => {
      const v = film.current; if (!v) return undefined;
      if (!play || !src) { v.pause(); return undefined; }
      v.play().catch(() => {});
      let frame = 0;
      const tick = () => {
        const t = v.duration ? v.currentTime / v.duration : 0;
        if (bar.current) bar.current.style.transform = `scaleX(${t})`;
        if (light) setSun(t);
        frame = requestAnimationFrame(tick);
      };
      tick(); return () => cancelAnimationFrame(frame);
    }, [play, at, src]);
    const open = (i) => { setHeld(false); setSun(0); setAt(i); };
    const keys = (e) => {
      const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!way) return;
      e.preventDefault(); const next = (at + way + SCENES.length) % SCENES.length; open(next); tabs.current.children[next].focus();
    };
    const slide = (e) => {
      const t = +e.target.value, v = film.current; setHeld(true); setNear(true); setSun(t);
      if (bar.current) bar.current.style.transform = `scaleX(${t})`;
      if (v && v.duration) v.currentTime = Math.min(t * v.duration, v.duration - .05);
    };
    const resume = () => { if (play) return setStopped(true); setNear(true); setHeld(false); setStopped(false); };
    return h('section', { className: 'vc', 'aria-labelledby': 'vc-title' },
      h('div', { className: 'vc-head', 'data-rise': '' },
        h('h2', { id: 'vc-title' }, 'Walk through a villa before it is built'),
        h('p', null, 'This is the Light Wall Villa, drawn by Ophiola. Change the light, bring the rain, then go inside.')),
      h('div', { className: 'vc-body' },
        h('div', { className: 'vc-stage', ref: stage, id: 'vc-stage', role: 'tabpanel', 'aria-labelledby': 'vc-' + id },
          h('video', { key: id, ref: film, className: 'vc-film', poster: near ? clip(id, 'webp') : undefined, src, muted: true, playsInline: true, preload: 'auto', 'aria-label': alt,
            onLoadedMetadata: (e) => { if (held && light) e.target.currentTime = sun * e.target.duration; }, onEnded: () => { if (!held) open((at + 1) % SCENES.length); } }),
          h('span', { className: 'vc-note' }, 'Design concept © 2027 Ophiola'),
          h('button', { type: 'button', className: 'vc-play', 'aria-label': play ? 'Pause' : 'Play', onClick: resume },
            h('svg', { viewBox: '0 0 24 24', width: 20, height: 20, 'aria-hidden': 'true' }, h('path', { d: play ? 'M7 5h3.500v14H7zM13.500 5H17v14h-3.500z' : 'M8 5l11 7-11 7z', fill: 'currentColor' }))),
          light && h('label', { className: 'vc-sun' }, h('span', null, word(sun)),
            h('input', { type: 'range', min: 0, max: 1, step: .005, value: sun, 'aria-label': 'Time of day', 'aria-valuetext': word(sun), onChange: slide }))),
        h('div', { className: 'vc-side' },
          h('div', { className: 'vc-tabs', role: 'tablist', 'aria-label': 'What to see', ref: tabs, onKeyDown: keys }, SCENES.map((s, i) =>
            h('button', { key: s[0], id: 'vc-' + s[0], type: 'button', role: 'tab', 'aria-selected': i === at, 'aria-controls': 'vc-stage', tabIndex: i === at ? 0 : -1, onClick: () => open(i) },
              h('b', null, s[1]), i === at && h('i', { 'aria-hidden': 'true' }, h('i', { ref: bar }))))),
          h('p', { className: 'vc-text', key: id }, text),
          h('a', { className: 'vc-go', href: VILLA }, 'Walk inside'),
          h('div', { className: 'vc-owner' }, h('h3', null, 'Do you own a villa, or plan to build one?'), h('p', null, 'We can make a walk like this for yours.'),
            h('a', { href: ASK, target: '_blank', rel: 'noopener noreferrer' }, 'Ask about your villa')))));
  };
}
