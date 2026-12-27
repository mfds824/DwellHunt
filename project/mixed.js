// Projects with more than homes: a mall, a food court, offices. The form part, and the picture of the building buyers tap.
// A place: { name, from, to, other, opens }. Floor 0 is the ground floor. other: in another building here. opens: 'now' or a year.
import { esc, symbol, symbolFor } from './facilities.js';
export const PLACES = [['Shopping mall', 'bag'], ['Food court', 'fork'], ['Supermarket', 'cart'], ['Small shops', 'store'], ['Offices', 'case'], ['Hotel', 'bed'], ['Cinema', 'film'], ['Medical centre', 'hospital']];
const iconOf = name => (PLACES.find(p => p[0] === name) || [])[1] || symbolFor(name);
const one = f => f ? 'floor ' + f : 'the ground floor', cap = s => s[0].toUpperCase() + s.slice(1);
const where = p => p.other ? 'Next to the homes' : p.from === p.to ? p.from ? 'Floor ' + p.from : 'Ground floor' : p.from ? `Floors ${p.from} to ${p.to}` : `Ground floor to floor ${p.to}`;
const when = p => p.opens === 'now' ? 'Open now' : 'Opens in ' + p.opens;
export const placeText = p => `${p.name}: ${where(p)[0].toLowerCase() + where(p).slice(1)}, ${when(p)[0].toLowerCase() + when(p).slice(1)}`;

