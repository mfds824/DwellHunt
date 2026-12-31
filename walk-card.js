// The 360 walk through our drawn sample home (apartment-tour/): the card on the homepage and the "Walk through this home"
// part of its listing. A line passes over the picture and turns day into night. Pictures: (c) 2026 Ophiola, assets/apartment.
const TOUR = './apartment-tour/';
/** Rooms on the floor plan in metres: tour stop, name, left, near, right, far, photo, has a night picture. */
const ROOMS = [
  ['balcony', 'Balcony', 3.8, 9.2, 8, 10.8, 'balcony', true], ['living', 'Living and dining', 3.8, 3.4, 8, 9.2, 'living', true],
  ['bedroom', 'Main bedroom', 8, 5.2, 11.6, 9.2, 'bedroom'], ['bathroom', 'Bath', 9.2, 3.4, 11.6, 5.2, 'bathroom'],
  ['bedroom2', 'Bedroom 2', 0, 5.6, 3.8, 9.2, 'bedroom-2'], ['study', 'Study', 0, 0, 3.8, 3.4, 'study'], ['kitchen', 'Kitchen', 5.8, 0, 9.6, 3.4, 'kitchen'],
  ['', '', 8, 3.4, 9.2, 5.2], ['', 'Bath', 0, 3.4, 2.4, 5.6], ['', '', 2.4, 3.4, 3.8, 5.6], ['', 'Entrance', 3.8, 0, 5.8, 3.4], ['', 'Laundry', 9.6, 0, 11.6, 3.4]];
/** Walls, windows, doors and openings, in the places they have in the 3D home (metres, y from the front door side up). */
const WALLS = [[-.1, 0, 4.3, 0, .2], [5.3, 0, 11.7, 0, .2], [0, -.1, 0, 1, .2], [0, 2.4, 0, 9.3, .2], [11.6, -.1, 11.6, 9.3, .2], [-.1, 9.2, .7, 9.2, .2], [3.1, 9.2, 4.1, 9.2, .2], [7.7, 9.2, 8.6, 9.2, .2], [11, 9.2, 11.7, 9.2, .2],
  [3.8, 3.4, 3.8, 3.8], [3.8, 4.7, 3.8, 9.2], [8, 3.4, 8, 3.75], [8, 4.65, 8, 9.2], [0, 3.4, 4.1, 3.4], [5.5, 3.4, 11.6, 3.4], [3.8, 0, 3.8, 1.2], [3.8, 2.1, 3.8, 3.4], [5.8, 0, 5.8, 1.2], [5.8, 2.3, 5.8, 3.4], [9.6, 0, 9.6, 1.2], [9.6, 2, 9.6, 3.4],
  [0, 5.6, 2.65, 5.6], [3.55, 5.6, 3.8, 5.6], [2.4, 3.4, 2.4, 4.1], [2.4, 4.9, 2.4, 5.6], [8, 5.2, 8.15, 5.2], [9.05, 5.2, 11.6, 5.2], [9.2, 3.4, 9.2, 3.8], [9.2, 4.6, 9.2, 5.2]];
const line = (list) => list.map(([a, b, c, d]) => `M${a} ${+(10.8 - b).toFixed(2)}L${c} ${+(10.8 - d).toFixed(2)}`).join('');
const WINDOWS = line([[.7, 9.2, 3.1, 9.2], [8.6, 9.2, 11, 9.2], [0, 1, 0, 2.4]]), BARS = line([[1.5, 9.1, 1.5, 9.3], [2.3, 9.1, 2.3, 9.3], [9.4, 9.1, 9.4, 9.3], [10.2, 9.1, 10.2, 9.3], [-.1, 1.7, .1, 1.7]]);
const SLIDE = line([[5, 9.14, 5.9, 9.14], [5.05, 9.26, 7.7, 9.26]]), OPEN = line([[4.1, 3.4, 5.5, 3.4], [5.8, 1.2, 5.8, 2.3], [8.15, 5.2, 9.05, 5.2]]), RAIL = line([[3.8, 9.3, 3.8, 10.8], [3.8, 10.8, 8, 10.8], [8, 10.8, 8, 9.3]]);
/** Doors: hinge, the end when shut, the end when open. */
const DOORS = [[4.3, 0, 5.3, 0, 4.3, 1], [3.8, 3.8, 3.8, 4.7, 2.9, 3.8], [8, 4.65, 8, 3.75, 7.1, 4.65], [3.8, 1.2, 3.8, 2.1, 2.9, 1.2], [3.55, 5.6, 2.65, 5.6, 3.55, 4.7], [2.4, 4.1, 2.4, 4.9, 1.6, 4.1], [9.2, 3.8, 9.2, 4.6, 8.4, 3.8], [9.6, 1.2, 9.6, 2, 10.4, 1.2]];
const SWINGS = DOORS.map(([a, b, c, d, e, f]) => {
  const r = +Math.hypot(c - a, d - b).toFixed(2);
  return `M${c} ${+(10.8 - d).toFixed(2)}A${r} ${r} 0 0 ${(c - a) * (f - b) - (d - b) * (e - a) < 0 ? 1 : 0} ${e} ${+(10.8 - f).toFixed(2)}`;
}).join('');
const LEAVES = line(DOORS.map(([a, b, , , e, f]) => [a, b, e, f]));
const INTO = { balcony: 'Step onto the balcony', living: 'Walk into the living room', bedroom: 'Walk into the main bedroom', bathroom: 'Walk into the bathroom', bedroom2: 'Walk into bedroom 2', study: 'Walk into the study', kitchen: 'Walk into the kitchen' };

