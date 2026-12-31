// The night building beside the enquiry form. Tap it to choose a floor.
// After sending, a light goes up the lift, the windows light up and show the developer's logo, or the buyer's first letter when there is no logo.
import { project } from './project.js';
const F = project.floors, COLS = 9, H = 384 / F.total, Y = f => 415 - f * H;
// 5 by 7 letters, one number per row
const ABC = { A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], C: [14,17,16,16,16,17,14], D: [30,17,17,17,17,17,30], E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16], G: [14,17,16,23,17,17,14], H: [17,17,17,31,17,17,17], I: [31,4,4,4,4,4,31], J: [7,2,2,2,2,18,12], K: [17,18,20,24,20,18,17], L: [16,16,16,16,16,16,31], M: [17,27,21,21,17,17,17], N: [17,25,25,21,19,19,17], O: [14,17,17,17,17,17,14], P: [30,17,17,30,16,16,16], Q: [14,17,17,17,21,18,13], R: [30,17,17,30,20,18,17], S: [15,16,16,14,1,1,30], T: [31,4,4,4,4,4,4], U: [17,17,17,17,17,17,14], V: [17,17,17,17,17,10,4], W: [17,17,17,21,21,27,17], X: [17,17,10,4,10,17,17], Y: [17,17,10,4,4,4,4], Z: [31,1,2,4,8,16,31] };
const HOUSE = [4, 14, 31, 31, 27, 27, 27];
const half = f => f < F.first ? 80 : 62 * (1 + .055 * Math.sin(f * .3));

