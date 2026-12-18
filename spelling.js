// "Did you mean…?" for words owners and agents often misspell in listings (18 Dec 2026).
// It only suggests: nothing changes until the lister taps "Use this". Building and place names are often spelled on
// purpose, so a word is suggested only when it is one or two letters away from a property word we know, starts with
// the same letter, and is not itself a common correct word.

/** Correct property words (any case). Plurals are listed so "Apartments" is not "corrected" to "Apartment". */
const WORDS = `residencies residency residences residence residential apartment apartments condominium condominiums condo tower towers
heights gardens garden villa villas mansion mansions penthouse duplex studio annexe bedroom bedrooms bathroom bathrooms
furnished unfurnished semi-furnished balcony balconies kitchen kitchens pantry parking swimming gymnasium security
generator elevator elevators spacious luxury luxurious modern beautiful available immediately negotiable property
properties terrace rooftop facilities amenities maintenance electricity separate entrance attached storage servant
servants laundry wardrobe wardrobes ceiling flooring tiled marble panoramic overlooking walking distance supermarket
hospital schools international convenient peaceful residents lounge children visitors covered reserved premium
exclusive vacant renovated brand-new excellent condition neighbourhood neighborhood commercial office offices
colombo rajagiriya battaramulla nugegoda dehiwala wellawatte wellawatta bambalapitiya kollupitiya kirulapana havelock
kotte nawala thalawathugoda malabe lavinia kandy galle negombo moratuwa maharagama kiribathgoda wattala borella
narahenpita kohuwala pelawatte athurugiriya kaduwela ratmalana panadura badulla kurunegala anuradhapura jaffna
trincomalee matara hambantota kalutara gampaha ja-ela kelaniya kottawa pannipitiya boralesgamuwa piliyandala
mirihana nugegoda cinnamon mutwal kotahena dematagoda maradana slave island`.split(/\s+/);

/** Correct words that sit one letter from a property word ("height" is not a misspelt "heights"). */
const COMMON = `height weights weight power powers tower's warden harden harder garden's modem specious villain villainy
condor condone studios security's parting parking's marbles kitchener balance balcony's resident residents' president
presidents residue residues apartheid elevation elevated generate generated generation separated separately entrances
storage's ceiling's reserve reserves premiums premier properly proper officer officers offices' covers coverage
schools' hospitality hospitals visitor visited luxury's spaces spacing mansions' terraced terraces gardener gardeners
gardening penthouses duplexes beautifully conditions conditional annexes unfinished exclusion exclusively distances
immediate furnishing furnishings furniture facility amenity maintained maintaining ceilings negotiate negotiated
negotiation availability modernised modernized renovation renovations residing residual securities generators general
generally generous heighten heightened kitchenette laundries rooftops parked parkway covering officials condos studious
studied luxuriously conveniently peacefully spaciousness commercially kirulapone dehiwela battaramula`.split(/\s+/);

const KNOWN = new Set([...WORDS, ...COMMON].map(w => w.toLowerCase()));

/** Damerau-Levenshtein distance (swapped neighbours count as one change), stopping early once past max. */
function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = [], prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      row[j] = v; best = Math.min(best, v);
    }
    if (best > max) return max + 1;
    prev2.splice(0, prev2.length, ...prev); prev.splice(0, prev.length, ...row);
  }
  return prev[b.length];
}

/** Keeps the lister's capitals: "RESEDENCIES" → "RESIDENCIES", "Resedencies" → "Residencies". */
function matchCase(original, word) {
  if (original === original.toUpperCase() && original.length > 1) return word.toUpperCase();
  if (original[0] === original[0].toUpperCase()) return word[0].toUpperCase() + word.slice(1);
  return word;
}

/** The closest property word for one misspelt word, or ''. */
export function suggestWord(word) {
  const w = String(word || '').toLowerCase();
  if (w.length < 6 || KNOWN.has(w) || /[^a-z-]/.test(w)) return '';
  const max = w.length >= 9 ? 2 : 1;
  let best = '', bestD = max + 1;
  for (const k of WORDS) {
    if (k[0] !== w[0]) continue;
    const d = distance(w, k, max);
    if (d < bestD) { best = k; bestD = d; }
  }
  return best && bestD <= max ? matchCase(String(word), best) : '';
}

/** Every suggested fix in a piece of text, each word once: [{ from, to }]. */
export function spellingFixes(text) {
  const seen = new Set(), fixes = [];
  for (const m of String(text || '').matchAll(/[A-Za-z][A-Za-z-]*/g)) {
    const from = m[0];
    if (seen.has(from)) continue;
    seen.add(from);
    const to = suggestWord(from);
    if (to && to !== from) fixes.push({ from, to });
  }
  return fixes;
}

/** The text with the suggested fixes applied (whole words only). */
export function applySpellingFixes(text, fixes) {
  return fixes.reduce((out, { from, to }) => out.replace(new RegExp(`(^|[^A-Za-z-])${from.replace(/[-]/g, '\\-')}(?![A-Za-z-])`, 'g'), `$1${to}`), String(text || ''));
}
