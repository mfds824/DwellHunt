/* Split tests in the browser (Apps Script Experiments.gs switches them on and off).
 * The version comes from a random ID kept only in this browser and the test's name, so the same visitor always sees the
 * same version. The ID is made only while a test runs and is never sent. No test, no storage or any problem = version A. */
const VISITOR_KEY = 'dwellhunt_visitor', TEST_KEY = 'dwellhunt_test', SEEN_KEY = 'dwellhunt_seen_';

/** 0 to 9999 from the visitor and the test's name: evenly spread, and unrelated between tests. */
export function bucket(visitor, key) {
  let n = 0x811c9dc5;
  for (const c of key + '|' + visitor) n = Math.imul(n ^ c.charCodeAt(0), 0x01000193);
  n = Math.imul(n ^ (n >>> 16), 0x85ebca6b); n = Math.imul(n ^ (n >>> 13), 0xc2b2ae35);
  return ((n ^ (n >>> 16)) >>> 0) % 10000;
}
export const variantOf = (visitor, test) => bucket(visitor, test.key) < test.split * 100 ? 'B' : 'A';
export function cleanExperiment(x) {
  return x && typeof x.key === 'string' && /^[a-z0-9-]{1,40}$/.test(x.key) && x.split > 0 && x.split < 100 ? { key: x.key, split: Number(x.split) } : null;
}

const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
export function createExperiments({ storage, send }) {
  let running = null;
  const isTest = () => { try { return storage().getItem(TEST_KEY) === '1'; } catch { return false; } };
  return {
    isTest,
    /** "?dhtest=1" marks this browser as ours, so its visits and enquiries stay out of the results; "?dhtest=0" undoes it. */
    markTest(search) {
      const value = new URLSearchParams(search).get('dhtest');
      try { if (value === '1') storage().setItem(TEST_KEY, '1'); else if (value === '0') storage().removeItem(TEST_KEY); } catch { /* no storage */ }
    },
    set(test) { running = cleanExperiment(test); },
    /** { key, variant } when this test is running, else null (show version A, count nothing). */
    get(key) {
      if (!running || running.key !== key) return null;
      try {
        const s = storage();
        let id = s.getItem(VISITOR_KEY);
        if (!/^[a-f0-9]{32}$/.test(id || '')) { id = newId(); s.setItem(VISITOR_KEY, id); if (s.getItem(VISITOR_KEY) !== id) return null; }
        return { key, variant: variantOf(id, running) };
      } catch { return null; }
    },
    /** Counts this visitor once per test, when the part being tested is really on screen. */
    seen(choice) {
      if (!choice) return;
      try { const s = storage(); if (s.getItem(SEEN_KEY + choice.key)) return; s.setItem(SEEN_KEY + choice.key, choice.variant); } catch { return; }
      if (!isTest()) send({ key: choice.key, variant: choice.variant });
    },
  };
}

const viewUrl = () => String((window.DWELLHUNT_VIEWING || {}).leadUrl || '').replace(/\/leads$/, '/experiment-view');
export const experiments = createExperiments({
  storage: () => window.localStorage,
  send: body => { fetch(viewUrl(), { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, credentials: 'omit', keepalive: true, body: JSON.stringify(body) }).catch(() => { /* never disturbs the form */ }); },
});
if (typeof window !== 'undefined' && window.location) experiments.markTest(window.location.search);

/** Calls back once when at least half of the element is on screen; returns a function that stops watching. */
export function whenSeen(element, done) {
  if (!element) return () => {};
  if (typeof IntersectionObserver !== 'function') { done(); return () => {}; }
  const watch = new IntersectionObserver(list => { if (list.some(e => e.isIntersecting)) { watch.disconnect(); done(); } }, { threshold: 0.5 });
  watch.observe(element);
  return () => watch.disconnect();
}
