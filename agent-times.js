/* "My viewing times" on the agent dashboard, one question at a time: days, how homes are shown, busy times. The rest is free
 * time, which buyers see on the agent's listings once the agent saves it (a buyer's choice is a request; the agent confirms).
 * Daywise does not suggest times for now: that first version is in commit 4798a6c. Backend: AgentTimes.gs via agents/times.
 * Days are YYYY-MM-DD and times are minutes after midnight, always Sri Lanka time. */
const DN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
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
  kinds: { video: true, visit: true }, gap: 60, notice: 3, cap: 5, busy: [], plan: null, share: false });

const tooSoon = (T, W, d, s) => W.days.indexOf(d) * 1440 + s < W.min + T.notice * 60;
const halfHours = (T, d) => { const u = T.hours[dow(d)], o = []; if (u.on) for (let s = u.from; s < u.to; s += 30) o.push(s); return o; };
/** booked = the half-hours of viewings the agent already confirmed; nobody else can ask for them. */
export const freeHalves = (T, W, d, booked = []) => halfHours(T, d).filter(s => !T.busy.includes(`${d}-${s}`) && !booked.includes(`${d}-${s}`) && !tooSoon(T, W, d, s));

/** The free parts of the next 7 days: [day, 'Mon 21 Dec', '9:00 am to 12:00 pm, 1:00 pm to 5:00 pm']. Days with no free time are left out. */
export function freeDays(T, now = Date.now(), booked = []) {
  const W = week(now);
  return W.days.map(d => {
    const runs = [];
    for (const s of freeHalves(T, W, d, booked)) { const r = runs[runs.length - 1]; if (r && r[1] === s) r[1] = s + 30; else runs.push([s, s + 30]); }
    return [d, dt(d), runs.map(([a, b]) => `${clock(a)} to ${clock(b)}`).join(', ')];
  }).filter(x => x[2]);
}

