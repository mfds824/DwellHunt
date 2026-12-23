/* Split tests of the enquiry form: some visitors see version A (today's form), others version B, one test at a time.
 *
 * ON AND OFF. Script Property EXPERIMENT_ON holds the one running test: "key firstDay lastDay", for example
 *   view-question 2027-02-01 2027-04-30
 * Add the word "paused" at the end, or empty the property, to stop it: every new page load then gets version A. No publishing
 * is needed (the website's listing feed is kept for up to 2 minutes). Only one test fits, so two tests can never mix.
 *
 * PRIVACY. The browser picks the version from a random ID that never leaves it (experiments.js). DwellHunt receives only
 * "someone saw version B" (a daily count) and, on an enquiry, the version its sender saw.
 *
 * DECIDING. The number of enquiries is fixed before a test starts. Until that many are in and each is 28 days old, the
 * report names no winner. After that the same enquiries are always used, so looking often cannot change the answer.
 * A split test never changes the lead score. */
var DH_EXPERIMENTS = {
  'view-question': {
    name: 'Viewing question', description: 'On agents\' listings: the tick box "I would like to view this home", or a clear question with two answers.',
    factor: 'Asks to view (+30)', variants: { A: 'Tick box (now)', B: 'Clear question' },
    split: 50,                     // percent of visitors who see B
    baseline: 0.20, target: 0.30,  // the smallest change worth finding: viewings from 20% to 30% of enquiries
    minDays: 7,
  },
};
var DH_EXP_SHEET = 'DwellHunt_Experiment_Views';
var DH_EXP_COLUMNS = ['Day', 'Experiment', 'Version', 'Visitors'];

