/* The project card in "How it works": one sample building seen by day, by night, one floor at a time and as a drawing.
 * Everything is drawn here from the numbers below, so no photo or outside file is needed. The floor and the drawing come
 * from the same plan. The canvas is 640 wide; a phone shows only the middle 350, so what matters stays in the middle. */
const FLOORS = 10, W = 10, D = 7.5; // one floor is 10 m by 7.5 m
const shared = [['Living', 0, 3.4, 6.6, 4.1], ['Kitchen', 6.6, 3.4, 3.4, 2.2], ['Balcony', 6.6, 5.6, 3.4, 1.9]];
const two = { beds: 2, rooms: [['Bedroom', 0, 0, 4, 3.4], ['Bath', 4, 0, 2, 3.4], ['Bedroom', 6, 0, 4, 3.4], ...shared] };
const three = { beds: 3, rooms: [['Bedroom', 0, 0, 3.2, 3.4], ['Bath', 3.2, 0, 1.6, 3.4], ['Bedroom', 4.8, 0, 2.6, 3.4], ['Bedroom', 7.4, 0, 2.6, 3.4], ...shared] };
export const planOf = floor => floor > 5 ? three : two;
const r = n => Math.round(n * 10) / 10;

/** The tower seen from the front with one side. Lit windows come on one after another at night. */
function tower(h, floor, pick) {
  const x = 262, top = 52, fh = 21, out = [];
  for (let f = FLOORS; f >= 1; f--) {
    const y = top + (FLOORS - f) * fh, on = f === floor;
    out.push(h('g', { key: f, className: 'pv-floor' + (on ? ' is-on' : ''), onClick: () => pick(f) },
      h('rect', { className: 'pv-face', x, y, width: 92, height: fh }), h('path', { className: 'pv-side', d: `M${x + 92} ${y}l34 -7v${fh}l-34 7z` }),
      [0, 1, 2, 3].map(i => h('rect', { key: i, className: 'pv-win' + ((f * 7 + i * 5) % 4 ? ' is-lit' : ''), style: { transitionDelay: ((f * 3 + i * 7) % 11) * 70 + 'ms' }, x: x + 6 + i * 21.5, y: y + 4, width: 15.5, height: 12 })),
      [0, 1].map(i => h('path', { key: 's' + i, className: 'pv-win' + ((f + i) % 3 ? ' is-lit' : ''), style: { transitionDelay: ((f * 5 + i) % 9) * 80 + 'ms' }, d: `M${x + 97 + i * 14} ${r(y + 3.5 - i * 2.9)}l10 -2.100v12l-10 2.100z` })),
      h('rect', { className: 'pv-rail', x: x - 3, y: y + fh - 5, width: 52, height: 4 }), on && h('path', { className: 'pv-mark', d: `M${x} ${y}h92l34 -7v${fh}l-34 7h-92z` })));
  }
  return h('g', null, h('path', { className: 'pv-roof', d: `M${x} ${top}l34 -7h92l-34 7z` }), out,
    h('rect', { className: 'pv-face', x: x - 14, y: 262, width: 122, height: 20 }), h('path', { className: 'pv-side', d: 'M370 262l34 -7v20l-34 7z' }), h('rect', { className: 'pv-win is-lit', x: x + 4, y: 267, width: 84, height: 15 }));
}
const palm = (h, x, y, s) => h('g', { key: x, className: 'pv-palm', transform: `translate(${x} ${y}) scale(${s})` }, h('path', { className: 'pv-trunk', d: 'M0 0C2-14-1-26 2-38' }),
  h('path', { d: 'M2-38c-10-7-19-3-23 4 8-3 15-3 23-4zM2-38c10-7 19-3 23 4-8-3-15-3-23-4zM2-38c-9 0-15 7-15 15 5-7 9-11 15-15zM2-38c9 0 15 7 15 15-5-7-9-11-15-15zM2-38c-4-9-12-11-18-9 7 2 12 5 18 9zM2-38c4-9 12-11 18-9-7 2-12 5-18 9z' }));
