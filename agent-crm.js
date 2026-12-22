/* The agent dashboard's Pipeline and Analytics tabs. Both read the same leads as "Your leads" (AgentLeads.gs via
 * agents/leads), and a move on the board sends the same step as the buttons on a lead (agents/leads/update), so the
 * backend still decides which steps are allowed. Nothing here is stored or sent anywhere else. */
import { LEAD_STAGES, priorityLabel, todayColombo, sortLeads, leadBadge, scoreEdge } from './agent-leads.js?v=20261221-cr2';

/** The board's columns, in order. A lead sits in the column of its current stage. */
export const PIPELINE = [
  ['new', 'New', ['new', 'follow-up']],
  ['contacted', 'Contacted', ['contacted', 'no answer']],
  ['booked', 'Viewing confirmed', ['viewing booked']],
  ['viewed', 'Viewing done', ['viewing done']],
  ['offer', 'Offer made', ['offer made']],
  ['deal', 'Deal done', ['deal']],
];
/** Leads that left the pipeline. */
export const OUT = ['not interested', 'did not come'];
export const MOVE_LABELS = { c: 'Contacted', v: 'Viewing done', m: 'Did not come', p: 'Offer made', d: 'Deal done', n: 'Not interested' };

export function pipelineColumns(leads) {
  return PIPELINE.map(([key, label, statuses]) => ({ key, label, leads: leads.filter(l => statuses.includes(l.status || 'new')) }));
}

// How far each stage is along the way. A lead now at "offer made" has also been contacted and has viewed.
const REACHED = { new: 0, 'follow-up': 0, 'no answer': 1, contacted: 1, 'not interested': 1, 'viewing booked': 2, 'did not come': 2, 'viewing done': 3, 'offer made': 4, deal: 5 };
export const FUNNEL = ['Enquiries', 'Contacted', 'Viewing confirmed', 'Viewing done', 'Offer made', 'Deal done'];

const DAY = 864e5;
const dayOf = v => { const t = Date.parse(v); return Number.isFinite(t) ? todayColombo(new Date(t)) : ''; };
/** What a lead asked for, from the words the leads page shows ("Flat · 🎥 Video viewing"). */
export const askedFor = about => /Video viewing/.test(about || '') ? 'Video viewing' : /Wants to view/.test(about || '') ? 'Visit' : 'Question';
const listingOf = l => String(l.about || '').split(' · ')[0] || l.reference || 'Your profile';

/** The numbers on the Analytics tab, for leads received in the last `days` days (0 = all). */
export function analytics(leads, days = 0, now = Date.now()) {
  const since = days ? todayColombo(new Date(now - (days - 1) * DAY)) : '';
  const list = leads.filter(l => !since || dayOf(l.date) >= since);
  const reached = FUNNEL.map((_, step) => list.filter(l => (REACHED[l.status || 'new'] ?? 0) >= step).length);
  const count = (pick, order) => {
    const m = new Map(); list.forEach(l => { const k = pick(l); m.set(k, (m.get(k) || 0) + 1); });
    const rows = [...m].map(([label, n]) => ({ label, n }));
    return order ? order.map(label => ({ label, n: m.get(label) || 0 })) : rows.sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
  };
  // Weeks run Monday to Sunday, Sri Lanka time; the last bar is this week.
  const today = todayColombo(new Date(now)), weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  const monday = Date.parse(today + 'T00:00:00Z') - weekday * DAY, weeks = days && days <= 30 ? 5 : 8;
  const weekly = Array.from({ length: weeks }, (_, i) => {
    const from = new Date(monday - (weeks - 1 - i) * 7 * DAY).toISOString().slice(0, 10), to = new Date(Date.parse(from + 'T00:00:00Z') + 6 * DAY).toISOString().slice(0, 10);
    return { label: Number(from.slice(8)) + ' ' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(from.slice(5, 7)) - 1],
      n: leads.filter(l => { const d = dayOf(l.date); return d >= from && d <= to; }).length };
  });
  return {
    total: list.length,
    open: list.filter(l => !['deal', ...OUT].includes(l.status)).length,
    waiting: list.filter(l => ['new', 'follow-up'].includes(l.status || 'new')).length,
    funnel: FUNNEL.map((label, i) => ({ label, n: reached[i] })),
    weekly,
    listings: count(listingOf).slice(0, 6),
    asked: count(l => askedFor(l.about), ['Visit', 'Video viewing', 'Question']),
    priority: count(l => priorityLabel(l.priority || 'COLD'), ['HOT', 'WARM', 'Later']),
    lost: count(l => LEAD_STAGES[l.status] || l.status, OUT.map(s => LEAD_STAGES[s])),
  };
}
const share = (n, of) => of ? Math.round(n / of * 100) + '%' : '–';

