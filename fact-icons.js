// Line icons for the listing page's facts, building facilities, features and included bills (approved list, 19 Dec 2026).
// Drawn here so they always load; 24×24, navy stroke via currentColor. Decorative only: the word beside each says what it is.
const P = {
  waves: 'M2 8c2 0 2-1.5 4-1.5S8 8 10 8s2-1.5 4-1.5S16 8 18 8s2-1.5 4-1.5M2 13c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5M2 18c2 0 2-1.5 4-1.5s2 1.5 4 1.5 2-1.5 4-1.5 2 1.5 4 1.5 2-1.5 4-1.5',
  dumbbell: 'M6 7v10M3 9v6M18 7v10M21 9v6M6 12h12',
  sofa: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M2 13a2 2 0 0 1 4 0v2h12v-2a2 2 0 0 1 4 0v4H2zM5 17v2M19 17v2',
  swing: 'M3 21L7 3h10l4 18M9.5 3v10M14.5 3v10M8 13h8',
  car: 'M5 16v-5l2-5h10l2 5v5M3 16h18v2H3zM7 18v2M17 18v2M5 11h14M7.5 13.5h.01M16.5 13.5h.01',
  shield: 'M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z',
  battery: 'M3 8h15v8H3zM21 11v2M6 11v2M9 11v2',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  snowflake: 'M12 2v20M4 7l16 10M20 7L4 17M9 4l3 2 3-2M9 20l3-2 3 2',
  drop: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z',
  lift: 'M4 3h16v18H4zM9 10l3-3 3 3M9 14l3 3 3-3',
  wheelchair: 'M11 3.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3zM11 8v5h5l2 5M11 10.5h4M8 10.5A5 5 0 1 0 15.5 17',
  wifi: 'M2 9a15 15 0 0 1 20 0M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01',
  bed: 'M3 19V6M3 14h18M21 19v-5a3 3 0 0 0-3-3h-8v3M6.5 11.5h.01',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  flame: 'M12 22a6 6 0 0 0 6-6c0-4-3-6-4-10-2 2-3 4-3 6-1-1-2-2-2-3-2 2-3 4-3 7a6 6 0 0 0 6 6z',
  sparkles: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  bath: 'M4 12h17v3a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM6 12V5a2 2 0 0 1 3.5-1.3M7 19l-1 2M17 19l1 2',
  ruler: 'M4 4h16v16H4zM4 9h3M4 14h3M9 4v3M14 4v3',
  map: 'M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  armchair: 'M6 10V7a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v3M4 12a2 2 0 0 1 4 0v2h8v-2a2 2 0 0 1 4 0v5H4zM6 17v2M18 17v2',
  balcony: 'M7 3h10v9H7zM12 3v9M3 13h18M5 13v8M9.5 13v8M14.5 13v8M19 13v8M3 21h18',
  eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.8l6.1-.9z',
  building: 'M5 21V4h10v17M15 9h4v12M3 21h18M8 7h1M11 7h1M8 11h1M11 11h1M8 15h1M11 15h1',
  layers: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5',
  cap: 'M12 5L2 10l10 5 10-5zM6 12.2V17c3.5 2.6 8.5 2.6 12 0v-4.8M22 10v5',
  bag: 'M5 8h14l1 13H4zM8.5 8V7a3.5 3.5 0 0 1 7 0v1',
  cart: 'M2 4h3l2.6 11h11L21 7H6M9 18.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6zM17 18.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6z',
  hospital: 'M4 21V5h16v16M2 21h20M12 8v6M9 11h6M9.5 21v-3.5h5V21',
  train: 'M7 3h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 11h14M8.5 14h.01M15.5 14h.01M8 17l-2 4M16 17l2 4',
  tree: 'M12 22v-6M12 3a5 5 0 0 0-5 5 4 4 0 0 0-1 7.5h12A4 4 0 0 0 17 8a5 5 0 0 0-5-5z',
  film: 'M3 5h18v14H3zM8 5v14M16 5v14M3 9.7h5M3 14.3h5M16 9.7h5M16 14.3h5',
  cup: 'M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v3M12.5 3v3',
  book: 'M12 6c-2.5-1.7-5.5-2-9-2v14c3.5 0 6.5.3 9 2 2.5-1.7 5.5-2 9-2V4c-3.5 0-6.5.3-9 2zM12 6v14',
  paw: 'M12 12c-3 0-5.5 3-5.5 5.2 0 3.6 3.5 1.8 5.5 1.8s5.5 1.8 5.5-1.8C17.5 15 15 12 12 12zM5 10v1.5M9 5.5V8M15 5.5V8M19 10v1.5',
  lotus: 'M12 5c2.5 2.5 3.5 5.5 3.5 8s-1.5 5-3.5 6c-2-1-3.5-3.5-3.5-6S9.5 7.5 12 5zM8.6 10.5C7 9.3 5.3 8.9 4 9c.2 4.5 3 9 8 10 5-1 7.8-5.5 8-10-1.3-.1-3 .3-4.6 1.5',
  steam: 'M7 4c-2 2.5 2 4 0 7M12 4c-2 2.5 2 4 0 7M17 4c-2 2.5 2 4 0 7M4 15h16M5 15l1 5h12l1-5',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  ball: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM5.6 5.6c4 3.6 4 9.2 0 12.8M18.4 5.6c-4 3.6-4 9.2 0 12.8',
  fork: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7M17 14c-2.5 0-3-2-3-5 0-3.5 1.5-6 3-6z',
  bell: 'M4 17a8 8 0 0 1 16 0zM3 20h18M12 9V6M10 6h4',
  hanger: 'M12 8V6.500a2 2 0 1 0-2-2M12 8l9 7a1.200 1.200 0 0 1-.7 2.100H3.700A1.200 1.200 0 0 1 3 15z',
  washer: 'M5 3h14v18H5zM5 7h14M8 5h.01M12 9.500a4.200 4.200 0 1 0 0 8.400 4.200 4.200 0 0 0 0-8.400z',
  tiles: 'M4 4h16v16H4zM12 4v16M4 12h16',
  fan: 'M12 10.300a1.700 1.700 0 1 0 0 3.400 1.700 1.700 0 0 0 0-3.400zM11.300 10.400C9 7.500 9.500 3 12.500 3s3 4.500.3 7.400M13.600 12.500c3.700-.6 7.300 2 5.800 4.700s-5.500.500-6.700-3.300M10.900 13.300C9.700 17 6 19.800 4.500 17.200s2.200-5.100 5.900-4.500',
  lamp: 'M12 2v4M5 14a7 7 0 0 1 14 0zM10 17a2 2 0 0 0 4 0',
  door: 'M6 21V3h12v18M3 21h18M14.500 12h.01',
  box: 'M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10',
  key: 'M8 11a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 12.300L20 4M17 6.800l2.500 2.500M14.300 9.300l2 2',
  window: 'M5 3h14v18H5zM12 3v18M5 12h14',
  stairs: 'M3 20h4v-4h4v-4h4V8h4V4h2',
  tv: 'M3 5h18v12H3zM8 21h8M12 17v4',
  oillamp: 'M4 14h16a8 6 0 0 1-16 0zM12 3c2 2.500 2.600 4 2.600 5.400a2.600 2.600 0 0 1-5.200 0C9.400 7 10 5.500 12 3z',
  fence: 'M4 21V8l2-3 2 3v13M10 21V8l2-3 2 3v13M16 21V8l2-3 2 3v13M2 12h20M2 17h20',
  leaf: 'M5 19C4 10 9 4 20 4c0 11-6 16-15 15zM5 19l8-8',
  glass: 'M7 3h10l-.6 5.5a4.4 4.4 0 0 1-8.8 0zM12 13v7M8.5 20.5h7M7.4 7h9.2',
};
const key = text => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Fact row label → icon. */
const ROWS = { bedrooms: 'bed', bathrooms: 'bath', 'floor area': 'ruler', 'land area': 'map', furnishing: 'armchair', balcony: 'balcony',
  view: 'eye', condition: 'star', type: 'building', floor: 'layers', parking: 'car', garden: 'tree', 'private pool': 'waves' };
