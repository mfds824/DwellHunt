/* "My viewing times" on the agent dashboard, one question at a time: days, how homes are shown, busy times, then Daywise
 * picks the week's times. Only the agent sees them for now; the agent copies free times to buyers. Backend: AgentTimes.gs via agents/times.
 * Days are YYYY-MM-DD and times are minutes after midnight, always Sri Lanka time. */
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LEN = { video: 30, visit: 60 }, NAME = { video: 'Video call', visit: 'Visit' }, DARK = 1080; // visits end by 6:00 pm
const START = 420, END = 1260;
const dow = day => new Date(day + 'T00:00:00Z').getUTCDay();
const dt = day => `${DN[dow(day)]} ${Number(day.slice(8))} ${MN[Number(day.slice(5, 7)) - 1]}`;
export const clock = m => { const x = Math.floor(m / 60) % 24; return `${x % 12 || 12}:${String(m % 60).padStart(2, '0')} ${x < 12 ? 'am' : 'pm'}`; };
/** The next 7 days from today in Sri Lanka, and the minutes gone today. */
export function week(now = Date.now()) {
  const sl = new Date(now + 5.5 * 3600000);
  return { days: [0, 1, 2, 3, 4, 5, 6].map(n => new Date(sl.getTime() + n * 864e5).toISOString().slice(0, 10)), min: sl.getUTCHours() * 60 + sl.getUTCMinutes() };
}
export const usualTimes = () => ({ hours: [0, 1, 1, 1, 1, 1, 1].map((on, i) => ({ on: !!on, from: 540, to: 1020 })),
  kinds: { video: true, visit: true }, gap: 60, notice: 3, cap: 5, busy: [], plan: null });

/** Minutes to leave between two viewings: none between video calls. Where a visit will be is known only once a buyer takes the time. */
export const between = (T, x, y) => x.k === 'video' && y.k === 'video' ? 0 : T.gap;
const tooSoon = (T, W, d, s) => W.days.indexOf(d) * 1440 + s < W.min + T.notice * 60;
/** Whether a whole viewing fits the agent's hours, busy marks and notice. */
export function fitsHours(T, W, x) {
  const u = T.hours[dow(x.d)];
  if (!W.days.includes(x.d) || !T.kinds[x.k] || !u.on || x.s < u.from || x.s + LEN[x.k] > (x.k === 'visit' ? Math.min(u.to, DARK) : u.to) || tooSoon(T, W, x.d, x.s)) return false;
  for (let m = x.s; m < x.s + LEN[x.k]; m += 30) if (T.busy.includes(`${x.d}-${m}`)) return false;
  return true;
}
/** Saved Daywise times that still fit after later changes. */
export const livePlan = (T, W, plan = T.plan) => (plan || []).filter(x => fitsHours(T, W, x));
const halfHours = (T, d) => { const u = T.hours[dow(d)], o = []; if (u.on) for (let s = u.from; s < u.to; s += 30) o.push(s); return o; };
export const freeHalves = (T, W, d) => halfHours(T, d).filter(s => !T.busy.includes(`${d}-${s}`) && !tooSoon(T, W, d, s));

/* Daywise: picks times for the next 7 days from the agent's hours and how many viewings buyers ask for. It never picks a place: the
 * first buyer who takes a time decides that. The weights are our own first guess (40 when buyers like to view, 30 how often
 * agents say yes, 10 spread over days). */
