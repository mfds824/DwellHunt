/* "List a property" starts here: a street with four doors, one each for agents, agencies, developers and owners.
 * Pressing a door opens it and shows that person's first steps and where to begin. All pictures are drawn below. */
const rect = (h, x, y, width, height, className, more) => h('rect', { key: x + '-' + y + className, x, y, width, height, className, ...more });
const path = (h, d, className) => h('path', { key: d, d, className });
const grid = (h, xs, ys, w, t) => ys.flatMap(y => xs.map(x => rect(h, x, y, w, t, 'fd-window')));

/* What is behind each door. The doorway is always x 78 to 162 and y 178 to 326. */
const INSIDE = {
  agents: h => [rect(h, 101, 222, 38, 66, 'fd-ink', { rx: 6 }), rect(h, 105, 229, 30, 49, 'fd-paper'), path(h, 'M110 238h20M110 247h14', 'fd-stroke'), h('circle', { key: 'dot', cx: 139, cy: 222, r: 9, className: 'fd-gold' }), path(h, 'M84 296h72v30h-72z', 'fd-wood')],
  agencies: h => [[98, 252], [142, 252], [120, 240]].map(([x, y]) => h('g', { key: x }, h('circle', { cx: x, cy: y, r: 10, className: 'fd-skin' }), path(h, `M${x - 17} 326v-${326 - y - 32}a17 17 0 0 1 34 0v${326 - y - 32}z`, x === 120 ? 'fd-ink' : 'fd-blue'))),
  developers: h => [path(h, 'M84 296h72v30h-72z', 'fd-wood'), rect(h, 105, 214, 30, 82, 'fd-ink'), ...[222, 236, 250, 264, 278].flatMap(y => [110, 123].map(x => rect(h, x, y, 7, 7, 'fd-gold')))],
  owners: h => [path(h, 'M120 178v24M106 216a14 14 0 0 1 28 0z', 'fd-lamp'), rect(h, 88, 272, 64, 30, 'fd-blue', { rx: 7 }), rect(h, 84, 288, 72, 24, 'fd-ink', { rx: 7 }), path(h, 'M90 312v10M150 312v10', 'fd-stroke')],
};
const single = (h, tone) => h('g', { className: 'fd-leaf ' + tone, key: 'leaf' }, rect(h, 78, 178, 84, 148, 'fd-door-face'), rect(h, 88, 190, 64, 52, 'fd-door-panel'), rect(h, 88, 254, 64, 58, 'fd-door-panel'), h('circle', { cx: 151, cy: 248, r: 4, className: 'fd-gold' }));
const pair = (h, tone) => ['is-left', 'is-right'].map((side, i) => h('g', { className: `fd-leaf ${side} ${tone}`, key: side }, rect(h, 78 + i * 42, 178, 42, 148, 'fd-door-face'), rect(h, 83 + i * 42, 186, 32, 126, 'fd-door-panel'), rect(h, i ? 125 : 112, 238, 3, 30, 'fd-gold')));

const FRONT = {
  agents: h => [path(h, 'M22 64h196v266H22z', 'fd-cream'), path(h, 'M14 54h212v12H14z', 'fd-white'), path(h, 'M22 158h196v6H22z', 'fd-white'), grid(h, [42, 102, 162], [84], 36, 56), path(h, 'M70 330V176a50 42 0 0 1 100 0v154z', 'fd-white')],
  agencies: h => [path(h, 'M8 96h224v234H8z', 'fd-sand'), path(h, 'M2 86h236v12H2z', 'fd-ink'), rect(h, 24, 112, 192, 26, 'fd-ink'), path(h, 'M44 125h152', 'fd-sign'), grid(h, [20, 172], [190], 48, 110), ...Array.from({ length: 8 }, (_, i) => path(h, `M${12 + i * 27} 146h27l-0 22a13.500 9 0 0 1-27 0z`, i % 2 ? 'fd-white' : 'fd-gold'))],
  developers: h => [path(h, 'M156 42V4M84 14h118M156 4 96 14M156 4l38 10M92 14v14', 'fd-crane'), path(h, 'M36 40h168v290H36z', 'fd-steel'), grid(h, [48, 86, 124, 162], [52, 74, 96, 118, 140], 28, 13), path(h, 'M60 164h120v10H60z', 'fd-white'), rect(h, 70, 174, 100, 156, 'fd-ink')],
  owners: h => [path(h, 'M172 44h20v50h-20z', 'fd-brick'), path(h, 'M26 126h188v204H26z', 'fd-white'), path(h, 'M120 34 10 132h220z', 'fd-roof'), h('circle', { key: 'round', cx: 120, cy: 100, r: 15, className: 'fd-window' }), grid(h, [36, 176], [196], 30, 48), path(h, 'M70 330V170h100v160z', 'fd-cream'), path(h, 'M184 330v-22h24v22z', 'fd-brick'), path(h, 'M196 308c-14-6-14-22-6-30 2 8 4 12 6 16 2-8 6-14 12-16 4 14-2 26-12 30z', 'fd-leaves')],
};

