/* The "Your leads" panel on the agent dashboard: enquiries about the agent's own listings and profile, the stage of
 * each, one-tap contact, and a private note with a follow-up date. Backend: AgentLeads.gs via agents/leads. */
export const LEAD_STAGES = { new: 'New', 'follow-up': 'New again', contacted: 'Contacted', 'no answer': 'No answer', 'viewing booked': 'Viewing confirmed', 'did not come': 'Did not come', 'offer made': 'Offer made',
  'viewing done': 'Viewing done', deal: 'Deal done', 'not interested': 'Not interested' };
const STEP_LABELS = { c: 'Contacted', v: 'Viewing done', m: 'Did not come', p: 'Offer made', d: 'Deal done', n: 'Not interested' };
const VIEWED = ['viewing done', 'did not come', 'offer made'];
const CLOSED = ['deal', 'not interested'];
const PRIORITY_ORDER = { HOT: 0, WARM: 1, COLD: 2 };
/** COLD is shown as "Later", so a quiet lead is not read as a bad one. */
export const priorityLabel = p => p === 'COLD' ? 'Later' : p;
const dayColombo = v => { const t = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(t) ? todayColombo(new Date(t)) : ''; };
const daysBefore = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') - n * 864e5).toISOString().slice(0, 10);

/** Today in Sri Lanka as YYYY-MM-DD, the form follow-up dates are saved in. */
export const todayColombo = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' }).format(now);
export const isDue = (lead, today = todayColombo()) => !!lead.followUp && lead.followUp <= today && !CLOSED.includes(lead.status);
export const needsReply = lead => lead.status === 'new' || lead.status === 'follow-up';

const booked = l => l.status === 'viewing booked' && l.time && l.time.confirmed ? l.time : null;
/** A confirmed viewing today, or an unanswered wish to view today. */
const viewToday = (l, today) => { const b = booked(l); return b ? b.ahead && dayColombo(b.start) === today : !CLOSED.includes(l.status) && l.preferredDate === today && !VIEWED.includes(l.status); };
/** A confirmed viewing that has taken place, with no result recorded. */
const needsResult = l => { const b = booked(l); return !!b && !b.ahead; };
const isStale = (l, today) => { const day = dayColombo(l.date); return !!day && day < daysBefore(today, 14); };
/** A Later lead still unanswered after 2 days counts as WARM. */
const scoreNow = (l, today) => { const day = dayColombo(l.date); return l.priority === 'COLD' && needsReply(l) && day && day < daysBefore(today, 2) ? 'WARM' : l.priority; };
const newHot = (l, today) => needsReply(l) && l.priority === 'HOT' && !isStale(l, today);

/** What to do about a lead now, as [tone, words], or null. The score shows only while the lead is unanswered. */
export function leadBadge(l, today = todayColombo()) {
  if (viewToday(l, today)) return newHot(l, today) ? ['HOT', 'HOT'] : ['TODAY', booked(l) ? 'Viewing today' : 'Asked to view today'];
  if (needsResult(l)) return ['DUE', 'How did it go?'];
  if (isDue(l, today)) return ['DUE', l.followUp === today ? 'Follow up today' : 'Follow-up overdue'];
  const score = needsReply(l) && scoreNow(l, today);
  return score ? [score, priorityLabel(score)] : null;
}
/** The same order as the Agents bot: asked to view today, new HOT leads, due follow-ups, then other unanswered leads: WARM,
 * Later, the longest wait first. Answered with a reminder set, unanswered for over 14 days, answered and closed ones follow. */
