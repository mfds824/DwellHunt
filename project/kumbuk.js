// The Kumbuk page: day and night picture, floor plans, and the 3D building that opens over the page.
import { $, all, L } from './details.js';
import { homePlan } from './kumbuk-plans.js';

all('.homes article').forEach((a, i) => a.insertAdjacentHTML('afterbegin', homePlan(Object.keys(L)[i])));

const hero = $('stage');
all('.ktime button').forEach(b => { b.onclick = () => { hero.dataset.time = b.dataset.time; all('.ktime button').forEach(x => x.setAttribute('aria-pressed', x === b)); }; });

/* The 3D page (kumbuk/, on dwellhunt.lk) has its own buttons. We open it at the right place by pressing them. */
const world = $('world'); let frame = null, timer = 0;
const steps = {
  all: () => [], street: () => ['[data-view=street]'], garden: () => ['[data-view=garden]'], tower: () => ['[data-time="2"]', '[data-view=tower]'],
  floor: () => ['#floors', 18, '#open'], rain: () => ['#how', '[data-how="1"]'],
};
function open3d(where) {
  close3d(); frame = document.createElement('iframe'); frame.title = 'Kumbuk in 3D'; frame.src = './kumbuk/';
  $('loading').hidden = false; world.append(frame); world.showModal(); document.body.classList.add('lock');
  const started = Date.now(), time = { day: 0, evening: 1, night: 2 }[hero.dataset.time];
  (function ready() {
    const w = frame?.contentWindow, d = frame?.contentDocument;
    if (!frame) return;
    if (!w?.kumbuk || d.querySelector('#load:not(.gone)')) { if (Date.now() - started < 60000) timer = setTimeout(ready, 200); return; }
    $('loading').hidden = true;
    d.head.insertAdjacentHTML('beforeend', '<style>.top{max-width:calc(100vw - 150px)}#lift{top:max(104px,14vh)}</style>');   // room for our Close button
    const todo = steps[where](), press = s => d.querySelector(s)?.click();
    if (where !== 'all') { w.kumbuk.set({ bt: 99 }); d.documentElement.classList.remove('making'); }
    if (where === 'all' && time) press(`[data-time="${time}"]`);
    (function next() {
      const s = todo.shift(); if (s === undefined || !frame) return;
      if (typeof s === 'number') { const r = d.querySelector('#fr'); r.value = s; r.dispatchEvent(new w.Event('input', { bubbles: true })); } else press(s);
      timer = setTimeout(next, 900);
    })();
  })();
}
function close3d() { clearTimeout(timer); frame?.remove(); frame = null; document.body.classList.remove('lock'); }   // removed, so the phone stops drawing it
world.addEventListener('close', () => { if (!world.open) close3d(); }); $('leave').onclick = () => world.close();
document.addEventListener('click', e => {
  const b = e.target.closest('[data-go3d],[data-home]'); if (b) open3d(b.dataset.go3d || 'floor');
});
