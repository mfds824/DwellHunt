/* The first homes on the live list are examples, kept to show how DwellHunt works. They are marked "Sample" everywhere,
 * are never called verified, and carry made-up building names. Their form still works, so the whole path can be shown.
 * Take a reference out of DEMO_HOMES when that home is no longer on the site. A new listing is real unless it is named here. */
const DEMO_HOMES = { 'OL-2611-0005': 'Silver Fern Court', 'OL-2611-0007': 'Cloud Hill Court', 'OL-2612-0001': 'Amber Sky Court' };
const DEMO_AGENTS = ['AG-2611-0001', 'AG-2612-0002'], DEMO_AGENCIES = ['AC-0001'];
const has = Object.prototype.hasOwnProperty;
export const isDemoHome = l => !!l && has.call(DEMO_HOMES, l.reference);
/** An example of either kind: a made-up home from sample-homes.js, or one of the homes above. */
export const isExample = l => !!l && (l.sample === true || isDemoHome(l));
export const isDemoAgent = id => DEMO_AGENTS.includes(id);
export const isDemoAgency = id => DEMO_AGENCIES.includes(id);
/** The same home without real names in it: no real building, no real places nearby, and no claim that it was checked. */
export function asExample(l) {
  if (!isDemoHome(l)) return l;
  return { ...l, checked: false, nearby: [], location: { ...l.location, building: DEMO_HOMES[l.reference], address: '' },
    description: String(l.description || '').replace(', offered for rent by its owner and verified by DwellHunt', '') };
}