/** Draws the building from the side. homes: { from, to }. Tapping a part tells the buyer about it. */
export function stack(box, places, homes) {
  if (!places.length) { box.innerHTML = ''; return; }
  const inside = places.filter(p => !p.other), others = places.filter(p => p.other), home = { name: 'Homes', home: true, ...homes };
  const tower = [...inside, home].sort((a, b) => b.from - a.from || b.to - a.to), all = [...tower, ...others];
  const slab = p => `<button type="button" data-p="${all.indexOf(p)}" aria-pressed="false" class="slab${p.home ? ' homes1' : ''}${!p.other && p.from >= home.from ? ' high' : ''}"${p.home ? '' : ` style="min-height:${66 + Math.min(p.other ? 5 : p.to - p.from, 5) * 12}px"`}><span>${p.home ? symbol('building') : symbol(iconOf(p.name))}<b>${esc(p.name)}</b><em>${where(p)}</em></span></button>`;
  box.innerHTML = `<div class="site1"><div class="tower1" role="group" aria-label="The building, from the top floor down">${tower.map(slab).join('')}</div>${others.length ? `<div class="next1" role="group" aria-label="Other buildings here">${others.map(slab).join('')}</div>` : ''}</div><div class="about1" role="status"></div>`;
  const near = inside.filter(p => p.to < home.from).sort((a, b) => b.to - a.to)[0];
  function tell(i) {
    const p = all[i], gap = home.from - p.to; box.querySelectorAll('[data-p]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.p === i));
    const facts = p.home ? [near ? `The nearest public place below is on ${one(near.to)}: ${esc(near.name)}.` : 'There is no public place below the homes.']
      : [`<strong>${when(p)}</strong>`, p.other ? 'It is in a different building from the homes.' : gap > 0 ? `The first home is ${gap} ${gap > 1 ? 'floors' : 'floor'} above it.` : p.from > home.to ? 'It is above the homes.' : 'Some homes are on the same floors.', p.opens === 'now' ? '' : 'The developer gave us this date. It can change.'];
    box.querySelector('.about1').innerHTML = `<h3>${esc(p.name)}</h3><p>${where(p)}</p>${facts.filter(Boolean).map(f => `<p>${f}</p>`).join('')}`;
  }
  box.onclick = e => { const b = e.target.closest('[data-p]'); if (b) tell(+b.dataset.p); };
  tell(all.indexOf(inside.sort((a, b) => a.from - b.from)[0] || others[0]));
}

/** The form part. wrong(id, text) shows or clears a message. */
export function mixer($, wrong) {
  const year = new Date().getFullYear(), rows = [], extra = () => rows.filter(r => r.own && r.on), more = () => $('mix-more').checked;
  const floorOf = id => { const t = $(id).value.trim().toLowerCase(); return /^g(round)?$/.test(t) ? 0 : /^\d{1,3}$/.test(t) ? +t : NaN; };
  $('mix').innerHTML = PLACES.map(([n, i], k) => `<label><input type="checkbox" name="mix" value="${n}" id="mix${k}"><span>${symbol(i)}${n}</span></label>`).join('');
  function row(name, own) {
    let r = rows.find(x => x.name.toLowerCase() === name.toLowerCase());
    if (!r) {
      const k = rows.length, el = document.createElement('div'); el.className = 'type place';
      el.innerHTML = `<header><b>${symbol(iconOf(name))}${esc(name)}</b>${own ? `<button type="button" class="gone">Remove</button>` : ''}</header>
        <div class="cells floors1"><p><label for="mf${k}">From floor</label><input id="mf${k}" maxlength="6" autocomplete="off" placeholder="G"></p><p><label for="mt${k}">To floor</label><input id="mt${k}" maxlength="6" autocomplete="off" placeholder="4"></p></div>
        <label class="late"><input type="checkbox" id="mo${k}"><span>It is in another building here</span></label>
        <div class="grp" role="group" aria-labelledby="ml${k}"><b class="lab" id="ml${k}">When does it open?</b><div class="boxes four4 opens">${['now', ...Array.from({ length: 7 }, (_, i) => year + i)].map((v, i) => `<label><input type="radio" name="open${k}" value="${v}"${i ? '' : ` id="mn${k}"`}><span>${i ? v : 'Open now'}</span></label>`).join('')}</div></div>`;
      r = { name, own, k, el }; rows.push(r); $('mixrows').append(el);
      $('mo' + k).onchange = e => { el.querySelector('.floors1').hidden = e.target.checked; first(); };
      el.addEventListener('change', e => { if (e.target.type === 'radio') wrong('mn' + k, ''); });
      if (own) el.querySelector('.gone').onclick = () => { set(r, false); $('mixown').focus(); };
    }
    set(r, true); return r;
  }
  const first = () => { $('hf-p').hidden = !rows.some(r => r.on && !$('mo' + r.k).checked); };
  function set(r, on) { r.on = on; r.el.hidden = !on; $('mixown').disabled = $('mixadd').disabled = extra().length >= 4; wrong('mix0', ''); first(); }
  function add(text = $('mixown').value) {
    const t = text.trim().replace(/\s+/g, ' ').slice(0, 30), say = s => { $('mix-say').textContent = s; }; if (t.length < 2) { if (t) say('Write a little more.'); return; }
    const box = [...document.querySelectorAll('[name=mix]')].find(x => x.value.toLowerCase() === t.toLowerCase()); $('mixown').value = '';
    if (box) { box.checked = true; row(box.value); return say(`${box.value} is in the list above. We ticked it.`); }
    if (extra().some(r => r.name.toLowerCase() === t.toLowerCase())) return say('You already added this.');
    if (extra().length < 4) row(t, true); say(extra().length >= 4 ? 'That is the most you can add.' : '');
  }
  document.querySelectorAll('[name=kind]').forEach(r => { r.onchange = () => { $('mixbox').hidden = !more(); wrong('mix-only', ''); }; });
  $('mix').onchange = e => { const old = rows.find(r => r.name === e.target.value); e.target.checked ? row(e.target.value) : old && set(old, false); };
  $('mixadd').onclick = () => { add(); $('mixown').focus(); };
  $('mixown').onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } };
  const live = () => more() ? rows.filter(r => r.on) : [], opens = r => r.el.querySelector(':checked[type=radio]')?.value;
  const top = r => $('mt' + r.k).value.trim() ? floorOf('mt' + r.k) : floorOf('mf' + r.k);        // one floor only: "To" may stay empty
  return {
    add, chosen: () => !!document.querySelector('[name=kind]:checked'), more, forSale: () => more() && $('mix-sale').checked,
    places: () => live().map(r => { const other = $('mo' + r.k).checked; return { name: r.name, other, from: other ? 0 : floorOf('mf' + r.k), to: other ? 0 : top(r), opens: opens(r) }; }),
    homesFrom: () => floorOf('hf'),
    check(floors) {
      const f = live(), inside = f.filter(r => !$('mo' + r.k).checked), high = n => floors && n > floors;
      return [wrong('mix-only', !document.querySelector('[name=kind]:checked') && 'Choose one.'), wrong('mix0', more() && !f.length && 'Tap at least one, or choose “Homes only”.'),
        ...f.flatMap(r => { const a = floorOf('mf' + r.k), b = top(r), out = !inside.includes(r); return [
          wrong('mf' + r.k, !out && (isNaN(a) ? 'Write a floor, or G for ground.' : high(a) && `The building has ${floors} floors.`)),
          wrong('mt' + r.k, !out && !isNaN(a) && (isNaN(b) ? 'Write a floor, or G for ground.' : b < a ? 'This is lower than “From floor”.' : high(b) && `The building has ${floors} floors.`)),
          wrong('mn' + r.k, !opens(r) && 'Choose one.')]; }),
        wrong('hf', inside.length && (isNaN(floorOf('hf')) ? 'Write a floor, like 6.' : high(floorOf('hf')) && `The building has ${floors} floors.`))];
    },
    sample(list) { $('mix-more').click(); list.forEach(([n, from, to, open, other]) => { const b = document.querySelector(`[name=mix][value="${n}"]`); if (!b.checked) b.click(); const r = rows.find(x => x.name === n); if (other) $('mo' + r.k).click(); $('mf' + r.k).value = from; $('mt' + r.k).value = to; r.el.querySelector(`[type=radio][value="${open}"]`).click(); }); $('hf').value = '6'; },
  };
}