export function createAgentCrm(React, agentCall) {
  const h = React.createElement;

  /** One lead on the board: who, what, and the next steps the backend allows. */
  function BoardCard({ session, lead, onChanged, onOpen }) {
    const [state, setState] = React.useState({ busy: false, message: '' });
    const move = async op => {
      setState({ busy: true, message: '' });
      try { await agentCall('leads/update', { session: session.session, leadId: lead.id, op }); setState({ busy: false, message: '' }); onChanged(); }
      catch (error) { setState({ busy: false, message: error.message }); }
    };
    const moves = (lead.next || []).filter(op => MOVE_LABELS[op]);
    // A confirmed viewing that has not happened yet has no result to record.
    const ahead = lead.time && lead.time.confirmed && lead.time.ahead;
    const badge = leadBadge(lead);
    return h('li', { className: 'dh-crm-card', 'data-score': scoreEdge(lead) },
      h('div', { className: 'dh-crm-card-top' },
        h('button', { type: 'button', className: 'dh-crm-name', onClick: () => onOpen(lead.id) }, lead.name || 'No name'),
        badge && h('span', { className: 'dh-crm-pri', 'data-priority': badge[0] }, badge[1])),
      h('p', { className: 'dh-crm-about' }, lead.about || 'Enquiry'),
      lead.time && lead.time.when && h('p', { className: 'dh-crm-when' }, (lead.time.confirmed ? 'Viewing ' : 'Asked for ') + lead.time.when),
      !lead.erased && !ahead && moves.length > 0 && h('div', { className: 'dh-crm-moves', role: 'group', 'aria-label': 'Move ' + (lead.name || 'lead') + ' to' },
        h('span', null, 'Move to'), moves.map(op => h('button', { key: op, type: 'button', disabled: state.busy, onClick: () => move(op) }, MOVE_LABELS[op]))),
      state.message && h('p', { className: 'dh-confirm is-error', role: 'alert' }, state.message));
  }

  // One outline picture per step, drawn on a 24-unit grid.
  const STEP_ICONS = {
    new: ['M22 12h-6l-2 3h-4l-2-3H2', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z'],
    contacted: ['M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z'],
    booked: ['M8 2v4', 'M16 2v4', 'M3 9h18', 'M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'm9 15 2 2 4-4'],
    viewed: ['M3 10.5 12 3l9 7.5', 'M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5'],
    offer: ['M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z', 'M14 3v6h6', 'M8 13h8', 'M8 17h5'],
    deal: ['M13 15.5a5.5 5.5 0 1 1-11 0 5.5 5.5 0 0 1 11 0z', 'm11.4 11.6 9.6-9.6', 'm15.5 7.5 3 3', 'm18.5 4.5 2 2'],
  };
  const STEP_HINTS = {
    new: 'Buyers who asked and haven’t heard from you yet.',
    contacted: 'You talked, or tried to call. Next, agree a viewing.',
    booked: 'A time is agreed. Show them the home.',
    viewed: 'They have seen the home. Ask if they want to make an offer.',
    offer: 'Help the buyer and the owner agree.',
    deal: 'Well done. These buyers agreed a deal.',
  };
  const StepIcon = ({ k, className }) => h('svg', { className, viewBox: '0 0 24 24', 'aria-hidden': 'true' }, STEP_ICONS[k].map(d => h('path', { key: d, d })));
  const Arrow = ({ back }) => h('svg', { className: 'dh-flow-arrow-icon', viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    h('path', { d: back ? 'M19 12H5' : 'M5 12h14' }), h('path', { d: back ? 'm12 19-7-7 7-7' : 'm12 5 7 7-7 7' }));

  /** One step's leads, one at a time in priority order, with back and forward arrows and the next few names. */
  function StepLeads({ leads, session, reload, onOpen }) {
    const [pos, setPos] = React.useState(0);
    const [dir, setDir] = React.useState('next');
    const at = Math.min(pos, Math.max(0, leads.length - 1)), lead = leads[at];
    const goTo = n => { setDir(n < at ? 'back' : 'next'); setPos(n); };
    const word = l => { const b = leadBadge(l); return b ? b[1] : l.about || ''; };
    return h('div', { className: 'dh-flow-one' },
      h('div', { className: 'dh-flow-one-nav' },
        h('p', null, at === 0 ? 'Start here' : 'Lead ' + (at + 1)),
        h('div', { className: 'dh-next-nav' },
          h('button', { type: 'button', className: 'dh-next-arrow is-back', disabled: at === 0, onClick: () => goTo(at - 1), 'aria-label': 'Previous lead' }, h(Arrow, { back: true })),
          h('p', { className: 'dh-next-count', 'aria-live': 'polite' }, `${at + 1} of ${leads.length}`),
          h('button', { type: 'button', className: 'dh-next-arrow', disabled: at >= leads.length - 1, onClick: () => goTo(at + 1), 'aria-label': 'Next lead' }, h(Arrow, {})))),
      h('ul', { className: 'dh-flow-cards', 'data-dir': dir }, h(BoardCard, { key: lead.id, session, lead, onChanged: () => reload(false), onOpen })),
      at < leads.length - 1 && h('div', { className: 'dh-next-then' }, h('p', null, 'Then'),
        h('ol', null, leads.slice(at + 1, at + 4).map((l, k) => h('li', { key: l.id, 'data-score': scoreEdge(l) },
          h('button', { type: 'button', onClick: () => goTo(at + 1 + k) }, h('b', null, l.name || 'No name'), h('span', null, word(l)))))),
        leads.length - at > 4 && h('p', { className: 'dh-next-more' }, `and ${leads.length - at - 4} more`)));
  }

  /** The pipeline as a flow: six steps joined by arrows, and one step's leads at a time that slide on with the arrows. */
  function Pipeline({ session, store, onOpen }) {
    const { data, reload } = store;
    const [at, setAt] = React.useState(-1);
    const [height, setHeight] = React.useState(0);
    const panels = React.useRef([]);
    const columns = React.useMemo(() => data.loading || data.message ? [] : pipelineColumns(data.leads).map(c => ({ ...c, leads: sortLeads(c.leads) })), [data.leads, data.loading, data.message]);
    const start = Math.max(0, columns.findIndex(c => c.leads.length));
    const i = at < 0 ? start : at;
    React.useLayoutEffect(() => {
      const el = panels.current[i];
      if (!el) return undefined;
      const fit = () => setHeight(el.offsetHeight);
      fit();
      const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
      if (watch) watch.observe(el);
      return () => watch && watch.disconnect();
    }, [i, columns.length]);
    if (data.loading) return h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your pipeline…');
    if (data.message) return h('p', { role: 'alert', className: 'dh-agent-error' }, data.message);
    const out = data.leads.filter(l => OUT.includes(l.status)), last = columns.length - 1;
    const go = n => setAt(Math.min(last, Math.max(0, n)));
    return h('section', { className: 'dh-crm-pipeline', 'aria-label': 'Pipeline' },
      h('p', { className: 'dh-crm-intro' }, 'Your leads, step by step, most urgent first. Tap a step to open it.'),
      h('ol', { className: 'dh-flow-map', 'aria-label': 'Steps' }, columns.map((col, n) => h(React.Fragment, { key: col.key },
        h('li', { className: 'dh-flow-node', 'data-state': n === i ? 'now' : n < i ? 'past' : 'next' },
          h('button', { type: 'button', onClick: () => go(n), 'aria-current': n === i ? 'step' : undefined, 'aria-label': `${col.label}, ${col.leads.length}` },
            h('span', { className: 'dh-flow-dot' }, h(StepIcon, { k: col.key }), h('b', null, col.leads.length)),
            h('span', { className: 'dh-flow-name' }, col.label))),
        n < last && h('li', { className: 'dh-flow-link', 'aria-hidden': 'true', 'data-done': n < i ? '' : undefined }, h(Arrow, {}))))),
      h('div', { className: 'dh-flow-stage' },
        h('div', { className: 'dh-flow-view', style: height ? { height: height + 'px' } : undefined },
          h('div', { className: 'dh-flow-track', style: { transform: `translateX(${-i * 100}%)` } }, columns.map((col, n) =>
            h('section', { key: col.key, id: 'dh-crm-col-' + col.key, ref: el => { panels.current[n] = el; }, className: 'dh-flow-panel',
              'aria-hidden': n === i ? undefined : 'true', inert: n === i ? undefined : '', 'aria-label': `${col.label}, ${col.leads.length}` },
              h('header', { className: 'dh-flow-head' },
                h('span', { className: 'dh-flow-badge' }, h(StepIcon, { k: col.key })),
                h('div', null,
                  h('p', { className: 'dh-flow-of' }, `Step ${n + 1} of ${columns.length}`),
                  h('h3', null, col.label, h('span', { className: 'dh-flow-count' }, col.leads.length)),
                  h('p', { className: 'dh-flow-hint' }, STEP_HINTS[col.key]))),
              col.leads.length ? h(StepLeads, { leads: col.leads, session, reload, onOpen })
                : h('p', { className: 'dh-crm-none' }, 'No leads here yet.')))))),
      i < last && h('button', { type: 'button', className: 'dh-flow-next', onClick: () => go(i + 1) },
        h('span', null, 'Next step: ' + columns[i + 1].label), h(Arrow, {})),
      out.length > 0 && h('p', { className: 'dh-crm-out' }, `Left the pipeline: ${out.filter(l => l.status === 'not interested').length} not interested, ${out.filter(l => l.status === 'did not come').length} did not come.`));
  }


  /** Stage steps that narrow as fewer leads get through; on the board each step jumps to its column. */
  function Terraces({ rows, of, onPick, label }) {
    const max = Math.max(1, ...rows.map(r => r.n));
    return h('ol', { className: 'dh-crm-terraces', 'aria-label': label }, rows.map((r, i) => {
      const body = [h('b', { key: 'n' }, r.n), h('span', { key: 'l' }, r.label), of ? h('em', { key: 's' }, share(r.n, of)) : null];
      return h('li', { key: r.label, 'data-step': i + 1, style: { '--w': Math.max(34, r.n / max * 100) + '%' } },
        onPick ? h('button', { type: 'button', onClick: () => onPick(i) }, body) : h('div', null, body));
    }));
  }

  /** Horizontal bars, each labelled with its number; the hover text repeats it with the share. */
  function Bars({ rows, of, label }) {
    const max = Math.max(1, ...rows.map(r => r.n));
    return h('ol', { className: 'dh-crm-bars', 'aria-label': label }, rows.map(r => h('li', { key: r.label, title: `${r.label}: ${r.n}${of ? ' (' + share(r.n, of) + ')' : ''}` },
      h('span', { className: 'dh-crm-bar-label' }, r.label),
      h('span', { className: 'dh-crm-bar-track' }, h('span', { className: 'dh-crm-bar', style: { width: (r.n / max * 100) + '%' } })),
      h('b', null, r.n, of ? h('small', null, share(r.n, of)) : null))));
  }
  function Weeks({ rows }) {
    const max = Math.max(1, ...rows.map(r => r.n));
    return h('ol', { className: 'dh-crm-weeks', 'aria-label': 'Leads per week' }, rows.map((r, i) => h('li', { key: r.label, title: `Week of ${r.label}: ${r.n} ${r.n === 1 ? 'lead' : 'leads'}` },
      h('b', null, r.n), h('span', { className: 'dh-crm-col-bar', style: { height: Math.max(2, r.n / max * 100) + '%' }, 'data-now': i === rows.length - 1 || undefined }), h('small', null, r.label))));
  }

  function Analytics({ store }) {
    const { data } = store;
    const [days, setDays] = React.useState(30);
    if (data.loading) return h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your numbers…');
    if (data.message) return h('p', { role: 'alert', className: 'dh-agent-error' }, data.message);
    const a = analytics(data.leads, days), ranges = [[30, 'Last 30 days'], [90, 'Last 90 days'], [0, 'All time']];
    return h('section', { className: 'dh-crm-analytics', 'aria-label': 'Analytics' },
      h('div', { className: 'dh-crm-range', role: 'group', 'aria-label': 'Period' }, ranges.map(([d, text]) => h('button', { key: d, type: 'button', 'aria-pressed': days === d, onClick: () => setDays(d) }, text))),
      !a.total ? h('div', { className: 'dh-agent-empty' }, h('p', null, 'No enquiries in this period.'), h('p', null, 'Numbers show here when buyers ask about your listings.'))
      : h(React.Fragment, null,
        h('dl', { className: 'dh-crm-figures' },
          [['Enquiries', a.total], ['Waiting for a reply', a.waiting], ['Viewings', a.funnel[2].n], ['Deals done', a.funnel[5].n]].map(([k, v]) =>
            h('div', { key: k }, h('dt', null, k), h('dd', null, v)))),
        h('section', null, h('h3', null, 'From enquiry to deal'), h('p', { className: 'dh-crm-note' }, 'How many leads got at least this far, going by each lead’s stage now.'),
          h(Terraces, { rows: a.funnel, of: a.total, label: 'From enquiry to deal' })),
        h('section', null, h('h3', null, 'Leads per week'), h('p', { className: 'dh-crm-note' }, 'Weeks start on Monday. The darker bar is this week.'), h(Weeks, { rows: a.weekly })),
        h('div', { className: 'dh-crm-split' },
          h('section', null, h('h3', null, 'Which listings get enquiries'), h(Bars, { rows: a.listings, label: 'Leads by listing' })),
          h('section', null, h('h3', null, 'What buyers asked for'), h(Bars, { rows: a.asked, of: a.total, label: 'Leads by request' })),
          h('section', null, h('h3', null, 'Lead score'), h(Bars, { rows: a.priority, of: a.total, label: 'Leads by score' })),
          h('section', null, h('h3', null, 'Left the pipeline'), h(Bars, { rows: a.lost, label: 'Leads lost' }))),
        data.leads.length >= 200 && h('p', { className: 'dh-crm-note' }, 'Counted from your latest 200 leads.')));
  }

  return { Pipeline, Analytics };
}