/** The plan in EXPERIMENT_ON, with its status, or null when it is empty or not understood. */
function dhExperimentPlan_() {
  const m = /^([a-z0-9-]{1,40})\s+(\d{4}-\d{2}-\d{2})\s+(\d{4}-\d{2}-\d{2})(\s+paused)?$/.exec(String(cfg('EXPERIMENT_ON', '')).trim());
  if (!m || !Object.prototype.hasOwnProperty.call(DH_EXPERIMENTS, m[1])) return null;
  const today = Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyyy-MM-dd');
  return { key: m[1], start: m[2], end: m[3], status: m[4] ? 'paused' : today < m[2] ? 'draft' : today > m[3] ? 'concluded' : 'running' };
}
/** What the website needs: { key, split } while a test runs, else null. Any problem means null, so everyone gets version A. */
function dhExperimentNow_() {
  try { const p = dhExperimentPlan_(); return p && p.status === 'running' ? { key: p.key, split: DH_EXPERIMENTS[p.key].split } : null; }
  catch (e) { return null; }
}
/** "key:version" for a claim sent by the browser, or '' unless that test is running and has that version. */
function dhExperimentTag_(claim) {
  const on = dhExperimentNow_(), c = claim && typeof claim === 'object' ? claim : {};
  return on && c.key === on.key && (c.variant === 'A' || c.variant === 'B') ? on.key + ':' + c.variant : '';
}
/** Gateway action "experiment_view": one more visitor saw this version. The browser sends it once per visitor and test. */
function dhExperimentView_(p) {
  const tag = dhExperimentTag_(p);
  if (!tag || (p && p.test === true)) return { httpStatus: 200, status: 'ignored' };
  const s = sheet(DH_EXP_SHEET, DH_EXP_COLUMNS), day = Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyyy-MM-dd'), part = tag.split(':');
  const rows = dhExperimentViews_(s), at = rows.findIndex(r => r.day === day && r.key === part[0] && r.variant === part[1]);
  if (at < 0) s.appendRow(["'" + day, part[0], part[1], 1]);
  else s.getRange(at + 2, 4).setValue(rows[at].visitors + 1);
  return { httpStatus: 200, status: 'counted' };
}
function dhExperimentViews_(s) {
  return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, DH_EXP_COLUMNS.length).getDisplayValues()
    .map(r => ({ day: String(r[0]).replace(/^'/, ''), key: r[1], variant: r[2], visitors: Number(r[3]) || 0 })) : [];
}

/* ---- The sums ---- */
/** Two-sided p-value of a z score (Abramowitz & Stegun 26.2.17, error below 1e-7). */
function dhExpP_(z) {
  const x = Math.abs(z), t = 1 / (1 + 0.2316419 * x);
  const tail = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * t * (0.319381530 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return Math.min(1, 2 * tail);
}
/** Two-proportion z-test of B (b of nb) against A (a of na), with a 95% interval for the difference. null without data. */
function dhExpCompare_(a, na, b, nb) {
  if (!na || !nb) return null;
  const pa = a / na, pb = b / nb, pool = (a + b) / (na + nb), diff = pb - pa;
  const se0 = Math.sqrt(pool * (1 - pool) * (1 / na + 1 / nb)), se = Math.sqrt(pa * (1 - pa) / na + pb * (1 - pb) / nb);
  const z = se0 ? diff / se0 : 0;
  return { pa, pb, diff, lift: pa ? diff / pa : null, z, p: dhExpP_(z), low: diff - 1.959964 * se, high: diff + 1.959964 * se };
}
/** Enquiries needed in each version to find a change from p1 to p2 (95% confidence, 80% power). */
function dhExpSize_(p1, p2) {
  const m = (p1 + p2) / 2;
  return Math.ceil(Math.pow(1.959964 * Math.sqrt(2 * m * (1 - m)) + 0.841621 * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2)), 2) / Math.pow(p2 - p1, 2));
}

/** Everything the report says about one test. rows = leads sheet rows; views = dhExperimentViews_; at = now in ms. */
function dhExperimentResult_(key, rows, views, at) {
  const x = DH_EXPERIMENTS[key], col = dhLeadCol_, day = 86400000, need = dhExpSize_(x.baseline, x.target);
  const tagged = rows.filter(r => r[col('Experiment')].indexOf(key + ':') === 0 && !dhLeadIsTest_(r))
    .map(r => ({ r, v: r[col('Experiment')].slice(key.length + 1), t: Date.parse(r[col('Date')]) })).sort((a, b) => a.t - b.t);
  // One person counts once, with their first enquiry, however many they send.
  const seen = {}, people = { A: [], B: [] }, spam = { A: 0, B: 0 };
  tagged.forEach(e => {
    if (!people[e.v]) return;
    if (e.r[col('Lead Status')] === 'spam') { spam[e.v]++; return; }
    const ids = [e.r[col('Email')].toLowerCase(), dhLeadPhoneKey_(e.r[col('Phone')])].filter(Boolean);
    if (ids.some(id => seen[id])) return;
    ids.forEach(id => { seen[id] = true; });
    people[e.v].push(e);
  });
  const firstDay = views.filter(v => v.key === key).map(v => v.day).sort()[0];
  const start = firstDay ? Date.parse(firstDay + 'T00:00:00+05:30') : tagged.length ? tagged[0].t : at;
  const full = people.A.length >= need && people.B.length >= need;
  // The cut-off is fixed by the plan, not by when someone looks.
  const cut = full ? Math.max(people.A[need - 1].t, people.B[need - 1].t, start + x.minDays * day) : Infinity;
  const ready = full && at >= cut + DH_LEAD_SUCCESS_DAYS * day;
  const cutDay = cut === Infinity ? '9999-12-31' : new Date(cut + 330 * 60000).toISOString().slice(0, 10);
  const arm = v => {
    const list = people[v].filter(e => e.t <= cut), old = list.filter(e => at - e.t >= DH_LEAD_SUCCESS_DAYS * day), count = f => list.filter(f).length;
    const waits = list.map(e => Date.parse(e.r[col('Status Updated At')]) - e.t).filter(ms => ms >= 0).sort((a, b) => a - b);
    return { visitors: views.filter(w => w.key === key && w.variant === v && w.day <= cutDay).reduce((n, w) => n + w.visitors, 0),
      enquiries: list.length, old: old.length, won: old.filter(e => dhLeadSuccess_(e.r)).length, spam: spam[v],
      hot: count(e => e.r[col('Ai lead priority')] === 'HOT'), replied: waits.length, replyHours: waits.length ? waits[Math.floor((waits.length - 1) / 2)] / 3600000 : null };
  };
  const A = arm('A'), B = arm('B'), share = x.split / 100, seenBy = A.visitors + B.visitors;
  const main = dhExpCompare_(A.won, A.old, B.won, B.old);
  const submit = dhExpCompare_(A.enquiries, A.visitors, B.enquiries, B.visitors), perVisitor = dhExpCompare_(A.won, A.visitors, B.won, B.visitors);
  const spamRate = dhExpCompare_(A.spam, A.spam + A.enquiries, B.spam, B.spam + B.enquiries);
  // A split far from the plan (p below 0.001) means visitors were lost or counted wrongly, so no result can be trusted.
  const uneven = seenBy >= 100 && Math.abs(B.visitors - seenBy * share) / Math.sqrt(seenBy * share * (1 - share)) > 3.29;
  const worse = c => !!c && c.p < 0.05 && c.diff < 0, harm = worse(submit) || worse(perVisitor) || (!!spamRate && spamRate.p < 0.05 && spamRate.diff > 0);
  const verdict = uneven ? 'uneven' : !ready ? 'early' : main.p < 0.05 && main.diff < 0 ? 'keep' : main.p >= 0.05 ? 'same' : harm ? 'harm' : 'ship';
  return { key, need, ready, verdict, A, B, main, submit, perVisitor };
}

function dhExperimentText_(res) {
  const x = DH_EXPERIMENTS[res.key], h = dhLeadHtml_, pc = n => (Math.round(n * 1000) / 10) + '%', of = (a, b) => b ? pc(a / b) + ' (' + a + ' of ' + b + ')' : 'none yet';
  const arm = (v, a) => '<b>' + v + ': ' + h(x.variants[v]) + '</b>\n• Visitors: ' + a.visitors + '\n• Sent an enquiry: ' + of(a.enquiries, a.visitors) +
    '\n• Viewing or deal in ' + DH_LEAD_SUCCESS_DAYS + ' days: ' + of(a.won, a.old) + '\n• HOT: ' + of(a.hot, a.enquiries) + ' · Agent answered: ' + of(a.replied, a.enquiries) +
    (a.replyHours === null ? '' : ', usually in ' + Math.round(a.replyHours * 10) / 10 + ' h') + ' · Spam: ' + a.spam;
  const m = res.main, signed = n => (n > 0 ? '+' : '') + Math.round(n * 1000) / 10;
  const least = Math.min(res.A.enquiries, res.B.enquiries);
  const say = {
    uneven: '⚠️ Visitors are not split as planned. Pause the test and find out why; do not use these results.',
    early: '⏳ Too early to decide. ' + (least < res.need ? 'Each version needs ' + res.need + ' enquiries; the smaller one has ' + least + '.' : 'Enough enquiries are in; waiting until each is ' + DH_LEAD_SUCCESS_DAYS + ' days old.') + ' Do not pick a winner yet.',
    same: '➖ No clear difference. Keep A.', keep: '🅰️ B did worse. Keep A.',
    harm: '⚠️ B\'s enquiries led to more viewings, but fewer people enquired or spam rose. Keep A.',
    ship: '✅ B did better. Use B for everyone.' }[res.verdict];
  return ['🧪 <b>Split test: ' + h(x.name) + '</b>', arm('A', res.A), arm('B', res.B),
    res.ready && m ? 'Difference in viewings: ' + signed(m.diff) + ' points (95% range ' + signed(m.low) + ' to ' + signed(m.high) + '), ' + (m.lift === null ? '' : 'relative ' + signed(m.lift) + '%, ') + 'p = ' + (m.p < 0.001 ? 'under 0.001' : m.p.toFixed(3)) : null,
    say, res.ready ? 'Lead score: this test does not set points. Compare "' + h(x.factor) + '" in the weekly report before changing them.' : null,
    'Not measured: email bounces, complaints, and replies made without pressing a button.'].filter(Boolean).join('\n\n');
}
/** Every test with any data, for the Monday report and for experimentReport(). */
function dhExperimentReports_() {
  const rows = dhLeadRows_(dhLeadSheet_()), views = dhExperimentViews_(sheet(DH_EXP_SHEET, DH_EXP_COLUMNS));
  return Object.keys(DH_EXPERIMENTS).filter(k => views.some(v => v.key === k) || rows.some(r => r[dhLeadCol_('Experiment')].indexOf(k + ':') === 0))
    .map(k => dhExperimentText_(dhExperimentResult_(k, rows, views, Date.now())));
}