const buyerLikes = (d, m) => dow(d) % 6 === 0 ? (m >= 660 && m < 900 ? 1 : .85) : m >= 1020 ? .9 : m >= 720 && m < 840 ? .6 : .4, YES = [.6, .5, .7];
export function daywise(T, areas, now = Date.now()) {
  const W = week(now), want = a => (a.asked + a.listings) / 5, total = areas.reduce((n, a) => n + want(a), 0), work = W.days.filter(d => T.hours[dow(d)].on);
  if (!total) return [];
  const need = Math.min(T.cap * work.length, Math.max(4, Math.ceil(2 * total))), visits = Math.round(need * (T.kinds.visit ? T.kinds.video ? .5 : 1 : 0));
  const got = [], fits = c => fitsHours(T, W, c) && got.filter(g => g.d === c.d).length < T.cap
    && !got.some(g => g.d === c.d && c.s < g.s + LEN[g.k] + between(T, c, g) && c.s + LEN[c.k] + between(T, c, g) > g.s);
  const score = c => {
    return 40 * buyerLikes(c.d, c.s) + 30 * YES[c.s < 720 ? 0 : c.s < 1020 ? 1 : 2] + 10 / (1 + got.filter(g => g.d === c.d).length);
  };
  const take = k => {
    let best = null, top = -1;
    for (const d of work) for (let s = START; s < END; s += k === 'visit' ? 60 : 30) {
      const c = { d, s, k };
      if (!fits(c)) continue;
      const n = score(c);
      if (n > top + 1e-9) { best = c; top = n; }
    }
    if (best) got.push(best);
    return best;
  };
  for (let i = 0; i < visits && take('visit'); i++) { /* visits first: they are harder to fit */ }
  while (T.kinds.video && got.length < need && take('video')) { /* until the week is full */ }
  return got.sort((x, y) => x.d < y.d ? -1 : x.d > y.d ? 1 : x.s - y.s);
}

/** The message an agent sends to a buyer: the chosen times, or the free parts of each day. '' when nothing is free. */
export function freeText(T, now = Date.now()) {
  const W = week(now), lines = [];
  for (const d of W.days) {
    let parts;
    if (T.plan) parts = livePlan(T, W).filter(x => x.d === d).map(x => `${clock(x.s)} (${NAME[x.k].toLowerCase()})`);
    else {
      const runs = [];
      for (const s of freeHalves(T, W, d)) { const r = runs[runs.length - 1]; if (r && r[1] === s) r[1] = s + 30; else runs.push([s, s + 30]); }
      parts = runs.map(([a, b]) => `${clock(a)} to ${clock(b)}`);
    }
    if (parts.length) lines.push(`${dt(d)}: ${parts.join(', ')}`);
  }
  return lines.length ? `Hello, I can show you the property at these times (Sri Lanka time):\n\n${lines.join('\n')}\n\nWhich time suits you?` : '';
}

const WEEK = [1, 2, 3, 4, 5, 6, 0], plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** The first time asks four things; after that only what changes from week to week. */
export const FIRST_STEPS = ['days', 'kinds', 'busy', 'plan'], WEEKLY_STEPS = ['busy', 'plan'];