export function createWalk(React) {
  const h = React.createElement;
  const Time = ({ night, set }) => h('div', { className: 'dh-walk-time', role: 'group', 'aria-label': 'Time of day' },
    [['Day', false], ['Night', true]].map(([name, on]) => h('button', { type: 'button', key: name, 'aria-pressed': night === on, onClick: () => set(on) }, name)));
  const Picture = ({ day, dark, night, alt }) => h('div', { className: 'dh-walk-pic' + (night ? ' is-night' : '') },
    h('img', { src: day, alt, loading: 'lazy' }), dark && h('img', { className: 'dh-walk-night', src: dark, alt: '', loading: 'lazy' }), dark && h('i', { 'aria-hidden': 'true' }));

  function WalkCard() {
    const [night, setNight] = React.useState(false);
    return h('li', { className: 'dh-feature dh-walk' },
      h(Picture, { day: './assets/apartment/card-day.webp', dark: './assets/apartment/card-night.webp', night, alt: '' }), h(Time, { night, set: setNight }),
      h('div', { className: 'dh-walk-words' }, h('h3', null, 'Walk inside a home'), h('p', null, 'Look around a sample home, room by room.'),
        h('a', { href: TOUR + (night ? '#living-night' : '') }, 'Walk inside')));
  }

  function WalkPart() {
    const [room, setRoom] = React.useState('living');
    const [night, setNight] = React.useState(false);
    const [, name, , , , , photo, both] = ROOMS.find(r => r[0] === room);
    const dark = both && night;
    const src = (p) => `./assets/apartment/${p}.webp`;
    return h('section', { className: 'lx-walk', 'aria-labelledby': 'lx-walk-h' }, h('div', { className: 'lx-wrap' }, h('div', { className: 'dh-walk dh-walk-wide', 'data-rise': '' },
      h('div', { className: 'dh-walk-view' }, h(Picture, { key: room, day: src(photo), dark: both ? src(photo + '-night') : '', night: dark, alt: `${name}, ${dark ? 'at night' : 'by day'}` }), both && h(Time, { night, set: setNight })),
      h('div', { className: 'dh-walk-words' }, h('h2', { id: 'lx-walk-h' }, 'Walk through this home'), h('p', null, 'Choose a room to start in.'),
        h('svg', { className: 'dh-walk-plan', viewBox: '-.15 -.1 11.9 11.05', role: 'group', 'aria-label': 'Floor plan. Choose a room.' }, ROOMS.map(([key, label, a, b, c, d], i) => {
          const x = (a + c) / 2 - (label === 'Bath' && !key ? .35 : 0), y = 10.8 - (b + d) / 2 - (label === 'Laundry' ? .95 : 0), two = c - a < 5 && label.length > 9 ? label.split(/ (?=\S+$)/) : [label], pick = () => setRoom(key);
          return h('g', key ? { key: i, className: 'is-room' + (key === room ? ' is-here' : ''), role: 'button', tabIndex: 0, 'aria-pressed': key === room, 'aria-label': label, onClick: pick,
            onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } } } : { key: i, 'aria-hidden': 'true' },
            h('rect', { x: a, y: 10.8 - d, width: c - a, height: d - b }),
            h('text', { textAnchor: 'middle', fontSize: c - a < 1.5 ? .4 : c - a < 2.1 ? .43 : .5 }, two.map((t, n) => h('tspan', { key: n, x, y: y + .17 + (n - (two.length - 1) / 2) * .58 }, t))));
        }),
          h('g', { className: 'dh-walk-lines', 'aria-hidden': 'true' }, WALLS.map((w, i) => h('path', { key: i, d: line([w]), strokeWidth: w[4] || .12 })),
            ['open', 'rail', 'window', 'bars', 'slide', 'swing', 'leaf'].map((name, i) => h('path', { key: name, className: 'is-' + name, d: [OPEN, RAIL, WINDOWS, BARS, SLIDE, SWINGS, LEAVES][i] })))),
        h('a', { href: `${TOUR}#${room}${dark ? '-night' : ''}` }, INTO[room]), h('small', null, 'Pictures © 2026 Ophiola')))));
  }
  return { WalkCard, WalkPart };
}