/** Facility, feature and included-bill words → icon (matched without case or punctuation). */
const ITEMS = { 'shared pool': 'waves', gym: 'dumbbell', 'residents lounge': 'sofa', 'children s play area': 'swing', 'childrens play area': 'swing',
  'visitor parking': 'car', '24 hour security': 'shield', 'backup power': 'battery', 'solar power': 'sun', 'air conditioning': 'snowflake',
  'hot water': 'drop', 'lift access': 'lift', 'wheelchair access': 'wheelchair', 'internet connection': 'wifi', 'servant maid room': 'bed', 'staff maid room': 'bed',
  water: 'drop', electricity: 'bolt', internet: 'wifi', gas: 'flame', cleaning: 'sparkles', cook: 'flame' };
/** A seller's own feature ("Cocktail bar") → icon, from the first words that fit. Nothing fits: '' (the page shows a tick). */
const WORDS = [[/pool table|snooker|billiard|tennis|badminton|basketball|squash|cricket|\bcourt\b/, 'ball'], [/wine|cocktail|\b(mini ?)?bar\b|cellar/, 'glass'], [/bbq|barbec|fire ?(place|pit)/, 'flame'],
  [/sauna|steam/, 'steam'], [/\bspa\b|massage|ayurved/, 'lotus'], [/pool|jacuzzi|hot tub|beach|\bsea\b|ocean|\blake\b|river|pond|fountain|waterfall/, 'waves'], [/bath/, 'bath'],
  [/cinema|theat|movie/, 'film'], [/\bgym\b|fitness|yoga/, 'dumbbell'], [/library|\bstudy\b|office|\bbooks?\b/, 'book'], [/charg(er|ing)/, 'plug'], [/solar/, 'sun'], [/generator|inverter|battery/, 'battery'],
  [/cctv|camera|security|guard|alarm|gated|\bsafe\b/, 'shield'], [/\bgates?\b|fence|boundary|\bwalls?\b/, 'fence'], [/shrine|prayer|pooja|puja|worship|meditation/, 'oillamp'], [/terrace|balcon|\bdeck\b|verandah?|roof ?top/, 'balcony'], [/garden|\btrees?\b|lawn|courtyard/, 'tree'], [/kitchen|pantry|dining|oven/, 'fork'], [/coffee|\btea\b/, 'cup'],
  [/garage|parking|car ?port/, 'car'], [/\blift\b|elevator/, 'lift'], [/wi ?fi|fib(re|er)|internet|smart home/, 'wifi'], [/air ?con|\ba c\b/, 'snowflake'], [/water|\bwell\b/, 'drop'], [/\bpets?\b|\bdogs?\b/, 'paw'],
  [/play|children|\bkids\b/, 'swing'], [/bedroom|maid|staff|guest|driver/, 'bed'], [/lounge|living|family room/, 'sofa'], [/\bviews?\b/, 'eye'], [/intercom|door ?bell/, 'bell'],
  [/wardrobe|closet|dressing/, 'hanger'], [/laundry|washing|dryer/, 'washer'], [/\bfans?\b/, 'fan'], [/chandelier|lighting|\blights?\b|\blamps?\b/, 'lamp'], [/\btv\b|television|satellite/, 'tv'], [/\block(s|ers?)?\b|keyless/, 'key'],
  [/store ?room|storage|storeroom|warehouse|attic/, 'box'], [/stair/, 'stairs'], [/marble|\btiles?\b|tiled|granite|terrazzo|titanium|parquet|(wood|wooden|timber) floor/, 'tiles'], [/windows?\b|skylight|glass/, 'window'],
  [/entrance|\bdoors?\b/, 'door'], [/organic|compost|\beco\b|\bherbs?\b|plants?\b/, 'leaf'], [/ramp|elder/, 'wheelchair'], [/expressway|highway|main road/, 'map'], [/furnished|furniture/, 'armchair']];
export const rowIconName = label => ROWS[key(label)] || '';
export const itemIconName = word => ITEMS[key(word)] || (WORDS.find(([words]) => words.test(key(word))) || [])[1] || '';
/** The icon as a React element, or a blank of the same size when there is none (keeps the words lined up). */
export function factIcon(h, name) {
  if (!P[name]) return h('span', { className: 'dh-fact-icon is-blank', 'aria-hidden': 'true' });
  return h('svg', { className: 'dh-fact-icon', viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8,
    strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true', focusable: 'false' }, h('path', { d: P[name] }));
}