export function nightTower(svg, { reduced, onPick }) {
  let sent = false, runs = [], logo = null;
  if (project.logo) { const im = new Image(); im.onload = () => { logo = project.logo; }; im.src = project.logo; }
  svg.innerHTML = Array.from({ length: F.total }, (_, i) => {
    const f = i + 1, w = half(f), step = (w * 2 - 6) / COLS, y = Y(f), homes = f >= F.first && f <= F.last && !F.skip?.includes(f);
    return `<g data-f="${f}"${homes ? '' : ' class="plain"'}><rect class="slab" x="${100 - w}" y="${y}" width="${w * 2}" height="${H + .3}"/>${Array.from({ length: COLS }, (_, c) => `<rect class="win${(f * 7 + c * 5 + f * c) % 11 === 0 ? ' home' : ''}" x="${(103 - w + c * step + 1).toFixed(1)}" y="${(y + 2).toFixed(1)}" width="${(step - 2).toFixed(1)}" height="${H - 3.6}"/>`).join('')}</g>`;
  }).join('') + `<path class="roof" d="M52 31c2-9 12-9 14-2 3-8 14-8 16 0 4-10 15-9 17 0 3-7 13-7 15 0 3-9 14-9 17 0 3-6 13-5 15 2Z"/><path class="ground" d="M0 415h200"/><g class="tag"><path d="M166 0h8"/><text x="178" y="4"></text></g><rect class="lift" x="95" y="406" width="10" height="7" rx="1"/><g class="sign"></g>`;
  const sign = svg.querySelector('.sign');
  const rows = [...svg.querySelectorAll('g[data-f]')], tag = svg.querySelector('.tag'), lift = svg.querySelector('.lift');
  const at = e => { const r = svg.getBoundingClientRect(); return Math.round((415 - (e.clientY - r.top) / r.height * 430) / H + .5); };
  svg.addEventListener('click', e => { if (!sent) onPick(at(e)); });
  svg.addEventListener('pointermove', e => { if (!sent && e.pointerType === 'mouse' && e.buttons === 1) onPick(at(e)); });
  function clear() { sent = false; runs.forEach(a => a.cancel()); runs = []; sign.replaceChildren(); svg.classList.remove('sent', 'done'); svg.querySelectorAll('.letter').forEach(w => w.classList.remove('letter')); }
  function show(from, to, floor) {
    clear();
    rows.forEach((g, i) => { g.classList.toggle('in', i + 1 >= from && i + 1 <= to); g.classList.toggle('on', i + 1 === floor); });
    tag.classList.toggle('show', !!floor); if (floor) { tag.setAttribute('transform', `translate(0 ${Y(floor) + 5})`); tag.querySelector('text').textContent = floor; }
  }
  // resolves when the letter is on
  async function send(name, floor) {
    clear(); sent = true; const letter = name.trim().normalize('NFD')[0].toUpperCase(), mark = ABC[letter] || HOUSE;
    const top = F.total < 40 ? (floor > F.total - 12 ? F.total - 12 : F.total - 1) : !floor ? 29 : floor > 21 ? 20 : 37, stop = floor || top - 13;
    const board = () => {                                                  // twelve floors of windows light up, then become one lit sign
      for (let r = 0; r < 12; r++) rows[top - r - 1].querySelectorAll('.win').forEach((w, c) => { if (!c || c === 8) return; w.style.setProperty('--w', (11 - r) * 45 + Math.abs(c - 4) * 40 + 'ms'); w.classList.add('letter'); });
      const y = Y(top) + 3, h = 12 * H - 6; sign.innerHTML = `<rect x="46" y="${y}" width="108" height="${h}" rx="3"/><image x="54" y="${y + 7}" width="92" height="${h - 14}"/>`;
      sign.querySelector('image').setAttribute('href', logo); svg.classList.add('done');
    };
    svg.classList.add('sent'); rows.forEach((g, i) => g.style.setProperty('--d', (F.total - i) * 12 + 'ms'));
    const light = () => { mark.forEach((bits, r) => { for (let c = 0; c < 5; c++) if (bits >> (4 - c) & 1) for (const k of [0, 1]) { const w = rows[top - r * 2 - k - 1].querySelectorAll('.win')[c + 2]; w.style.setProperty('--w', r * 110 + c * 30 + 'ms'); w.classList.add('letter'); } }); svg.classList.add('done'); };
    if (!reduced) {
      const up = lift.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${-(stop - 1) * H}px)`, opacity: 1 }], { delay: 550, duration: 500 + stop * 30, easing: 'cubic-bezier(.5,0,.2,1)', fill: 'backwards' });
      runs.push(up); try { await up.finished; } catch { return null; } // changed answers half way
    }
    if (logo) { board(); return 'logo'; } light(); return ABC[letter] ? letter : '';
  }
  return { show, send };
}

/** The buyer's name in lit windows: the first letter falls from above and lights up, then the others are written window by window. */
export function litName(name) {
  const plain = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase(), safe = s => s.replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';');
  const letters = [...plain], after = 1500; // when the first letter has landed and is lit, in ms
  if (letters.length > 17 || letters.some(l => !ABC[l])) {  // Sinhala, Tamil and other names: the same movement with normal letters
    const parts = window.Intl?.Segmenter ? [...new Intl.Segmenter().segment(name)].map(s => s.segment) : [...name];
    return `<span class="sr1">${safe(name)}</span><span class="lit1 words" aria-hidden="true">${parts.map((p, i) => `<i class="${i ? 'cell' : 'fall'}" style="--w:${i ? after + i * 110 : 0}ms">${safe(p)}</i>`).join('')}</span>`;
  }
  const cells = (l, x, y, k, wait) => ABC[l].map((bits, r) => [0, 1, 2, 3, 4].filter(c => bits >> (4 - c) & 1).map(c => `<rect class="cell" x="${x + c * k}" y="${y + r * k}" width="${k * .78}" height="${k * .78}" style="--w:${wait(r, c)}ms"/>`).join('')).join('');
  const rest = letters.slice(1), row = 8, wide = 12 + Math.min(rest.length, row) * 6 - 1, tall = rest.length > row ? 23 : 14;
  const others = rest.map((l, i) => cells(l, i < row ? 12 + i * 6 : (i - row) * 6, i < row ? 7 : 16, 1, (r, c) => after + i * 190 + c * 34 + r * 10)).join('');
  return `<span class="sr1">${safe(name)}</span><svg class="lit1" viewBox="0 0 ${wide} ${tall}" style="max-width:${wide * 6.5}px" aria-hidden="true"><g class="fall">${cells(letters[0], 0, 0, 2, r => 1000 + r * 60)}</g>${others}</svg>`;
}
