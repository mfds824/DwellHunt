// The payment plan: type an amount or drag, the steps it covers light up. At the full price the example deed is stamped.
import { project } from './project.js';
import { $, L, num, reduced } from './details.js';
const steps = project.payments, rupees = n => 'LKR ' + num(Math.round(n));
let home = '', paid = 0, full = false, playing = 0;

$('payhome').innerHTML = Object.entries(L).filter(([, l]) => l.left).map(([k, l]) => `<option value="${k}">Type ${k}, ${l.beds} bedrooms</option>`).join('');
$('pay').innerHTML = steps.map(([t, p]) => `<li><i class="fill"></i><b>${p}%</b><strong></strong><span>${t}</span></li>`).join('');

function draw(typing) {
  const price = L[home].price, s = $('payslide'); let from = 0, next = null, done = 0;
  [...$('pay').children].forEach((li, i) => {
    const cost = price * steps[i][1] / 100, got = Math.min(1, Math.max(0, (paid - from) / cost)); from += cost;
    li.style.setProperty('--got', got); li.classList.toggle('paid', got === 1); li.querySelector('strong').textContent = rupees(cost);
    if (got === 1) done++; else next ??= [steps[i][0], from - paid];
  });
  s.value = paid / price * 1000; s.style.setProperty('--at', paid / price * 100 + '%'); s.setAttribute('aria-valuetext', rupees(paid)); if (!typing) $('payamt').value = num(Math.round(paid));
  const all = paid >= price; $('payall').textContent = all ? 'Start again' : 'Show it fully paid';
  if (!playing) $('paysay').innerHTML = all ? '<b>The home is fully paid.</b> Congratulations!' : done ? `<b>This covers ${done} of ${steps.length} payments.</b> ${rupees(next[1])} more for the next one: ${low(next[0])}.` : `<b>You need ${rupees(price * steps[0][1] / 100)} to book.</b>${paid ? ` That is ${rupees(next[1])} more.` : ''}`;
  $('deedhome').textContent = `Type ${home}, ${L[home].beds} bedrooms, ${num(L[home].sqft)} sq ft`;
  if (all !== full) { full = all; $('deed').classList.toggle('mine', all); if (all) party(); }
}
const low = t => t[0].toLowerCase() + t.slice(1), stop = () => { cancelAnimationFrame(playing); playing = 0; };
const set = (n, typing) => { paid = Math.min(L[home].price, Math.max(0, n || 0)); draw(typing); };
$('payhome').onchange = e => { stop(); const part = paid / L[home].price; home = e.target.value; set(Math.round(L[home].price * part)); };
$('payamt').oninput = e => { stop(); set(+e.target.value.replace(/\D/g, ''), true); };
$('payamt').onblur = () => draw();
$('payslide').oninput = e => { stop(); set(L[home].price * e.target.value / 1000); };
$('payslide').onchange = () => { if (full) reveal(); };
// bring the deed into view when part of it is off the screen
function reveal() { const r = $('deed').getBoundingClientRect(); if (r.top < 0 || r.bottom > innerHeight - 80) $('deed').parentElement.scrollIntoView({ block: 'center', behavior: reduced ? 'instant' : 'smooth' }); }
$('payall').onclick = () => {
  stop(); const price = L[home].price; if (paid >= price) return set(0); if (reduced) { set(price); return reveal(); }
  const from = paid, long = 900 + 2600 * (1 - from / price), t0 = performance.now();
  const go = t => { const k = Math.min(1, Math.max(0, (t - t0) / long)); if (k < 1) { playing = requestAnimationFrame(go); set(from + (price - from) * k); } else { playing = 0; set(price); reveal(); } };
  $('paysay').textContent = 'Adding each payment.'; playing = requestAnimationFrame(go);
};

/* paper and sparks from the deed, about three seconds */
function party() {
  if (reduced) return; const c = $('party'), g = c.getContext('2d'), d = Math.min(devicePixelRatio || 1, 2); c.style.display = 'block'; const w = innerWidth, h = innerHeight, me = c.run = (c.run || 0) + 1; c.width = w * d; c.height = h * d;
  const colors = ['#ffc77d', '#a96b3f', '#0f3a3d', '#fff', '#d9654a', '#6f9c78'], bits = [];
  const add = (x, y, a, v, spark) => bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: spark ? 2.4 : 6 + Math.random() * 6, a: Math.random() * 6, va: (Math.random() - .5) * 12, c: colors[Math.floor(Math.random() * 6)], spark, wait: 0 });
  for (let i = 0; i < 70; i++) for (const s of [0, 1]) add(s ? w * .92 : w * .08, h * .82, -Math.PI / 2 + (s ? -1 : 1) * (.12 + Math.random() * .75), (.7 + Math.random() * .9) * h);
  for (let b = 0; b < 4; b++) { const x = w * (.18 + .21 * b), y = h * (.16 + (b % 2) * .12), n = bits.length; for (let i = 0; i < 34; i++) add(x, y, i / 34 * Math.PI * 2, 90 + Math.random() * 90, true); for (let i = n; i < bits.length; i++) bits[i].wait = .35 + b * .32; }
  let last = performance.now(), age = 0;
  (function tick(t) {
    const dt = Math.min(.04, Math.max(0, (t - last) / 1000)); last = t; age += dt; g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h);
    if (me !== c.run) return; if (age > 3.4 || !full) { c.style.display = 'none'; return; }
    for (const p of bits) {
      if (age < p.wait) continue; const drag = Math.exp(-(p.spark ? 1.9 : 1.1) * dt); p.vx *= drag; p.vy = p.vy * drag + (p.spark ? 60 : 420) * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.a += p.va * dt;
      g.globalAlpha = Math.max(0, Math.min(1, p.spark ? 1.5 - (age - p.wait) : 3.4 - age)); g.fillStyle = p.c;
      if (p.spark) { g.beginPath(); g.arc(p.x, p.y, p.s, 0, 7); g.fill(); } else { g.save(); g.translate(p.x, p.y); g.rotate(p.a); g.scale(1, Math.cos(p.a * 1.7)); g.fillRect(-p.s / 2, -p.s / 3, p.s, p.s * .66); g.restore(); }
    }
    requestAnimationFrame(tick);
  })(last);
}
home = $('payhome').value; set(L[home].price * steps[0][1] / 100);