function outside(h, floor, pick) {
  const blocks = [[0, 196, 44], [40, 168, 34], [80, 206, 40], [168, 182, 36], [200, 214, 44], [412, 200, 40], [448, 160, 32], [486, 190, 48], [540, 150, 34], [580, 204, 60]];
  return h('g', { className: 'pv-out' },
    h('g', { className: 'pv-stars' }, Array.from({ length: 34 }, (_, i) => h('circle', { key: i, cx: (i * 97) % 640, cy: 8 + (i * 53) % 130, r: i % 4 ? .8 : 1.4 }))),
    h('circle', { className: 'pv-sun', cx: 212, cy: 74, r: 19 }), h('path', { className: 'pv-moon', d: 'M222 58a18 18 0 1 0 12 30a15 15 0 0 1-12-30z' }),
    h('g', { className: 'pv-cloud' }, h('path', { d: 'M420 78c0-9 14-12 19-5 6-9 23-5 22 5 9 0 9 11 0 11h-41c-10 0-10-11 0-11z' }), h('path', { d: 'M110 112c0-7 11-9 15-4 5-7 18-4 17 4 7 0 7 9 0 9h-32c-8 0-8-9 0-9z' })),
    h('g', { className: 'pv-city' }, blocks.map(([x, y, w]) => h('rect', { key: x, x, y, width: w, height: 282 - y })),
      h('path', { d: 'M136 282l4-124h4l4 124zM133 158c-5-12 1-22 9-24 8 2 14 12 9 24zM141 134l1-26 1 26z' }),
      h('g', { className: 'pv-far' }, blocks.flatMap(([x, y, w]) => [0, 1, 2, 3, 4].map(i => h('rect', { key: x + '-' + i, x: x + 6 + (i * 13) % (w - 12), y: y + 10 + i * 12, width: 4, height: 4 }))))),
    h('rect', { className: 'pv-ground', x: 0, y: 281, width: 640, height: 60 }), tower(h, floor, pick), palm(h, 232, 284, 1), palm(h, 418, 285, 1.150), palm(h, 90, 285, 1.2), palm(h, 520, 285, 1));
}