export function createAgentTimes(React, agentCall) {
  const h = React.createElement;
  const btn = (text, onClick, extra = {}) => h('button', { type: 'button', className: 'dh-agent-secondary', onClick, ...extra }, text);
  const main = (text, onClick, extra = {}) => btn(text, onClick, { className: 'dh-agent-primary', ...extra });
  const choices = (label, list, value, onPick) => h('div', { className: 'dh-at-choices', role: 'group', 'aria-label': label },
    list.map(([v, text]) => h('button', { key: v, type: 'button', 'aria-pressed': v === value, onClick: () => onPick(v) }, text)));
  const tip = text => h('p', { className: 'dh-at-tip' }, text);
  const big = (title, note, onClick, extra = {}) => h('button', { key: title, type: 'button', className: 'dh-at-big', onClick, ...extra }, h('b', null, title), note && h('small', null, note));
  const times = (from, to) => { const o = []; for (let m = from; m <= to; m += 30) o.push(h('option', { key: m, value: m }, clock(m))); return o; };

  /** Step: the days and hours the agent works. One pair of hours for every day, unless they ask for different ones. */
  function Days({ T, set }) {
    const on = WEEK.filter(i => T.hours[i].on), shared = T.hours[on[0] ?? 1];
    const [various, setVarious] = React.useState(() => on.some(i => T.hours[i].from !== shared.from || T.hours[i].to !== shared.to));
    const change = (i, part) => set({ hours: T.hours.map((x, at) => at === i ? { ...x, ...part } : x) });
    const all = part => set({ hours: T.hours.map(x => ({ ...x, from: shared.from, to: shared.to, ...part })) });
    const range = (label, u, pick) => h('div', { className: 'dh-at-range' },
      h('select', { 'aria-label': label + ' from', value: u.from, onChange: e => pick({ from: +e.target.value }) }, times(START, u.to - 60)), h('span', null, 'to'),
      h('select', { 'aria-label': label + ' to', value: u.to, onChange: e => pick({ to: +e.target.value }) }, times(u.from + 60, END)));
    return h(React.Fragment, null,
      h('div', { className: 'dh-at-week', role: 'group', 'aria-label': 'Days you work' }, WEEK.map(i => h('button', { key: i, type: 'button', 'aria-pressed': T.hours[i].on, 'aria-label': FULL[i],
        onClick: () => change(i, T.hours[i].on ? { on: false } : various ? { on: true } : { on: true, from: shared.from, to: shared.to }) }, DN[i]))),
      !T.hours[0].on && !T.hours[6].on && tip('Many buyers are only free at weekends.'),
      on.length > 0 && (various ? on.map(i => h('div', { key: i, className: 'dh-at-hour' }, h('b', null, DN[i]), range(FULL[i], T.hours[i], part => change(i, part)))) : range('Every day', shared, all)),
      on.length > 1 && btn(various ? 'Use the same hours every day' : 'My hours are different on some days', () => { if (various) all({}); setVarious(!various); }, { className: 'dh-at-link' }));
  }

  /** Step: what the agent offers. */
  function Kinds({ T, set }) {
    const now = T.kinds.video && T.kinds.visit ? 'both' : T.kinds.video ? 'video' : 'visit';
    return [['both', 'Visits and video calls', 'Good for buyers abroad too'], ['visit', 'Visits only', '1 hour each'], ['video', 'Video calls only', '30 minutes each']]
      .map(([k, title, note]) => big(title, note, () => set({ kinds: { video: k !== 'visit', visit: k !== 'video' } }), { 'aria-pressed': now === k }));
  }

  /** Step: busy times. The half-hours of a day show only after that day is tapped. */
  function Busy({ T, W, set }) {
    const [day, setDay] = React.useState('');
    const days = W.days.filter(d => T.hours[dow(d)].on && halfHours(T, d).some(s => !tooSoon(T, W, d, s)));
    const marked = d => halfHours(T, d).filter(s => T.busy.includes(`${d}-${s}`)).length;
    const shown = days.includes(day) ? day : '', free = shown ? freeHalves(T, W, shown) : [];
    const toggle = k => set({ busy: T.busy.includes(k) ? T.busy.filter(x => x !== k) : [...T.busy, k] });
    if (!days.length) return tip('You have no working time left in the next 7 days.');
    return h(React.Fragment, null,
      h('div', { className: 'dh-at-week', role: 'group', 'aria-label': 'Choose a day' }, days.map(d => h('button', { key: d, type: 'button', 'aria-expanded': d === shown, 'aria-label': `${dt(d)}${marked(d) ? ', has busy times' : ''}`,
        'data-busy': marked(d) > 0, onClick: () => setDay(d === shown ? '' : d) }, DN[dow(d)], h('small', null, Number(d.slice(8)))))),
      !shown ? tip('Tap a day to mark the times you are busy.') : h(React.Fragment, null,
        h('div', { className: 'dh-at-row is-between' }, h('strong', null, `${FULL[dow(shown)]} ${dt(shown).slice(4)}`),
          free.length ? btn('Busy all day', () => set({ busy: [...T.busy, ...free.map(s => `${shown}-${s}`)] })) : btn('Make it free', () => set({ busy: T.busy.filter(k => !k.startsWith(shown)) }))),
        h('div', { className: 'dh-at-slots' }, halfHours(T, shown).filter(s => !tooSoon(T, W, shown, s)).map(s => {
          const k = `${shown}-${s}`, is = T.busy.includes(k);
          return h('button', { key: s, type: 'button', 'data-state': is ? 'busy' : 'free', 'aria-pressed': is, onClick: () => toggle(k) }, clock(s), is && h('small', null, 'Busy'));
        }))));
  }

  /** Times to offer, day by day. With onRemove each one can be taken out. */
  const weekList = (W, list, onRemove) => W.days.filter(d => list.some(x => x.d === d)).map(d => h('div', { key: d, className: 'dh-at-day' }, h('strong', null, dt(d)),
    h('div', null, list.filter(x => x.d === d).map(x => h('div', { key: x.s, className: onRemove ? 'dh-at-time is-edit' : 'dh-at-time' }, h('b', null, clock(x.s)), h('span', null, NAME[x.k]),
      onRemove && h('button', { type: 'button', className: 'dh-at-x', 'aria-label': `Remove ${dt(d)}, ${clock(x.s)}, ${NAME[x.k]}`, onClick: () => onRemove(x) }, '×'))))));

  /** Rarely needed rules, each closed until tapped. */
  function More({ T, set, onDays }) {
    const row = (title, value, ...body) => h('details', { className: 'dh-at-more' }, h('summary', null, h('b', null, title), h('small', null, value)), ...body);
    return h(React.Fragment, null,
      big('Days, hours and how you show homes', 'Goes through the 4 steps again', onDays),
      row('Most viewings in a day', String(T.cap), choices('Most viewings in a day', [2, 3, 4, 5, 6, 8, 10, 12].map(x => [x, x]), T.cap, cap => set({ cap }))),
      row('Time between viewings', T.gap ? `${T.gap} min to travel` : 'None', tip('You may have to travel from one home to the next.'),
        choices('Time between viewings', [[0, 'None'], [30, '30 min'], [60, '1 hour'], [90, '1½ hours']], T.gap, gap => set({ gap }))),
      row('How early must buyers ask?', `${T.notice} hours before`, choices('How early must buyers ask?', [[3, '3 hours'], [6, '6 hours'], [12, '12 hours']], T.notice, notice => set({ notice }))),
      T.plan && row('Offer all my free time', 'Now: Daywise’s times only', tip('Buyers get every free hour instead of the times Daywise chose.'), btn('Offer all my free time', () => set({ plan: null }))));
  }

  /** The message to send. */
  function Send({ T }) {
    const [copied, setCopied] = React.useState(null), text = freeText(T);
    if (!text) return tip('You have no free times in the next 7 days. Plan your week again first.');
    const copy = async () => { try { await navigator.clipboard.writeText(text); setCopied(true); } catch { setCopied(false); } };
    return h(React.Fragment, null,
      h('textarea', { className: 'dh-at-text', readOnly: true, rows: 11, value: text, 'aria-label': 'Message with your free times', onFocus: e => e.target.select() }),
      h('a', { className: 'dh-agent-primary dh-at-wa', href: 'https://wa.me/?text=' + encodeURIComponent(text), target: '_blank', rel: 'noopener noreferrer' }, 'Send on WhatsApp'),
      btn(copied ? 'Copied' : 'Copy the message', copy),
      copied === false && h('p', { className: 'dh-confirm is-error', role: 'status' }, 'Could not copy. Select the text above and copy it.'));
  }

  const STEP = {
    days: ['Which days do you work?', 'Tap your days, then set your hours.'],
    kinds: ['How do you show homes?', ''],
    busy: ['When are you busy this week?', 'Mark viewings you already agreed, and any other plans.'],
    plan: ['Times you could offer', ''],
  };

  function Planner({ times: T, first, areas, busy, message, onChange, onSave, onUndo }) {
    const W = week(), [view, setView] = React.useState(first ? 'start' : 'home'), [steps, setSteps] = React.useState(FIRST_STEPS);
    const [draft, setDraft] = React.useState([]), head = React.useRef(null), moved = React.useRef(false);
    // Each new screen starts at its heading, also for screen readers.
    React.useEffect(() => {
      if (!moved.current) { moved.current = true; return; }
      if (head.current) { head.current.focus({ preventScroll: true }); head.current.closest('.dh-at').scrollIntoView({ block: 'start' }); }
    }, [view]);
    const set = change => onChange({ ...T, ...change });
    const go = next => { if (next === 'plan') setDraft(daywise(T, areas)); setView(next); };
    const start = list => { setSteps(list); go(list[0]); };
    const leave = () => { onUndo(); setView(first ? 'start' : 'home'); };
    const save = async next => { onChange(next); if (await onSave(next)) setView('home'); };
    const title = (text, note) => h(React.Fragment, null, h('h3', { ref: head, tabIndex: -1 }, text), note && tip(note));
    const error = message && !message.ok && h('p', { className: 'dh-confirm is-error', role: 'alert' }, message.text);
    const saveBar = h(React.Fragment, null, error, h('div', { className: 'dh-at-foot' }, btn('Cancel', leave, { disabled: busy }), main(busy ? 'Saving…' : 'Save', () => save(T), { disabled: busy })));
    const at = steps.indexOf(view), box = (...body) => h('div', { className: 'dh-at' }, ...body);

    if (view === 'start') return box(title('Plan your week in 4 short steps', 'Answer 3 easy questions. Daywise then suggests good times to show your homes. You choose, and send them to buyers.'),
      main('Start', () => start(FIRST_STEPS)), tip('Only you can see these times for now. Nothing is sent to buyers by itself.'));

    if (view === 'home') {
      const plan = livePlan(T, W), next = plan[0], ended = T.plan && !next;
      return box(title(ended ? 'Time to plan your week' : T.plan ? `You have ${plural(plan.length, 'time')} to offer buyers` : 'You can offer buyers all your free time', ended ? 'Your last times have passed.' : next ? `Next: ${dt(next.d)}, ${clock(next.s)}` : ''),
        message && message.ok && h('p', { className: 'dh-confirm is-ok', role: 'status' }, message.text),
        ended ? main('Plan my week', () => start(WEEKLY_STEPS)) : main('Send my free times to a buyer', () => setView('send')),
        !ended && (T.plan ? big('Remove a time', 'If a buyer took it, or you can’t do it', () => setView('mark')) : big('Mark when I’m busy', 'Buyers will not get those times', () => setView('mark'))),
        !ended && big('Make a new plan for my week', 'If many things changed. 2 short steps', () => start(WEEKLY_STEPS)),
        plan.length > 0 && h('details', { className: 'dh-at-more' }, h('summary', null, h('b', null, 'See all my times')), weekList(W, plan)),
        btn('Change my days, hours and other settings', () => setView('more'), { className: 'dh-at-link' }),
        tip('Buyers don’t see this page. They only get the times you send them.'));
    }
    if (view === 'send') return box(title('Send my free times to a buyer'), h(Send, { T }), btn('Back', () => setView('home'), { className: 'dh-at-link' }));
    if (view === 'mark') return T.plan
      // Taking a time out marks it busy, so a new plan this week leaves it out too.
      ? box(title('Remove a time', 'Tap × on a time a buyer took, or that you can’t do. Then save.'),
        livePlan(T, W).length ? weekList(W, livePlan(T, W), x => set({ busy: [...T.busy, ...(x.k === 'visit' ? [x.s, x.s + 30] : [x.s]).map(m => `${x.d}-${m}`)] })) : tip('You have no times left this week.'), saveBar)
      : box(title('When are you busy?', 'Tap a day, then the times. Buyers will not get those times.'), h(Busy, { T, W, set }), saveBar);
    if (view === 'more') return box(title('Other settings', 'You can leave these as they are.'), h(More, { T, set, onDays: () => start(FIRST_STEPS) }), saveBar);

    const noDays = view === 'days' && !T.hours.some(x => x.on), none = view === 'plan' && !draft.length;
    const back = at ? () => setView(steps[at - 1]) : leave;
    return box(
      h('div', { className: 'dh-at-progress' }, h('span', null, `Step ${at + 1} of ${steps.length}`), h('div', { 'aria-hidden': true }, steps.map((s, i) => h('i', { key: s, 'data-done': i <= at })))),
      title(none ? areas.length ? 'No time fits yet' : 'Your free time is ready' : STEP[view][0],
        view !== 'plan' ? STEP[view][1] : !none ? `Nothing is booked yet. Daywise suggests ${plural(draft.length, 'time')}. Tap × to remove any that do not suit you.`
          : areas.length ? 'Go back and free some time, then try again.' : 'Daywise can pick times once you have a live listing. Until then, buyers get all your free hours.'),
      view === 'days' ? h(Days, { T, set }) : view === 'kinds' ? h(Kinds, { T, set }) : view === 'busy' ? h(Busy, { T, W, set }) : weekList(W, draft, x => setDraft(draft.filter(y => y !== x))),
      error,
      h('div', { className: 'dh-at-foot' }, btn(at ? 'Back' : 'Cancel', back, { disabled: busy }),
        view === 'plan' ? main(busy ? 'Saving…' : 'Save these times', () => save({ ...T, plan: areas.length ? draft : null }), { disabled: busy || (none && areas.length > 0) })
          : main(view === 'busy' && !T.busy.some(k => W.days.includes(k.slice(0, 10))) ? 'I’m free all week' : 'Next', () => go(steps[at + 1]), { disabled: noDays })));
  }

  return function AgentTimes({ session }) {
    const [open, setOpen] = React.useState(false);
    const [data, setData] = React.useState({ phase: 'idle', times: null, saved: null, first: false, areas: [], busy: false, message: null, error: '' });
    // "Saved." goes away by itself, so it never covers the times.
    React.useEffect(() => {
      if (!data.message || !data.message.ok) return;
      const timer = setTimeout(() => setData(o => ({ ...o, message: null })), 3000);
      return () => clearTimeout(timer);
    }, [data.message]);
    const load = () => {
      setData(o => ({ ...o, phase: 'loading', error: '' }));
      agentCall('times', { session: session.session, op: 'get' })
        .then(r => { const times = r.times || usualTimes(); setData({ phase: 'ready', times, saved: times, first: !r.times, areas: r.areas || [], busy: false, message: null, error: '' }); })
        .catch(error => setData(o => ({ ...o, phase: 'error', error: error.message })));
    };
    const show = () => { setOpen(!open); if (!open && data.phase === 'idle') load(); };
    const save = async times => {
      setData(o => ({ ...o, busy: true, message: null }));
      try {
        const r = await agentCall('times', { session: session.session, op: 'save', times });
        if (r.status !== 'saved') throw new Error('Not saved. Please try again.');
        // Changes made while saving stay marked as unsaved.
        setData(o => ({ ...o, busy: false, saved: times, first: false, message: o.times === times ? { ok: true, text: 'Saved.' } : null }));
        return true;
      } catch (error) { setData(o => ({ ...o, busy: false, message: { ok: false, text: error.message } })); return false; }
    };
    return h('section', { className: 'dh-at-section', 'aria-label': 'My viewing times' },
      h('button', { type: 'button', className: 'dh-at-head', 'aria-expanded': open, onClick: show },
        h('span', null, h('span', { className: 'dh-agent-h2' }, 'My viewing times'), h('small', null, 'Plan your week with Daywise and send buyers your free times.')),
        h('b', null, open ? 'Close' : 'Open')),
      open && (data.phase === 'ready' ? h(Planner, { times: data.times, first: data.first, areas: data.areas, busy: data.busy, message: data.message,
        onChange: times => setData(o => ({ ...o, times, message: null })), onSave: save, onUndo: () => setData(o => ({ ...o, times: o.saved, message: null })) })
        : data.phase === 'error' ? h('div', { className: 'dh-at' }, h('p', { role: 'alert', className: 'dh-agent-error' }, data.error), btn('Try again', load))
        : h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your times…')));
  };
}