const PEOPLE = [
  { id: 'agents', name: 'Agent', who: 'I sell or rent homes for others', lead: 'Know which buyer to call first.', note: 'Free for agents now, with no commission on your deals.',
    steps: [['Send your details', 'DwellHunt checks them.'], ['Add your first home', 'Photos, price and a short description.'], ['Get your buyers', 'On Telegram and by email.']] },
  { id: 'agencies', name: 'Agency', who: 'I run a team of agents', lead: 'One page for all your homes and agents.', note: 'Free for agencies now, with no commission on your deals.',
    steps: [['Fill in one form', 'It takes about 5 minutes.'], ['We check it', 'DwellHunt looks at your details.'], ['Your page goes live', 'Buyers call you directly.']] },
  { id: 'developers', name: 'Developer', who: 'I build and sell a project', soon: true, lead: 'Let buyers walk through it before it is built.', note: 'Talk to us early and tell us what you need.',
    steps: [['Tell us about it', 'Floors, home types and prices.'], ['We make the page', 'With your plans and pictures.'], ['Buyers choose a floor', 'The enquiry goes to your sales team.']] },
  { id: 'owners', name: 'Owner', who: 'I own the home', lead: 'Sell your own home, or rent it out.',
    steps: [['Fill in 7 short steps', 'Add your photos and price.'], ['We call you', 'DwellHunt checks you are the owner.'], ['Your home goes live', 'Buyers meet you on video first. Renters contact you directly.']] },
];

export function createStartDoors(React) {
  const h = React.createElement;
  return function StartDoors({ onAgent, onSignIn, onOwner, onAgency, developerChat }) {
    const [at, setAt] = React.useState(0), [going, setGoing] = React.useState(false), doors = React.useRef(null), wait = React.useRef(0), p = PEOPLE[at];
    React.useEffect(() => () => clearTimeout(wait.current), []);
    const enter = open => () => { if (matchMedia('(prefers-reduced-motion: reduce)').matches) return open(); if (going) return; setGoing(true); wait.current = setTimeout(open, 480); };
    const keys = e => {
      const way = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!way) return;
      e.preventDefault(); const next = (at + way + PEOPLE.length) % PEOPLE.length; setAt(next); doors.current.children[next].focus();
    };
    const main = (text, open) => h('button', { type: 'button', className: 'fd-go', onClick: enter(open) }, text);
    // The agency form and sample open over the homepage, so an agency link goes there first.
    const link = (text, href, className = 'dh-line', out) => h('a', { href, className, onClick: href.startsWith('#agency') ? onAgency : undefined, ...(out ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, text);
    const actions = {
      agents: [main('Join as an agent', onAgent), h('button', { type: 'button', className: 'dh-line fd-quiet', onClick: onSignIn }, 'I already have an account')],
      agencies: [link('Register my agency', '#agency=join', 'fd-go'), link('See a sample page', '#agency=sample')],
      developers: [link('Tell us about your project', developerChat, 'fd-go', true), link('See a sample page', './project-sample.html')],
      owners: [main('List my home', onOwner)],
    }[p.id];
    return h('div', { className: 'fd' + (going ? ' is-going' : '') },
      h('div', { className: 'fd-sky' },
        h('div', { className: 'fd-head' }, h('h1', null, 'Which door is yours?'), h('p', null, 'Choose who you are to list a property on DwellHunt.')),
        h('div', { className: 'fd-street', role: 'tablist', 'aria-label': 'Who are you?', onKeyDown: keys, ref: doors }, PEOPLE.map((x, i) =>
          h('button', { key: x.id, id: 'fd-' + x.id, type: 'button', role: 'tab', 'aria-selected': i === at, 'aria-controls': 'fd-panel', tabIndex: i === at ? 0 : -1, className: 'fd-door', onClick: () => setAt(i) },
            h('svg', { viewBox: '0 0 240 330', 'aria-hidden': 'true' }, FRONT[x.id](h), rect(h, 78, 178, 84, 148, 'fd-room'), h('g', { className: 'fd-inside' }, INSIDE[x.id](h)),
              x.id === 'agents' ? single(h, 'is-navy') : x.id === 'owners' ? single(h, 'is-oak') : pair(h, x.id === 'agencies' ? 'is-glass' : 'is-lift')),
            h('span', { className: 'fd-name' }, h('b', null, x.name), h('small', null, x.who)))))),
      h('div', { className: 'fd-ground' },
        h('div', { className: 'fd-panel', id: 'fd-panel', role: 'tabpanel', 'aria-labelledby': 'fd-' + p.id, key: p.id },
          h('div', { className: 'fd-begin' }, h('h2', null, p.lead), h('div', { className: 'fd-do' }, ...actions), (p.soon || p.note) && h('p', null, p.soon && h('b', { className: 'fd-soon' }, 'Coming soon'), p.note)),
          h('ol', null, p.steps.map(([title, text]) => h('li', { key: title }, h('strong', null, title), h('span', null, text)))))));
  };
}