/** The chosen floor lifted off the building, with low walls and furniture. */
function inside(h, floor) {
  const s = 16.6, ox = 302, oy = 58, at = (x, y, z = 0) => `${r(ox + (x - y) * .866 * s)} ${r(oy + (x + y) * .5 * s - z * s)}`;
  const box = (key, x, y, w, d, z, cls, base = 0) => ({ depth: x + w / 2 + y + d / 2, el: h('g', { key, className: cls },
    h('path', { className: 'pv-t', d: `M${at(x, y, z)}L${at(x + w, y, z)}L${at(x + w, y + d, z)}L${at(x, y + d, z)}z` }),
    h('path', { className: 'pv-l', d: `M${at(x, y + d, z)}L${at(x + w, y + d, z)}L${at(x + w, y + d, base)}L${at(x, y + d, base)}z` }),
    h('path', { className: 'pv-r', d: `M${at(x + w, y, z)}L${at(x + w, y + d, z)}L${at(x + w, y + d, base)}L${at(x + w, y, base)}z` })) });
  const plan = planOf(floor), t = .14, things = [], flat = (x, y, w, d) => `M${at(x, y)}L${at(x + w, y)}L${at(x + w, y + d)}L${at(x, y + d)}z`;
  plan.rooms.forEach(([name, x, y, w, d], n) => {
    const wall = (k, ...a) => things.push(box(k + n, ...a, 'pv-wall'));
    if (y === 0) for (let i = 0; i < 2; i++) wall('n' + i, x + i * w / 2, 0, w / 2, t, 1.25);
    if (x === 0) for (let i = 0; i < 2; i++) wall('w' + i, 0, y + i * d / 2, t, d / 2, 1.25); else if (name !== 'Kitchen' && name !== 'Balcony') wall('i', x, y, t, d, .9);
    if (y === 3.4) { const gap = name === 'Living' ? [[0, 1.5], [2.5, 1.7], [5.2, 1.4]] : [[0, 3.4]]; gap.forEach(([from, len], i) => wall('s' + i, x + from, 3.4, len, t, .9)); }
    if (name === 'Balcony') { wall('b1', x, y + d - t, w, t, .35); wall('b2', x + w - t, y, t, d, .35); wall('b3', x, y, w, t, .12); things.push(box('plant' + n, x + 2.7, y + .4, .45, .45, .8, 'pv-plant')); }
    if (name === 'Bedroom') { const bw = Math.min(1.7, w - .9), bx = x + (w - bw) / 2; things.push(box('bed' + n, bx, .3, bw, 2, .4, 'pv-bed'), box('pil' + n, bx + .15, .4, bw - .3, .45, .55, 'pv-pillow', .4)); }
    if (name === 'Bath') things.push(box('tub' + n, x + .3, .3, .7, 1.6, .45, 'pv-pillow'));
    if (name === 'Living') things.push(box('sofa', .5, 5.2, .8, 1.9, .5, 'pv-sofa'), box('table', 2, 5.6, .9, 1, .28, 'pv-wood'), box('dine', 4.5, 4.7, 1.3, 1.6, .5, 'pv-wood'));
    if (name === 'Kitchen') things.push(box('unit', 9.2, 3.6, .65, 1.8, .6, 'pv-wood'));
  });
  const below = Math.min(4, floor - 1);
  return h('g', { className: 'pv-in', key: 'in' + floor },
    Array.from({ length: below }, (_, i) => below - i).map(i => h('g', { key: 'b' + i, className: 'pv-under', transform: `translate(0 ${12 + i * 15})` }, box('x', 0, 0, W, D, 0, 'pv-slab', -.55).el)),
    h('g', { className: 'pv-lift' }, box('slab', 0, 0, W, D, 0, 'pv-base', -.3).el,
      plan.rooms.map(([name, x, y, w, d], i) => h('path', { key: i, className: 'pv-room is-' + name.toLowerCase(), d: flat(x, y, w, d) })), things.sort((a, b) => a.depth - b.depth).map(x => x.el)));
}

