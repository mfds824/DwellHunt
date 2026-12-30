// The 360 walk through our drawn sample home (apartment-tour/): the card on the homepage and the "Walk through this home"
// part of its listing. A line passes over the picture and turns day into night. Pictures: (c) 2026 Ophiola, assets/apartment.
const TOUR = './apartment-tour/';
/** Rooms on the floor plan in metres: tour stop, name, left, near, right, far, photo, has a night picture. */
const ROOMS = [
  ['balcony', 'Balcony', 3.8, 9.2, 8, 10.8, 'balcony', true], ['living', 'Living and dining', 3.8, 3.4, 8, 9.2, 'living', true],
  ['bedroom', 'Main bedroom', 8, 5.2, 11.6, 9.2, 'bedroom'], ['bathroom', 'Bath', 9.2, 3.4, 11.6, 5.2, 'bathroom'],
  ['bedroom2', 'Bedroom 2', 0, 5.6, 3.8, 9.2, 'bedroom-2'], ['study', 'Study', 0, 0, 3.8, 3.4, 'study'], ['kitchen', 'Kitchen', 5.8, 0, 9.6, 3.4, 'kitchen'],
  ['', '', 8, 3.4, 9.2, 5.2], ['', 'Bath', 0, 3.4, 2.4, 5.6], ['', 'Hall', 2.4, 3.4, 3.8, 5.6], ['', 'Entrance', 3.8, 0, 5.8, 3.4], ['', 'Laundry', 9.6, 0, 11.6, 3.4]];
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
        h('svg', { className: 'dh-walk-plan', viewBox: '-.1 -.1 11.8 11', role: 'group', 'aria-label': 'Floor plan. Choose a room.' }, ROOMS.map(([key, label, a, b, c, d], i) => {
          const x = (a + c) / 2, y = 10.8 - (b + d) / 2, two = c - a < 5 && label.length > 9 ? label.split(/ (?=\S+$)/) : [label], pick = () => setRoom(key);
          return h('g', key ? { key: i, className: 'is-room' + (key === room ? ' is-here' : ''), role: 'button', tabIndex: 0, 'aria-pressed': key === room, 'aria-label': label, onClick: pick,
            onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } } } : { key: i, 'aria-hidden': 'true' },
            h('rect', { x: a, y: 10.8 - d, width: c - a, height: d - b }),
            h('text', { textAnchor: 'middle', fontSize: c - a < 1.5 ? .4 : c - a < 2.1 ? .43 : .5 }, two.map((t, n) => h('tspan', { key: n, x, y: y + .17 + (n - (two.length - 1) / 2) * .58 }, t))));
        })),
        h('a', { href: `${TOUR}#${room}${dark ? '-night' : ''}` }, INTO[room]), h('small', null, 'Pictures © 2026 Ophiola')))));
  }
  return { WalkCard, WalkPart };
}
