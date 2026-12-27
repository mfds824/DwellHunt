// The controls over the 3D tower. The 3D itself is in scene.js, the page below it in details.js.
import { project, homeOn, homesOn } from './project.js';
import { planSVG, rooms } from './plan.js';
import { $, all, L, num, million, reduced, ask } from './details.js';
const box = $('stage'), view = $('view'), F = project.floors;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('dh-project-' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('dh-project-' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
$('tabs').innerHTML = Object.keys(L).map(k => `<button data-unit="${k}"><b>${k}</b><span></span></button>`).join('');
$('rooms').innerHTML = Object.keys(rooms).map(r => `<button data-room="${r}">${r}</button>`).join('');
$('enquire').onclick = () => ask();

try { const { createStage } = await import('./scene.js'); start(createStage(view, { floors: F, reduced, onFrame: n => box.classList.toggle('night', n > .55) })); box.classList.add('ready'); }
catch (e) { console.error(e); $('nogl').hidden = false; document.body.classList.add('no3d'); }

function start(stage) {
  const st = stage.state; let saved = store.get('saved', []);
  const text = (k, v) => all(`[data-t="${k}"]`).forEach(e => { e.textContent = v; });
  const clock = t => { const m = Math.round(t * 60 / 5) * 5, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  // A home is only shown on a floor that has it.
  const fit = () => { const here = homesOn(st.floor); if (!here.includes(st.unit)) stage.unit(here[0]); };

  function paint() {
    const l = L[st.unit], f = st.floor, here = homesOn(f), up = Math.round((f - 1) * F.height);
    $('num').textContent = $('inum').textContent = $('frange').value = f; $('open').textContent = 'Open floor ' + f; $('up').textContent = `About ${up} m up`; $('rup').textContent = `About ${up} m above the ground`;
    $('here').textContent = here.length + (here.length > 1 ? ' types' : ' type') + ' on this floor'; $('beds').innerHTML = here.map(k => `Type ${k}, ${L[k].beds} bedrooms`).join('<br>');
    text('floor', 'Floor ' + f); text('home', `Type ${st.unit}, ${num(l.sqft)} sq ft, from ${million(l.price)}`);
    all('[data-unit]').forEach(b => { const why = homeOn(b.dataset.unit, f); b.disabled = !!why; b.setAttribute('aria-pressed', b.dataset.unit === st.unit); b.querySelector('span').textContent = why || L[b.dataset.unit].beds + ' bedrooms'; });
    all('[data-room]').forEach(b => b.setAttribute('aria-pressed', b.dataset.room === st.room));
    $('rname').textContent = st.room; $('save').setAttribute('aria-pressed', saved.includes(f + st.unit)); $('lights').setAttribute('aria-pressed', st.lights);
    $('map').innerHTML = planSVG(st.unit); const [x, z] = stage.heading(), y = $('map').querySelector('.you'); y.setAttribute('cx', x); y.setAttribute('cy', z);
    const t = st.time, s = (t - 6) / 14, day = Math.min(1, s / .843); $('time').value = t; $('clock').textContent = clock(t); $('orb').style.left = s * 100 + '%'; $('orb').style.top = 48 - (t < 17.8 ? 4 * day * (1 - day) * 35 : 0) + 'px';
    $('night').setAttribute('aria-pressed', t > 18);
  }
  function go(mode) {
    box.dataset.mode = mode; all('[data-for]').forEach(p => p.classList.toggle('show', p.dataset.for === mode));
    const lock = mode !== 'overview'; if (lock) scrollTo({ top: 0, behavior: 'instant' }); document.body.classList.toggle('lock', lock); stage.go(mode); paint();
  }
  const floor = f => { f = Math.min(F.last, Math.max(F.first, Math.round(f))); if (f !== st.floor) { st.floor = f; fit(); paint(); } };
  const time = t => { st.time = t; paint(); };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-go],[data-unit],[data-room],[data-home]'); if (!b) return; const d = b.dataset;
    if (d.go) go(d.go);
    if (d.unit) { stage.unit(d.unit); paint(); }
    if (d.room) { stage.room(d.room); paint(); }
    if (d.home) { st.floor = Math.min(L[d.home].to, Math.max(L[d.home].from, st.floor)); st.unit = d.home; go('plan'); }
  });
  $('choose').onclick = () => go('floor'); $('open').onclick = () => go('plan');
  $('enquire').onclick = () => { go('overview'); ask(); };
  $('request').onclick = () => { go('overview'); ask(st.unit, st.floor); };
  $('rise').onclick = () => stage.rise(); $('walk').onclick = () => { st.room = 'Living'; go('inside'); };
  $('fup').onclick = $('iup').onclick = () => floor(st.floor + 1); $('fdown').onclick = $('idown').onclick = () => floor(st.floor - 1);
  $('frange').oninput = e => floor(+e.target.value); $('time').oninput = e => time(+e.target.value);
  $('lights').onclick = () => { st.lights = !st.lights; paint(); }; $('night').onclick = () => time(st.time > 18 ? 15.5 : 19.2);
  $('spin').onclick = () => stage.look(st.azT > 1 ? 1500 : -260, 0);
  $('save').onclick = () => { const k = st.floor + st.unit; saved = saved.includes(k) ? saved.filter(s => s !== k) : [...saved, k]; store.set('saved', saved); paint(); };

  /* drag, wheel and keys on the 3D view */
  let drag = null;
  view.onpointerdown = e => { drag = { x: e.clientX, y: e.clientY, f: st.floor, moved: 0 }; view.setPointerCapture(e.pointerId); };
  view.onpointermove = e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy);
    if (st.mode === 'floor') { drag.sum = (drag.sum || 0) + dy; floor(drag.f + drag.sum / 26); stage.look(dx, 0); } else stage.look(dx, dy); drag.x = e.clientX; drag.y = e.clientY; };
  view.onpointerup = view.onpointercancel = e => { if (drag && drag.moved < 6 && st.mode === 'plan') { const r = view.getBoundingClientRect(), id = stage.pick((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); if (id && !homeOn(id, st.floor)) { stage.unit(id); paint(); } } drag = null; };
  let roll = 0; view.addEventListener('wheel', e => { if (st.mode === 'overview') return; e.preventDefault(); if (st.mode !== 'floor') return; roll -= e.deltaY; if (Math.abs(roll) > 50) { floor(st.floor + Math.sign(roll)); roll = 0; } }, { passive: false });
  addEventListener('keydown', e => {
    if (e.key === 'Escape') { const b = { floor: 'overview', plan: 'floor', inside: 'plan' }[st.mode]; if (b) go(b); }
    if (e.target !== view) return; const a = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key]; if (!a) return;
    if (st.mode === 'overview' && a[1]) return; e.preventDefault(); if (st.mode === 'floor' && a[1]) floor(st.floor + Math.sign(a[1])); else stage.look(...a);
  });

  let seen = true; const watch = () => stage.run(seen && !document.hidden);
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; watch(); }).observe(box); document.addEventListener('visibilitychange', watch);
  fit(); go('overview'); watch();
}