/** The same floor as an architect's drawing: walls, doors, sizes, and the front of the building on a wide screen. */
function drawing(h, floor) {
  const s = 24, ox = 200, oy = 48, X = v => r(ox + v * s), Y = v => r(oy + v * s), plan = planOf(floor), names = {};
  const line = (key, d, cls = '') => h('path', { key, className: 'pv-line ' + cls, pathLength: 1, d });
  const size = (key, x1, y1, x2, y2, text, side) => h('g', { key, className: 'pv-size' }, line('l', `M${x1} ${y1}L${x2} ${y2}` + (side ? `M${x1 - 4} ${y1}h8M${x1 - 4} ${y2}h8` : `M${x1} ${y1 - 4}v8M${x2} ${y1 - 4}v8`)),
    side ? h('text', { transform: `translate(${x1 + 13} ${(y1 + y2) / 2}) rotate(90)` }, text) : h('text', { x: (x1 + x2) / 2, y: y1 - 6 }, text));
  return h('g', { className: 'pv-draw', key: 'draw' + floor },
    h('defs', null, h('pattern', { id: 'pv-grid', width: 12, height: 12, patternUnits: 'userSpaceOnUse' }, h('path', { d: 'M12 0H0V12', fill: 'none', stroke: 'rgba(255,255,255,.075)' }))), h('rect', { width: 640, height: 500, fill: 'url(#pv-grid)' }),
    plan.rooms.map(([name, x, y, w, d], i) => { names[name] = (names[name] || 0) + 1; return h('g', { key: i }, line('r', `M${X(x)} ${Y(y)}h${r(w * s)}v${r(d * s)}h${r(-w * s)}z`),
      h('text', { x: X(x + w / 2), y: Y(y + d / 2) + (y ? 0 : 6) }, name === 'Bedroom' ? 'Bed ' + names[name] : name),
      name !== 'Balcony' && name !== 'Living' && !y && h('path', { className: 'pv-gap', d: `M${X(x + .35)} ${Y(3.4)}h${r(.85 * s)}` }), name !== 'Living' && !y && line('door', `M${X(x + .35)} ${Y(3.4)}v${r(-.85 * s)}a${r(.85 * s)} ${r(.85 * s)} 0 0 1 ${r(.85 * s)} ${r(.85 * s)}`, 'is-thin')); }),
    line('wall', `M${X(0)} ${Y(0)}H${X(W)}V${Y(D)}H${X(0)}z`, 'is-wall'), size('w', X(0), 34, X(W), 34, '10.0 m'), size('d', X(W) + 12, Y(0), X(W) + 12, Y(D), '7.5 m', true),
    h('g', { transform: 'translate(-12 0)' }, Array.from({ length: FLOORS }, (_, i) => line('f' + i, `M62 ${40 + i * 19}h84v19h-84z` + [0, 1, 2, 3].map(n => `M${68 + n * 20} ${44 + i * 19}h12v11h-12z`).join(''), i === FLOORS - floor ? 'is-here' : 'is-thin')), line('g', 'M54 230h98'), h('text', { x: 104, y: 248 }, 'Front')),
    h('g', { transform: 'translate(12 0)' }, line('n', 'M548 128V60M548 60l-9 20M548 60l9 20'), h('text', { x: 548, y: 50 }, 'N'), line('t', 'M494 160h112v68h-112zM494 194h112'), h('text', { x: 550, y: 182 }, 'Floor ' + floor), h('text', { x: 550, y: 216 }, plan.beds + ' bedrooms')));
}

const VIEWS = [['day', 'Day'], ['night', 'Night'], ['floor', 'Floor'], ['drawing', 'Drawing']];
export function createProjectCard(React) {
  const h = React.createElement;
  return function ProjectCard() {
    const [view, setView] = React.useState('day'), [floor, setFloor] = React.useState(7);
    const step = (way, label, d) => h('button', { type: 'button', 'aria-label': label, disabled: floor + way < 1 || floor + way > FLOORS, onClick: () => setFloor(f => f + way) }, h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, h('path', { d })));
    const plan = view === 'floor' || view === 'drawing', say = { day: 'The building by day', night: 'The building by night', floor: `Floor ${floor}, ${planOf(floor).beds} bedrooms`, drawing: `Drawing of floor ${floor}, ${planOf(floor).beds} bedrooms` }[view];
    return h('li', { className: 'dh-feature pv is-' + view },
      h('div', { className: 'pv-tabs', role: 'group', 'aria-label': 'Look at the project' }, VIEWS.map(([id, name]) => h('button', { key: id, type: 'button', 'aria-pressed': view === id, onClick: () => setView(id) }, name))),
      h('svg', { className: 'pv-art', viewBox: '0 0 640 340', role: 'img', 'aria-label': say }, view === 'floor' ? inside(h, floor) : view === 'drawing' ? drawing(h, floor) : outside(h, floor, f => { setFloor(f); setView('floor'); })),
      plan && h('div', { className: 'pv-steps' }, step(-1, 'One floor down', 'M6 9l6 6 6-6'), h('span', { 'aria-live': 'polite' }, h('b', null, 'Floor ' + floor), planOf(floor).beds + ' bedrooms'), step(1, 'One floor up', 'M6 15l6-6 6 6')),
      h('div', { className: 'dh-feature-text' }, h('h3', null, 'See a new project day and night'), h('p', null, 'This is a sample. ', h('a', { href: './project-sample.html' }, 'See the full page'))));
  };
}