const WEEK = [1, 2, 3, 4, 5, 6, 0];
/** Asked the first time, and again from the settings. In later weeks an agent only marks busy times. */
export const STEPS = ['days', 'kinds', 'busy'];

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
  function Busy({ T, W, set, booked }) {
    const [day, setDay] = React.useState('');
    const days = W.days.filter(d => T.hours[dow(d)].on && halfHours(T, d).some(s => !tooSoon(T, W, d, s)));
    const marked = d => halfHours(T, d).filter(s => T.busy.includes(`${d}-${s}`)).length;
    const shown = days.includes(day) ? day : '', free = shown ? freeHalves(T, W, shown, booked) : [];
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
          if (booked.includes(k)) return h('button', { key: s, type: 'button', 'data-state': 'booked', disabled: true }, clock(s), h('small', null, 'Viewing'));
          return h('button', { key: s, type: 'button', 'data-state': is ? 'busy' : 'free', 'aria-pressed': is, onClick: () => toggle(k) }, clock(s), is && h('small', null, 'Busy'));
        }))));
  }

  /** Rarely needed. */
  function More({ T, set, onDays, onHide }) {
    return h(React.Fragment, null,
      big('Days, hours and how you show homes', 'Goes through the 3 steps again', onDays),
      h('b', null, 'How early must buyers ask?'), choices('How early must buyers ask?', [[3, '3 hours before'], [6, '6 hours'], [12, '12 hours']], T.notice, notice => set({ notice })),
      T.share && btn('Stop showing my times to buyers', onHide, { className: 'dh-at-link' }));
  }

  const STEP = {
    days: ['Which days do you work?', 'Tap your days, then set your hours.'],
    kinds: ['How do you show homes?', ''],
    busy: ['When are you busy this week?', 'Mark viewings you already agreed, and any other plans. Buyers will not see those times.'],
  };

  function Planner({ times: T, booked, first, busy, message, onChange, onSave, onUndo }) {
    const W = week(), [view, setView] = React.useState(first ? 'start' : 'home'), head = React.useRef(null), moved = React.useRef(false);
    // Each new screen starts at its heading, also for screen readers.
    React.useEffect(() => {
      if (!moved.current) { moved.current = true; return; }
      if (head.current) { head.current.focus({ preventScroll: true }); head.current.closest('.dh-at').scrollIntoView({ block: 'start' }); }
    }, [view]);
    const set = change => onChange({ ...T, ...change });
    const leave = () => { onUndo(); setView(first ? 'start' : 'home'); };
    const save = async next => { onChange(next); if (await onSave(next)) setView('home'); };
    const title = (text, note) => h(React.Fragment, null, h('h3', { ref: head, tabIndex: -1 }, text), note && tip(note));
    const error = message && !message.ok && h('p', { className: 'dh-confirm is-error', role: 'alert' }, message.text);
    const saveBar = h(React.Fragment, null, error, h('div', { className: 'dh-at-foot' }, btn('Cancel', leave, { disabled: busy }), main(busy ? 'Saving…' : 'Save', () => save(T), { disabled: busy })));
    const at = STEPS.indexOf(view), box = (...body) => h('div', { className: 'dh-at' }, ...body);

    if (view === 'start') return box(title('Set your free times in 3 short steps', 'Answer 3 easy questions. Buyers then see your free times on your listings and choose one.'),
      main('Start', () => setView(STEPS[0])), tip('A buyer’s choice is only a request. You confirm it.'));

    if (view === 'home') {
      const free = freeDays(T, Date.now(), booked), shown = T.share && free.length > 0;
      return box(title(!free.length ? 'You have no free times this week' : shown ? 'Buyers can see your free times' : 'Your free times are not on your listings',
        !free.length ? 'Change your busy times or your working days, so buyers can choose a time.' : shown ? 'They show on all your live listings. A buyer’s choice is a request: you confirm it.' : 'Buyers cannot choose a time yet.'),
        message && message.ok && h('p', { className: 'dh-confirm is-ok', role: 'status' }, message.text),
        error,
        free.length > 0 && !T.share && main(busy ? 'Saving…' : 'Show them on my listings', () => save({ ...T, share: true }), { disabled: busy }),
        (T.share || !free.length) && main('Change my busy times', () => setView('mark')),
        free.length > 0 && h('div', { className: 'dh-at-list' }, free.map(x => h('div', { key: x[0], className: 'dh-at-free' }, h('b', null, x[1]), h('span', null, x[2])))),
        T.share && tip('Viewings you confirm in Your leads or on Telegram come off by themselves. If you agree a time any other way, mark it busy here.'),
        btn('Change my days, hours and other settings', () => setView('more'), { className: 'dh-at-link' }));
    }
    if (view === 'mark') return box(title('When are you busy?', 'Tap a day, then the times. Buyers will not see those times.'), h(Busy, { T, W, set, booked }), saveBar);
    if (view === 'more') return box(title('Other settings', 'You can leave these as they are.'), h(More, { T, set, onDays: () => setView(STEPS[0]), onHide: () => save({ ...T, share: false }) }), saveBar);

    const last = at === STEPS.length - 1;
    return box(
      h('div', { className: 'dh-at-progress' }, h('span', null, `Step ${at + 1} of ${STEPS.length}`), h('div', { 'aria-hidden': true }, STEPS.map((s, i) => h('i', { key: s, 'data-done': i <= at })))),
      title(...STEP[view]),
      view === 'days' ? h(Days, { T, set }) : view === 'kinds' ? h(Kinds, { T, set }) : h(Busy, { T, W, set, booked }),
      error,
      h('div', { className: 'dh-at-foot' }, btn(at ? 'Back' : 'Cancel', at ? () => setView(STEPS[at - 1]) : leave, { disabled: busy }),
        last ? main(busy ? 'Saving…' : 'Save and show to buyers', () => save({ ...T, share: true }), { disabled: busy }) : main('Next', () => setView(STEPS[at + 1]), { disabled: !T.hours.some(x => x.on) })));
  }

  return function AgentTimes({ session }) {
    const [open, setOpen] = React.useState(false);
    const [data, setData] = React.useState({ phase: 'idle', times: null, saved: null, first: false, busy: false, message: null, error: '' });
    // "Saved." goes away by itself, so it never covers the times.
    React.useEffect(() => {
      if (!data.message || !data.message.ok) return;
      const timer = setTimeout(() => setData(o => ({ ...o, message: null })), 3000);
      return () => clearTimeout(timer);
    }, [data.message]);
    const load = () => {
      setData(o => ({ ...o, phase: 'loading', error: '' }));
      agentCall('times', { session: session.session, op: 'get' })
        .then(r => { const times = { ...(r.times || usualTimes()), plan: null }; /* times suggested by the first version are not used */ setData({ phase: 'ready', times, booked: r.booked || [], saved: times, first: !r.times, busy: false, message: null, error: '' }); })
        .catch(error => setData(o => ({ ...o, phase: 'error', error: error.message })));
    };
    // Loaded again each time it opens, so a viewing confirmed meanwhile is shown. Changes not saved yet stay.
    const show = () => { setOpen(!open); if (!open && (data.phase === 'idle' || (data.phase === 'ready' && data.times === data.saved))) load(); };
    const save = async times => {
      setData(o => ({ ...o, busy: true, message: null }));
      try {
        const r = await agentCall('times', { session: session.session, op: 'save', times });
        if (r.status !== 'saved') throw new Error('Not saved. Please try again.');
        // Changes made while saving stay marked as unsaved.
        setData(o => ({ ...o, busy: false, saved: times, first: false, message: o.times === times ? { ok: true, text: 'Saved.' } : null }));
        return true;
      } catch (error) {
        // Nothing was saved, so buyers see what they saw before; other changes stay on the screen.
        setData(o => ({ ...o, busy: false, times: { ...o.times, share: o.saved.share }, message: { ok: false, text: error.message } })); return false;
      }
    };
    return h('section', { className: 'dh-at-section', 'aria-label': 'My viewing times' },
      h('button', { type: 'button', className: 'dh-at-head', 'aria-expanded': open, onClick: show },
        h('span', null, h('span', { className: 'dh-agent-h2' }, 'My viewing times'), h('small', null, 'Buyers see your free times on your listings and choose one.')),
        h('b', null, open ? 'Close' : 'Open')),
      open && (data.phase === 'ready' ? h(Planner, { times: data.times, booked: data.booked || [], first: data.first, busy: data.busy, message: data.message,
        onChange: times => setData(o => ({ ...o, times, message: null })), onSave: save, onUndo: () => setData(o => ({ ...o, times: o.saved, message: null })) })
        : data.phase === 'error' ? h('div', { className: 'dh-at' }, h('p', { role: 'alert', className: 'dh-agent-error' }, data.error), btn('Try again', load))
        : h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your times…')));
  };
}