export function sortLeads(leads, today = todayColombo()) {
  const rank = l => {
    const score = (PRIORITY_ORDER[scoreNow(l, today)] ?? 3) / 10;
    if (viewToday(l, today)) return 0 + score;
    if (newHot(l, today)) return 1;
    if (needsResult(l) || isDue(l, today)) return 2 + score;
    if (CLOSED.includes(l.status)) return 7;
    if (!needsReply(l)) return l.followUp || booked(l) ? 4 : 6;
    return isStale(l, today) ? 5 : 3 + score;
  };
  const waiting = r => r < 4;
  return leads.map((l, i) => [l, i, rank(l)]).sort((a, b) => a[2] - b[2] || (waiting(a[2]) ? b[1] - a[1] : a[1] - b[1])).map(x => x[0]);
}
export const whatsappLink = phone => {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '94');
  return digits.length >= 9 ? 'https://wa.me/' + digits : '';
};

/** Calls back when the agent returns to the page (another app, tab or window), at most once every `gap` ms. Returns a stop function. */
export function onReturn(callback, gap = 10000, doc = document, win = window, clock = Date.now) {
  let last = clock();
  const back = () => { if (doc.visibilityState !== 'visible' || clock() - last < gap) return; last = clock(); callback(); };
  doc.addEventListener('visibilitychange', back); win.addEventListener('focus', back);
  return () => { doc.removeEventListener('visibilitychange', back); win.removeEventListener('focus', back); };
}
/** Only what the agent changed is sent, so saving a note never wipes a reminder set in Telegram meanwhile. */
export function noteChanges(lead, note, followUp) {
  return { ...(note !== (lead.note || '') && { note }), ...(followUp !== (lead.followUp || '') && { followUp }) };
}

