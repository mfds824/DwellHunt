/* Links to and from a registered agency's page ("#agency=AC-0001"), and loading that page's public details.
 * An agent carries an agencyId only when DwellHunt linked them to the agency; a name they typed never makes a link. */
export const isAgencyId = id => /^AC-\d{4}$/.test(String(id || ''));
export function agencyFromHash(hash) {
  let text = ''; try { text = decodeURIComponent(String(hash || '')); } catch { return ''; }
  const m = /^#agency=(AC-\d{4}|sample|join)$/.exec(text);
  return m ? m[1] : '';
}
/** The sample page's photos. Real agencies' photos never come from here. */
export const isSamplePhoto = url => /^https:\/\/images\.unsplash\.com\/photo-[\w-]+$/.test(String(url || ''));
const base = () => String((window.DWELLHUNT_VIEWING || {}).agentApiUrl || '').replace(/\/agents\/?$/, '/agencies');
/** One registered agency, null when there is no such page, or undefined when DwellHunt could not be reached. */
export async function loadAgency(id, fetchImpl = fetch, pause = ms => new Promise(r => setTimeout(r, ms))) {
  if (id === 'sample') { try { const m = await import('./agency-sample.js?v=20261228-ag12'); return { ...m.sampleAgency(), note: m.sampleNote }; } catch { return undefined; } }
  if (!isAgencyId(id) || !/\/agencies$/.test(base())) return null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await pause(1000 * attempt);
    try {
      const r = await fetchImpl(base() + '/public/one?id=' + encodeURIComponent(id), { headers: { Accept: 'application/json' } });
      if (r.ok) { const b = await r.json(); return b && b.ok && b.agency ? b.agency : null; }
      if (r.status === 404) return null;
    } catch { /* offline for a moment */ }
  }
  return undefined;
}

/* The way back. Each step remembers the exact page it belongs to, so an old step can never send a visitor somewhere odd. */
let entered = null, left = null, ask = '', place = null;
/** Remembers how far down the agency's page a visitor was, so coming back from a home (with our button or the phone's) does not start at the top. */
export function keepPlace(id, spot) { place = spot ? { id, ...spot } : null; }
export const placeOn = id => place && place.id === id ? place : null;
/** Opens an agency's page from a listing or an agent's profile. */
export function openAgency(id) { place = null; entered = { id, hash: location.hash }; location.hash = 'agency=' + id; }
/** The page the visitor opened this agency from, or ''. */
export const agencyOpenedFrom = id => entered && entered.id === id ? entered.hash : '';
/** Opens a home or an agent from the agency's page; "question" goes straight to the enquiry form. */
export function leaveAgency(id, hash, question = false) { left = { id, hash: '#' + hash }; ask = question ? '#' + hash : ''; location.hash = hash; }
/** Closing a home or profile that was opened from an agency goes back to that agency. True when it did. */
export function backToAgency() {
  const step = left; left = null;
  if (!step || step.hash !== location.hash) return false;
  location.hash = 'agency=' + step.id;
  return true;
}
/** True once, when the home now opening should show its enquiry form. */
export function takeQuestion() { const yes = !!ask && ask === location.hash; ask = ''; return yes; }
