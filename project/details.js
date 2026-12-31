// Everything below the tower: homes, progress and the enquiry form. Works without the 3D.
import { project } from './project.js';
import { factIcon } from './fact-icons.js';
import { litName, nightTower } from './lights.js';
import { boxes } from './facilities.js';
import { stack } from './mixed.js';
import { createPhoneField, phoneWithCode } from '../phone-field.js?v=20261218-p1';
export const $ = id => document.getElementById(id), all = (s, r = document) => [...r.querySelectorAll(s)];
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const L = project.layouts, num = n => n.toLocaleString('en'), million = n => 'LKR ' + num(n / 1e6) + ' million';
const esc = s => String(s).replace(/[&<>"]/g, c => '&#' + c.charCodeAt(0) + ';'), put = (id, items, f) => { $(id).innerHTML = items.map(f).join(''); };

const open = Object.values(L).filter(l => l.left), facts = { price: million(Math.min(...open.map(l => l.price))), left: open.reduce((n, l) => n + l.left, 0) + ' homes', finish: project.finish, updated: project.updated };
all('[data-fact]').forEach(e => { e.textContent = facts[e.dataset.fact]; });
put('list', Object.entries(L), ([k, l]) => `<article${l.left ? '' : ' class="sold"'}><h3>${l.beds} bedrooms</h3><p>Type ${k}, ${l.baths} bathrooms, ${num(l.sqft)} sq ft</p>
  <p class="price">${l.left ? `<small>From</small> ${million(l.price)}` : 'Sold out'}</p><p>${l.left ? `${l.left} left, on floors ${l.from} to ${l.to}` : 'Every home of this type is sold.'}</p>
  ${l.left ? `<div class="acts"><button class="solid" data-ask="${k}">Ask about this home</button><button class="ghost only3d" data-home="${k}">See it in 3D</button></div>` : ''}</article>`);
if (project.progress) { // a project that has not started yet has no progress part
  $('built').innerHTML = Array.from({ length: project.floors.total }, (_, i) => `<i${project.floors.total - i <= project.built ? ' class="up"' : ''}></i>`).join('');
  $('builttext').textContent = `${project.built} of ${project.floors.total} floors are up`;
  put('steps', project.progress, ([d, t]) => `<li><b>${t}</b><span>${d}</span></li>`);
}
/* the live site's icons, drawn as plain markup here */
const tag = (name, props, ...kids) => `<${name} ${Object.entries(props).map(([k, v]) => `${k === 'className' ? 'class' : k === 'viewBox' ? k : k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}="${v}"`).join(' ')}>${kids.join('')}</${name}>`, icon = name => factIcon(tag, name);
$('shared').innerHTML = boxes(project.shared); $('special').innerHTML = boxes(project.special, true);
$('mixed').hidden = !project.mixed.length; stack($('mixview'), project.mixed, { from: project.floors.first, to: project.floors.last });
put('near', project.nearby, ([n, kind, k, i]) => `<li>${icon(i)}<span><b>${n}</b><small>${kind}</small></span><b>${k} km</b></li>`);
$('gmap').src = `https://maps.google.com/maps?q=${encodeURIComponent(project.map)}&z=15&hl=en&output=embed`;
put('home', Object.entries(L).filter(([, l]) => l.left), ([k, l]) => `<option value="${k}">Type ${k}: ${l.beds} bedrooms</option>`);

/* the same phone bar as the live site: flag, country code, number */
let phone = { country: 'LK', code: '+94', number: '' }, badPhone = '';
const bar = window.ReactDOM.createRoot($('phonebar')), PhoneField = createPhoneField(window.React);
const drawPhone = () => bar.render(window.React.createElement(PhoneField, { id: 'phone', label: 'Phone or WhatsApp', value: phone, error: badPhone, onChange: v => { phone = v; badPhone = ''; drawPhone(); } }));
drawPhone();

/* the enquiry: only homes for sale, and only floors that have them */
const skip = project.floors.skip || [], above = project.floors.at || (f => Math.round((f - 1) * project.floors.height));
function floors(keep) {
  const l = L[$('home').value];
  $('level').innerHTML = '<option value="">Any floor</option>' + Array.from({ length: l.to - l.from + 1 }, (_, i) => l.from + i).filter(f => !skip.includes(f)).map(f => `<option>${f}</option>`).join('');
  if (keep >= l.from && keep <= l.to) $('level').value = keep;
}
const night = nightTower($('windows'), { reduced, onPick: f => { const l = L[$('home').value]; f = Math.min(l.to, Math.max(l.from, f)); $('level').value = skip.includes(f) ? f + 1 : f; look(); } });
function look() {
  const k = $('home').value, l = L[k], f = +$('level').value; night.show(l.from, l.to, f);
  $('floorsay').innerHTML = `<b>${f ? 'Floor ' + f : 'Any floor'}</b><span>Type ${k}, ${l.beds} bedrooms</span>${f ? `<span>About ${above(f)} m above the ground</span>${project.built ? `<span>${f <= project.built ? 'This floor is already built.' : 'This floor is not built yet.'}</span>` : ''}` : `<span>On floors ${l.from} to ${l.to}</span>`}<small>Tap the building to choose a floor.</small>`;
}
put('quick', ['Which floors are still free?', 'Which side has the best view?', 'How much is the monthly fee?', 'Can I pay from abroad?'], q => `<label><input type="checkbox" name="quick" value="${q}"><span>${q}</span></label>`);
put('reach', ['Any time', 'Morning', 'Afternoon', 'Evening'], (t, i) => `<label><input type="radio" name="reach" value="${t}"${i ? '' : ' checked'}><span>${t}</span></label>`);
$('home').onchange = () => { floors(+$('level').value); look(); }; $('level').onchange = look; floors(); look();
export function ask(unit, floor) {
  if (unit) { $('home').value = unit; floors(floor); }
  $('sent').hidden = true; $('form').hidden = false; look();
  $('ask').scrollIntoView({ behavior: reduced ? 'instant' : 'smooth' });
}
document.addEventListener('click', e => { const b = e.target.closest('[data-ask]'); if (b) ask(b.dataset.ask); });
$('form').onsubmit = e => {
  e.preventDefault(); const f = $('form').elements, v = n => f[n].value.trim();
  const full = phoneWithCode(phone.code, phone.number), size = full.replace(/\D/g, '').length, noName = !v('who');
  badPhone = size < 9 || size > 15 || (full.startsWith('+94') && size !== 11) ? 'Check your phone number.' : ''; drawPhone();
  f.who.setAttribute('aria-invalid', noName); $('err').textContent = noName ? 'Write your name.' : '';
  if (noName || badPhone) return (noName ? f.who : $('phone')).focus();
  const l = L[v('home')];
  $('hope').textContent = 'This is what a buyer sees.';
  $('hope2').textContent = `This was a sample, so nothing was sent. On a real project, the developer would contact you about your ${l.beds}\u2011bedroom home${+v('level') ? ` on floor ${v('level')}` : ''}.`;
  $('form').hidden = true; $('sent').hidden = false; $('sent').focus({ preventScroll: true });
  const name = v('who').split(/\s+/)[0]; $('floorsay').innerHTML = `<b>Thank you, ${litName(name)}</b>`;
  $('nightbox').scrollIntoView({ behavior: reduced ? 'instant' : 'smooth', block: 'start' });
  night.send(name, +v('level')).then(a => { if (a !== null && !$('sent').hidden) $('floorsay').insertAdjacentHTML('beforeend', `<span>${a === 'logo' ? `Your enquiry is for ${esc(project.developer)}.` : a ? `The windows show your letter, ${a}.` : 'The lights are on for you.'}</span>`); });
};
$('again').onclick = () => ask();
new IntersectionObserver(([e]) => $('buybar').classList.toggle('show', !e.isIntersecting)).observe($('stage'));
new IntersectionObserver(([e]) => $('buybar').classList.toggle('hide', e.isIntersecting)).observe($('ask'));