export function createLeadInbox(React, agentCall) {
  const h = React.createElement;
  const niceDate = v => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Colombo' }) : ''; };

  /** The time this buyer chose: who else wants it, and one button to confirm it. Emails go out only after a second tap. */
  function ViewingTime({ time: t, name, busy, onSend }) {
    const [sure, setSure] = React.useState(false), who = name || 'the buyer', others = t.people - 1;
    const tap = (text, onClick, main) => h('button', { type: 'button', className: main ? 'dh-agent-primary' : 'dh-agent-secondary', disabled: busy, onClick }, text);
    if (t.confirmed) return h('div', { className: 'dh-lead-time is-set' },
      h('strong', null, (t.ahead ? 'Confirmed: ' : 'Viewing was ') + t.when),
      h('span', null, !t.ahead ? 'How did it go? Choose below.' : t.answer === 'yes' ? `${who} said they are coming.` : `We ask ${who} by email the day before if they can still come.`),
      t.ahead && (sure ? h('div', { className: 'dh-lead-actions' }, h('span', null, 'The buyer will be told and offered your other free times.'),
        tap('Yes, cancel it', () => onSend('zy')), tap('Keep it', () => setSure(false), true)) : tap('I can’t make it', () => setSure(true))));
    if (t.taken) return h('div', { className: 'dh-lead-time' }, h('strong', null, t.when + ' is taken'), h('span', null, 'You confirmed someone else. ' + (t.told ? 'We emailed this buyer your other free times.' : 'Please offer this buyer another time.')));
    return h('div', { className: 'dh-lead-time' },
      h('strong', null, others > 0 ? `${t.people} people asked for ${t.when}` : 'Asked for ' + t.when),
      h('span', null, sure ? `We will email ${who}${others > 0 ? ` and offer ${others === 1 ? 'the other buyer' : `the other ${others} buyers`} your other free times` : ''}. This time comes off all your listings.`
        : others > 0 ? (t.place === 1 ? 'Best match of the ' + t.people + '. ' : t.place ? `Number ${t.place} of ${t.people}, best match first. ` : '') + 'You choose one person.' : 'It is not booked until you confirm.'),
      sure ? h('div', { className: 'dh-lead-actions' }, tap(busy ? 'Saving…' : 'Yes, confirm', () => onSend('by'), true), tap('Back', () => setSure(false))) : tap('Confirm this time', () => setSure(true), true));
  }

  function LeadCard({ session, lead, onChanged }) {
    const [note, setNote] = React.useState(lead.note || '');
    const [followUp, setFollowUp] = React.useState(lead.followUp || '');
    const [state, setState] = React.useState({ busy: false, message: '' });
    // A newer saved value replaces what is in the box, unless the agent is part-way through changing it.
    const saved = React.useRef({ note: lead.note || '', followUp: lead.followUp || '' });
    React.useEffect(() => {
      const was = saved.current, is = { note: lead.note || '', followUp: lead.followUp || '' };
      setNote(v => v === was.note ? is.note : v); setFollowUp(v => v === was.followUp ? is.followUp : v);
      saved.current = is;
    }, [lead.note, lead.followUp]);
    // Confirming or cancelling moves the card in the list, so the page follows it.
    const card = React.useRef(null), set = !!(lead.time && lead.time.confirmed), wasSet = React.useRef(set);
    React.useEffect(() => {
      if (wasSet.current !== set && state.message && card.current) card.current.scrollIntoView({ block: 'center' });
      wasSet.current = set;
    }, [set]);
    const saveNote = () => {
      const body = noteChanges(lead, note, followUp);
      if (Object.keys(body).length) send(body, 'Saved.'); else setState({ busy: false, message: 'Already saved.', ok: true });
    };
    const send = async (body, done) => {
      setState({ busy: true, message: '', ok: false });
      try {
        const r = await agentCall('leads/update', { session: session.session, leadId: lead.id, ...body });
        setState({ busy: false, message: typeof done === 'function' ? done(r) : done, ok: !(r.emailed === false || r.missed) }); onChanged();
      }
      catch (error) { setState({ busy: false, message: error.message || 'Not saved. Please try again.', ok: false }); }
    };
    const who = lead.name || 'the buyer';
    const sendTime = op => send({ op }, r => op === 'by'
      ? (r.emailed === false ? `Confirmed, but we could not email ${who}. Please tell them yourself.` : `Confirmed. We emailed ${who}.`) +
        (r.others ? ` ${r.others} other ${r.others === 1 ? 'buyer was' : 'buyers were'} offered your other free times.` : '') + (r.missed ? ` ${r.missed} could not be emailed, so please message them.` : '') +
        (lead.time && /Video viewing/.test(lead.about || '') ? ' Now send your video call link.' : ' Now send the address and directions.')
      : r.emailed === false ? `Cancelled, but we could not email ${who}. Please tell them yourself.` : `Cancelled. We told ${who}.`);
    const wa = whatsappLink(lead.phone), badge = leadBadge(lead);
    return h('li', { ref: card, className: 'dh-lead', 'data-due': isDue(lead) || undefined },
      h('div', { className: 'dh-lead-top' },
        h('strong', null, lead.erased ? 'Details erased' : lead.name || 'No name'),
        badge && h('span', { className: 'dh-lead-priority', 'data-priority': badge[0] }, badge[1]),
        h('span', { className: 'dh-lead-stage' }, LEAD_STAGES[lead.status] || lead.status),
        h('span', { className: 'dh-agent-meta' }, niceDate(lead.date))),
      h('p', { className: 'dh-agent-meta' }, [lead.about, lead.budget && 'Budget: ' + lead.budget, lead.preferredDate && 'Wants: ' + lead.preferredDate + (lead.preferredTime ? ', ' + lead.preferredTime : '')].filter(Boolean).join(' · ')),
      !lead.erased && lead.time && h(ViewingTime, { key: lead.time.confirmed + lead.time.when, time: lead.time, name: lead.name, busy: state.busy, onSend: sendTime }),
      lead.message && h('p', { className: 'dh-lead-message' }, lead.message),
      !lead.erased && h('div', { className: 'dh-lead-actions' },
        lead.phone && h('a', { className: 'dh-agent-secondary', href: 'tel:' + lead.phone }, 'Call'),
        wa && h('a', { className: 'dh-agent-secondary', href: wa, target: '_blank', rel: 'noopener noreferrer' }, 'WhatsApp'),
        lead.email && h('a', { className: 'dh-agent-secondary', href: 'mailto:' + lead.email }, 'Email')),
      !lead.erased && lead.next.length > 0 && !(booked(lead) && booked(lead).ahead) && h('div', { className: 'dh-lead-steps' }, h('span', { className: 'dh-agent-meta' }, 'Mark as:'),
        lead.next.map(op => h('button', { key: op, type: 'button', disabled: state.busy, onClick: () => send({ op }, 'Saved.') }, STEP_LABELS[op]))),
      !lead.erased && h('details', { className: 'dh-lead-notes' },
        h('summary', null, lead.note || lead.followUp ? 'Note and follow-up' + (lead.followUp ? ' · ' + niceDate(lead.followUp) : '') : 'Add a note or follow-up date'),
        h('label', null, 'Private note', h('textarea', { rows: 2, maxLength: 1000, value: note, onChange: e => setNote(e.target.value) })),
        h('label', null, 'Follow up on', h('input', { type: 'date', value: followUp, onChange: e => setFollowUp(e.target.value) })),
        h('p', { className: 'dh-agent-meta' }, 'With Telegram connected, you get a reminder that morning.'),
        h('button', { type: 'button', className: 'dh-agent-secondary', disabled: state.busy, onClick: saveNote }, 'Save note')),
      state.message && h('p', { key: 'state', className: state.ok ? 'dh-confirm is-ok' : 'dh-confirm is-error', role: state.ok ? 'status' : 'alert' }, state.message));
  }

  return function LeadInbox({ session }) {
    const [data, setData] = React.useState({ loading: true, leads: [], message: '' });
    const [filter, setFilter] = React.useState('open');
    const [tick, setTick] = React.useState({ n: 0, quiet: false });
    const reload = quiet => setTick(t => ({ n: t.n + 1, quiet }));
    React.useEffect(() => onReturn(() => reload(true)), []);
    React.useEffect(() => {
      let live = true;
      agentCall('leads', { session: session.session })
        .then(r => { if (live) setData({ loading: false, leads: r.leads || [], message: '' }); })
        // A failed refresh in the background keeps the leads already on screen.
        .catch(error => { if (live) setData(o => tick.quiet && o.leads.length && error.code !== 'SIGNED_OUT' ? o : { ...o, loading: false, message: error.message }); });
      return () => { live = false; };
    }, [session.session, tick]);
    const groups = {
      open: ['Open', l => !CLOSED.includes(l.status)], reply: ['Need reply', needsReply], due: ['Follow-up due', l => isDue(l)],
      won: ['Deals', l => l.status === 'deal'], all: ['All', () => true] };
    const shown = sortLeads(data.leads.filter(groups[filter][1]));
    return h('section', { className: 'dh-lead-inbox', 'aria-label': 'Your leads' },
      h('h2', { className: 'dh-agent-h2' }, 'Your leads'),
      data.loading ? h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your leads…')
        : data.message ? h('p', { role: 'alert', className: 'dh-agent-error' }, data.message)
        : !data.leads.length ? h('div', { className: 'dh-agent-empty' }, h('p', null, 'No enquiries yet.'), h('p', null, 'Buyer enquiries about your listings and profile appear here.'))
        : h(React.Fragment, null,
            h('div', { className: 'dh-lead-filters' }, Object.entries(groups).map(([key, [label, test]]) =>
              h('button', { key, type: 'button', 'aria-pressed': filter === key, onClick: () => setFilter(key) }, `${label} (${data.leads.filter(test).length})`))),
            shown.length ? h('ul', { className: 'dh-lead-list' }, shown.map(lead => h(LeadCard, { key: lead.id, session, lead, onChanged: () => reload(false) })))
              : h('p', { className: 'dh-agent-meta' }, 'Nothing here.')));
  };
}
