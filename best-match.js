/* Which other homes suit this buyer. Each home gets points for how close it is to the home on screen, and more when it
 * also fits the buyer's last search. Nothing is stored or sent: it uses only what is already on the page. */
const num = v => Number(v) > 0 ? Number(v) : 0;
const same = (a, b) => !!a && String(a).trim().toLowerCase() === String(b || '').trim().toLowerCase();
const LARGE = ['villa', 'mansion', 'house'];
const stay = l => l.rentalType === 'short-stay';
/** Rent by the month, whatever period the price is for. A stay by the night is only ever compared with another stay. */
const price = l => num(l.price) / (l.purpose === 'rent' && !stay(l) ? { year: 12, quarter: 3 }[l.billingPeriod] || 1 : 1);
/** 1 for the same number, 0 when one is twice the other or more. */
export const closeness = (a, b) => a && b ? Math.max(0, 2 * Math.min(a, b) / Math.max(a, b) - 1) : 0;
/** A home the buyer could swap for this one: the same kind of deal, in the same money. */
export const comparable = (l, home) => l.reference !== home.reference && l.purpose === home.purpose && stay(l) === stay(home) && (l.currency || 'LKR') === (home.currency || 'LKR');

/** Points out of 100 against the home on screen, and the reasons a buyer can check for themselves. */
export function likeness(l, home) {
  const a = l.location || {}, b = home.location || {}, why = [];
  let points = 0;
  if (same(a.city, b.city)) { points += 35; why.push('Same area'); } else if (same(a.district, b.district)) { points += 20; why.push('Same district'); }
  const near = closeness(price(l), price(home)); points += 25 * near; if (near >= .6) why.push('Similar price');
  if (l.category === home.category) points += 20; else if (LARGE.includes(l.category) && LARGE.includes(home.category)) points += 14;
  if (num(l.bedrooms) && num(l.bedrooms) === num(home.bedrooms)) { points += 12; why.push('Same bedrooms'); } else if (num(l.bedrooms) && Math.abs(num(l.bedrooms) - num(home.bedrooms)) === 1) points += 6;
  points += 5 * closeness(num(l.floorArea), num(home.floorArea));
  if (l.view && l.view === home.view || l.pool && home.pool) points += 3;
  return { points, why };
}
/** The parts of a search, each checked on its own. */
export function searchParts(search) {
  const s = search || {}, parts = [];
  if (s.location) parts.push([3, { location: s.location }]);
  if (s.minPrice || s.maxPrice) parts.push([3, { minPrice: s.minPrice || '', maxPrice: s.maxPrice || '', budgetMode: s.budgetMode }]);
  if (s.category && s.category !== 'all') parts.push([2, { category: s.category }]);
  if (s.bedrooms && s.bedrooms !== 'any') parts.push([2, { bedrooms: s.bedrooms }]);
  return parts;
}
/** The share of the search a home fits, 0 to 1. fits(home, part) is the site's own search on one part. */
export function searchFit(l, search, fits) {
  const parts = searchParts(search), all = parts.reduce((n, [w]) => n + w, 0);
  if (!all || search.purpose && l.purpose !== search.purpose) return 0;
  return parts.reduce((n, [w, part]) => n + (fits(l, { ...part, purpose: l.purpose }) ? w : 0), 0) / all;
}
const best = (rows, limit) => rows.map((r, i) => ({ ...r, i })).sort((a, b) => b.points - a.points || a.i - b.i).slice(0, limit);

/** Up to three homes for the end of a listing page, best first. The buyer’s own search counts for the most. Rent is never offered to someone looking at a sale. */
export function bestMatches(homes, home, { search = null, fits = () => false, limit = 3 } = {}) {
  return best(homes.filter(l => comparable(l, home)).map(l => {
    const { points, why } = likeness(l, home), fit = searchFit(l, search, fits);
    return { l, points: points + 80 * fit, why: (fit === 1 ? ['Fits your search', ...why] : why).slice(0, 2) };
  }), limit).map(({ l, why }) => ({ l, why }));
}
/** When no home fits the whole search: the ones that fit the most of it. */
export function closestHomes(homes, search, fits, limit = 3) {
  return best(homes.map(l => ({ l, points: searchFit(l, search, fits) })).filter(r => r.points > 0), limit).map(r => r.l);
}
