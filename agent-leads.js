/* The "Your leads" panel on the agent dashboard: enquiries about the agent's own listings and profile, the stage of
 * each, one-tap contact, and a private note with a follow-up date. Backend: AgentLeads.gs via agents/leads. */
import { localTime, theirTime, placeName, sameTime, threeTimes, threeText } from './time-zones.js?v=20261223-tz1';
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
// One formatter for the whole page: making a new one for every date was the slowest part of sorting many leads.
const COLOMBO_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo' });
export const todayColombo = (now = new Date()) => COLOMBO_DAY.format(now);
export const isDue = (lead, today = todayColombo()) => !!lead.followUp && lead.followUp <= today && !CLOSED.includes(lead.status);
export const needsReply = lead => lead.status === 'new' || lead.status === 'follow-up';

const booked = l => l.status === 'viewing booked' && l.time && l.time.confirmed ? l.time : null;
/** 'agent' or 'buyer' cancelled the viewing and no new time is chosen yet; the lead still holds the old time. */
const cancelled = l => !l.erased && !CLOSED.includes(l.status) && !VIEWED.includes(l.status) && l.cancelled || '';
/** A confirmed viewing today, or an unanswered wish to view today. */
const viewToday = (l, today) => { const b = booked(l); return b ? b.ahead && dayColombo(b.start) === today : !CLOSED.includes(l.status) && !cancelled(l) && l.preferredDate === today && !VIEWED.includes(l.status); };
/** A confirmed viewing that has taken place, with no result recorded. */
const needsResult = l => { const b = booked(l); return !!b && !b.ahead; };
const isStale = (l, today) => { const day = dayColombo(l.date); return !!day && day < daysBefore(today, 14); };
/** A Later lead still unanswered after 2 days counts as WARM. */
const scoreNow = (l, today) => { const day = dayColombo(l.date); return l.priority === 'COLD' && needsReply(l) && day && day < daysBefore(today, 2) ? 'WARM' : l.priority; };
const newHot = (l, today) => needsReply(l) && l.priority === 'HOT' && !isStale(l, today);
/** Unanswered for over 2 weeks: it sorts after the fresh leads, so it no longer shows its score. */
export const isOld = (l, today = todayColombo()) => needsReply(l) && isStale(l, today);
/** The colour of a lead card's edge: its score, or grey once it is old. */
export const scoreEdge = (l, today = todayColombo()) => isOld(l, today) ? 'OLD' : l.priority || undefined;

/** What to do about a lead now, as [tone, words], or null. The score shows only while the lead is unanswered. */
export function leadBadge(l, today = todayColombo()) {
  if (viewToday(l, today)) return newHot(l, today) ? ['HOT', 'HOT'] : ['TODAY', booked(l) ? 'Viewing today' : 'Asked to view today'];
  if (needsResult(l)) return ['DUE', 'How did it go?'];
  if (cancelled(l) && !needsReply(l)) return [isDue(l, today) ? 'DUE' : 'OLD', 'Viewing cancelled'];
  if (isDue(l, today)) return ['DUE', l.followUp === today ? 'Follow up today' : 'Follow-up overdue'];
  if (isOld(l, today)) return ['OLD', 'Over 2 weeks old'];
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
/** The Pipeline tab's guide: what to do next, step by step, in the same order as the Agents bot. Each open lead sits in
 * the first step it fits; inside a step the order is sortLeads' (HOT first, then the longest wait). */
export function nextSteps(leads, today = todayColombo()) {
  const order = sortLeads(leads.filter(l => !l.erased), today), used = new Set();
  const take = test => order.filter(l => !used.has(l) && test(l)).map(l => (used.add(l), l));
  const steps = [
    ['today', 'Viewings today', 'Be ready on time, and call if the buyer is running late.', take(l => viewToday(l, today))],
    ['reply', 'Reply to new buyers', 'HOT buyers first, then whoever has waited longest.', take(needsReply)],
    ['result', 'Say how each viewing went', 'Mark whether the buyer came, and any offer.', take(needsResult)],
    ['due', 'Follow up today', 'The follow-up dates you set.', take(l => isDue(l, today))],
    ['offer', 'Move offers forward', 'After a viewing, ask about an offer. After an offer, agree the deal.', take(l => ['viewing done', 'offer made'].includes(l.status))],
  ].filter(s => s[3].length).map(([key, title, hint, list]) => ({ key, title, hint, leads: list }));
  const coming = order.filter(l => !used.has(l) && booked(l) && booked(l).ahead).sort((a, b) => (a.time.start || 0) - (b.time.start || 0));
  coming.forEach(l => used.add(l));
  const waiting = order.filter(l => !used.has(l) && !CLOSED.includes(l.status) && l.status !== 'did not come').length;
  return { steps, coming, waiting };
}
/** The leads that need the agent, one queue in the guide's order: viewings today, new buyers, viewing results,
 * follow-ups due, then offers to move forward. */
export function replyQueue(leads, today = todayColombo()) {
  return nextSteps(leads, today).steps.flatMap(s => s.leads.map(lead => ({ lead, step: s.key })));
}
/** How long a new buyer has waited, from the enquiry time: "5 min", "3 hours", "2 days". Empty if unknown. */
export function waitText(lead, now = Date.now()) {
  const raw = String(lead.date || ''), t = Date.parse(raw);
  if (!Number.isFinite(t)) return '';
  const mins = Math.max(0, Math.round((now - t) / 60000));
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw) || mins >= 1440) { const d = Math.max(1, Math.round(mins / 1440)); return d + (d === 1 ? ' day' : ' days'); }
  return mins < 60 ? Math.max(1, mins) + ' min' : Math.round(mins / 60) + (Math.round(mins / 60) === 1 ? ' hour' : ' hours');
}
/** "Today", "Yesterday" or "5 days ago", for how long a buyer has waited. */
export function waitedFor(lead, today = todayColombo()) {
  const day = dayColombo(lead.date); if (!day) return '';
  const n = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(day + 'T00:00:00Z')) / 864e5);
  return n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : n + ' days ago';
}
/** visit, video or question: how the buyer wants to see the home. */
export const leadType = lead => /Video viewing/.test(lead.about || '') ? 'video' : /Wants to view/.test(lead.about || '') ? 'visit' : 'question';
export const whatsappLink = (phone, text) => {
  const digits = String(phone || '').replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '94');
  return digits.length >= 9 ? 'https://wa.me/' + digits + (text ? '?text=' + encodeURIComponent(text) : '') : '';
};
const dayWords = day => { const t = Date.parse(day + 'T00:00:00Z');
  return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) : day; };
/** The first WhatsApp message, ready for the agent to change and send themselves. DwellHunt never sends it. */
export function whatsappText(lead, agent = {}) {
  const first = String(lead.name || '').trim().split(/\s+/)[0];
  const about = String(lead.about || ''), video = /Video viewing/.test(about), home = about.replace(/ · .*$/, '').trim();
  const me = agent.name ? 'this is ' + agent.name + (agent.agency && agent.agency !== agent.name ? ' from ' + agent.agency : '') : '';
  const theirs = lead.time && lead.time.start ? theirTime(lead.time.start, lead.zone) : '';
  const when = lead.time && lead.time.when ? lead.time.when + (theirs ? ' in Sri Lanka, which is ' + theirs : '')
    : lead.preferredDate ? dayWords(lead.preferredDate) + (lead.preferredTime ? ', ' + lead.preferredTime : '') : '';
  const set = lead.time && lead.time.confirmed ? lead.time : null; // a confirmed time is not asked about again
  return [`Hello${first ? ' ' + first : ''}${me ? ', ' + me : ''}.`,
    home && home !== 'Your profile' ? `Thank you for asking about "${home}" on DwellHunt.` : 'Thank you for contacting me on DwellHunt.',
    video && !set ? 'I can show it to you on a video call.' : '',
    set ? (set.ahead ? `Your ${video ? 'video call' : 'visit'} is confirmed for ${when}.` : `Your ${video ? 'video call' : 'visit'} was on ${when}. Would you like to talk about it?`)
      : when && cancelled(lead) ? `Your viewing on ${when} was cancelled. Which other time would suit you?`
      : when ? `You asked for ${when}. Does that still suit you?` : home && home !== 'Your profile' ? 'When would you like to see it?' : 'How can I help you?',
    'You can reply here or call me.'].filter(Boolean).join(' ');
}

/** Stages where a buyer may still need times to choose from (Apps Script AgentTimes.gs DH_THREE_STAGES). */
const THREE_STAGES = ['new', 'follow-up', 'contacted', 'no answer', 'did not come'];
export const canSendTimes = (lead, free) => !!free && !lead.erased && !!(lead.phone || lead.email) && THREE_STAGES.includes(lead.status) && !(lead.time && lead.time.confirmed);
/** The free times without the one this buyer asked for, as in Apps Script dhThreeOthers_. */
function otherTimes(lead, free) {
  const type = leadType(lead), m = /^(\d{1,2}):(00|30) (am|pm)$/.exec(lead.preferredTime || '');
  if (!m || type === 'question') return free;
  const long = kind => (kind === 'visit' ? 60 : 30) * 60000, start = Date.parse(lead.preferredDate + 'T00:00:00+05:30') + ((m[1] % 12 + (m[3] === 'pm' ? 12 : 0)) * 60 + Number(m[2])) * 60000;
  const keep = kind => x => !(Date.parse(x) < start + long(type) && start < Date.parse(x) + long(kind));
  return { ...free, slots: free.slots.filter(keep('video')), visitSlots: free.visitSlots.filter(keep('visit')) };
}
/** Three of the agent's free times for this buyer, the message in the buyer's own time, and where it opens. */
export function threeForLead(lead, agent, free, now = Date.now()) {
  const home = String(lead.about || '').replace(/ · .*$/, '').trim(), pick = threeTimes(leadType(lead), lead.zone, otherTimes(lead, free), now);
  const text = pick.times.length ? threeText(agent || {}, lead.name, home === 'Your profile' ? '' : home, lead.zone, pick) : '';
  const wa = text && whatsappLink(lead.phone, text);
  return { ...pick, text, whatsapp: !!wa, link: wa || (text && lead.email ? `mailto:${lead.email}?subject=${encodeURIComponent('Times to choose from')}&body=${encodeURIComponent(text)}` : '') };
}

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

/** The agent's leads, loaded once and shared by the Leads, Pipeline and Analytics tabs. reload(true) keeps what is on screen if it fails. */
export function createLeadStore(React, agentCall) {
  return function useLeads(session) {
    const [data, setData] = React.useState({ loading: true, leads: [], message: '' });
    const [tick, setTick] = React.useState({ n: 0, quiet: false });
    const reload = quiet => setTick(t => ({ n: t.n + 1, quiet }));
    React.useEffect(() => onReturn(() => reload(true)), []);
    React.useEffect(() => {
      if (!session.session) return;
      let live = true;
      agentCall('leads', { session: session.session })
        .then(r => { if (live) setData({ loading: false, leads: r.leads || [], free: r.free, message: '' }); })
        // A failed refresh in the background keeps the leads already on screen.
        .catch(error => { if (live) setData(o => tick.quiet && o.leads.length && error.code !== 'SIGNED_OUT' ? o : { ...o, loading: false, message: error.message }); });
      return () => { live = false; };
    }, [session.session, tick]);
    return { data, reload };
  };
}

export function createLeadInbox(React, agentCall) {
  const h = React.createElement;
  const useLeads = createLeadStore(React, agentCall);
  const niceDate = v => { const t = Date.parse(v); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Colombo' }) : ''; };

  /** The time this buyer chose: who else wants it, and one button to confirm it. Emails go out only after a second tap. */
  function ViewingTime({ time: t, name, video, busy, onSend }) {
    const [sure, setSure] = React.useState(false), who = name || 'the buyer', others = t.people - 1;
    const theirs = t.theirs && h('span', { className: 'dh-lead-theirs' }, `For the buyer: ${t.theirs}`);
    const tap = (text, onClick, main) => h('button', { type: 'button', className: main ? 'dh-agent-primary' : 'dh-agent-secondary', disabled: busy, onClick }, text);
    if (t.confirmed) return h('div', { className: 'dh-lead-time is-set' },
      h('strong', null, (t.ahead ? 'Confirmed: ' : 'Viewing was ') + t.when), theirs,
      h('span', null, !t.ahead ? 'How did it go? Choose below.' : t.answer === 'yes' ? `${who} said they ${video ? 'will join' : 'are coming'}.` : `We ask ${who} by email the day before if they can still ${video ? 'join' : 'come'}.`),
      t.ahead && (sure ? h('div', { className: 'dh-lead-actions' }, h('span', null, 'The buyer will be told and offered your other free times.'),
        tap('Yes, cancel it', () => onSend('zy')), tap('Keep it', () => setSure(false), true)) : tap('I can’t make it', () => setSure(true))));
    if (t.taken) return h('div', { className: 'dh-lead-time' }, h('strong', null, t.when + ' is taken'), h('span', null, 'You confirmed someone else. ' + (t.told ? 'We emailed this buyer your other free times.' : 'Please offer this buyer another time.')));
    return h('div', { className: 'dh-lead-time' },
      h('strong', null, others > 0 ? `${t.people} people asked for ${t.when}` : 'Asked for ' + t.when), theirs,
      h('span', null, sure ? `We will email ${who}${others > 0 ? ` and offer ${others === 1 ? 'the other buyer' : `the other ${others} buyers`} your other free times` : ''}. This time comes off all your listings.`
        : others > 0 ? (t.place === 1 ? 'Best match of the ' + t.people + '. ' : t.place ? `Number ${t.place} of ${t.people}, best match first. ` : '') + 'You choose one person.' : 'It is not booked until you confirm.'),
      sure ? h('div', { className: 'dh-lead-actions' }, tap(busy ? 'Saving…' : 'Yes, confirm', () => onSend('by'), true), tap('Back', () => setSure(false))) : tap('Confirm this time', () => setSure(true), true));
  }

  /** The viewing was cancelled and the buyer has not chosen a new time yet. */
  function CancelledTime({ lead }) {
    const who = lead.name || 'The buyer';
    return h('div', { className: 'dh-lead-time' },
      h('strong', null, 'Cancelled: ' + dayWords(lead.preferredDate) + (lead.preferredTime ? ', ' + lead.preferredTime : '')),
      h('span', null, (cancelled(lead) === 'agent' ? 'You cancelled this viewing. ' : `${who} cancelled this viewing. `) + 'Nothing is booked now.'),
      h('span', null, lead.email ? `${who} can choose a new time from our email. You can also send your free times.` : 'Please offer another time.'));
  }

  /** Three free times to look at first; the agent then opens WhatsApp (or email) with the message ready, and sends it. */
  function SendTimes({ lead, agent, free }) {
    const [open, setOpen] = React.useState(false), t = open ? threeForLead(lead, agent, free) : null, what = t && (t.kind === 'video' ? 'video call' : 'visit');
    return h('div', { className: 'dh-lead-three' },
      h('button', { type: 'button', className: 'dh-agent-secondary', 'aria-expanded': open, onClick: () => setOpen(!open) }, open ? 'Hide times' : lead.time && !lead.time.confirmed && !lead.time.taken ? 'Can’t make it? Send 3 times' : 'Send 3 times'),
      open && (t.times.length ? h('div', { className: 'dh-lead-time' },
        h('strong', null, t.times.length === 1 ? `Your free ${what} time` : `Your free ${what} times`),
        h('ol', null, t.times.map(iso => { const ms = Date.parse(iso), at = localTime(ms, 'Asia/Colombo'), theirs = theirTime(ms, lead.zone);
          return h('li', { key: iso }, `${at.date}, ${at.time}`, theirs && h('span', { className: 'dh-lead-theirs' }, ` · ${theirs}`)); })),
        h('span', null, lead.zone ? 'You can change the message before you send it. Nothing is booked yet.' : 'We do not know this buyer’s time zone, so the message says Sri Lanka time. Nothing is booked yet.'),
        h('a', { className: 'dh-agent-primary', href: t.link, ...(t.whatsapp ? { target: '_blank', rel: 'noopener noreferrer' } : {}) }, t.whatsapp ? 'Open WhatsApp' : 'Open email'))
        : h('p', { className: 'dh-agent-meta', role: 'status' }, t.free ? `All your free ${what} times are at night in ${placeName(lead.zone || 'Asia/Colombo')}. Please add other times under Times.` : `You have no free ${what} times to send. Please set them under Times first.`)));
  }

  function LeadCard({ session, lead, free, onChanged, focused }) {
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
    // Opened from the Pipeline tab: the page goes straight to this lead.
    React.useEffect(() => { if (focused && card.current) card.current.scrollIntoView({ block: 'center' }); }, [focused]);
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
    const wa = whatsappLink(lead.phone, whatsappText(lead, session && session.agent)), badge = leadBadge(lead);
    return h('li', { ref: card, className: 'dh-lead', 'data-score': scoreEdge(lead), 'data-focus': focused || undefined, 'data-due': isDue(lead) || undefined },
      h('div', { className: 'dh-lead-top' },
        h('strong', null, lead.erased ? 'Details erased' : lead.name || 'No name'),
        badge && h('span', { className: 'dh-lead-priority', 'data-priority': badge[0] }, badge[1]),
        h('span', { className: 'dh-lead-stage' }, LEAD_STAGES[lead.status] || lead.status),
        h('span', { className: 'dh-agent-meta' }, niceDate(lead.date))),
      h('p', { className: 'dh-agent-meta' }, [lead.about, lead.budget && 'Budget: ' + lead.budget, lead.preferredDate && !lead.time && !cancelled(lead) && 'Wants: ' + lead.preferredDate + (lead.preferredTime ? ', ' + lead.preferredTime : ''),
        !lead.erased && lead.zone && !sameTime(Date.now(), lead.zone) && `${placeName(lead.zone)} time, ${localTime(Date.now(), lead.zone).time} there now`].filter(Boolean).join(' · ')),
      !lead.erased && lead.time && h(ViewingTime, { key: lead.time.confirmed + lead.time.when, time: lead.time, name: lead.name, video: leadType(lead) === 'video', busy: state.busy, onSend: sendTime }),
      !lead.time && cancelled(lead) && lead.preferredDate && h(CancelledTime, { lead }),
      lead.message && h('p', { className: 'dh-lead-message' }, lead.message),
      !lead.erased && h('div', { className: 'dh-lead-actions' },
        lead.phone && h('a', { className: 'dh-agent-secondary', href: 'tel:' + lead.phone }, 'Call'),
        wa && h('a', { className: 'dh-agent-secondary', href: wa, target: '_blank', rel: 'noopener noreferrer', title: 'Opens WhatsApp with a message ready. You can change it before sending.' }, 'WhatsApp'),
        lead.email && h('a', { className: 'dh-agent-secondary', href: 'mailto:' + lead.email }, 'Email')),
      canSendTimes(lead, free) && h(SendTimes, { lead, agent: session && session.agent, free }),
      !lead.erased && lead.next.length > 0 && !(booked(lead) && booked(lead).ahead) && h('div', { className: 'dh-lead-steps' }, h('span', { className: 'dh-agent-meta' }, 'Mark as:'),
        lead.next.map(op => h('button', { key: op, type: 'button', disabled: state.busy, onClick: () => send({ op }, 'Saved.') }, STEP_LABELS[op]))),
      !lead.erased && h('details', { className: 'dh-lead-notes' },
        h('summary', null, lead.note || lead.followUp ? 'Note and follow-up' + (lead.followUp ? ' · ' + niceDate(lead.followUp) : '') : 'Add a note or follow-up date'),
        h('label', null, 'Private note', h('textarea', { rows: 2, maxLength: 1000, value: note, onChange: e => setNote(e.target.value) })),
        h('label', null, 'Follow up on', h('input', { type: 'date', value: followUp, onChange: e => setFollowUp(e.target.value) })),
        h('p', { className: 'dh-agent-meta' }, 'If Telegram is on, we remind you that morning.'),
        h('button', { type: 'button', className: 'dh-agent-secondary', disabled: state.busy, onClick: saveNote }, 'Save note')),
      state.message && h('p', { key: 'state', className: state.ok ? 'dh-confirm is-ok' : 'dh-confirm is-error', role: state.ok ? 'status' : 'alert' }, state.message));
  }

  /** store = shared leads from the dashboard; without one, the inbox loads its own. focus = a lead to show first. */
  const LIST_STEP = 30;
  // The lead's type, shown after the listing name (Apps Script AgentLeads.gs DH_AGENT_LEAD_VIEWING). One score, one order; this only narrows the list.
  const LEAD_TYPES = { any: 'All types', visit: 'Visits', video: 'Video calls', question: 'Questions' };
  const STEP_WORDS = { today: 'Viewing today', reply: 'New buyer', result: 'Say how the viewing went', due: 'Follow-up due', offer: 'Ask about an offer' };
  const stepWords = q => q.step === 'due' && cancelled(q.lead) ? 'Viewing cancelled' : STEP_WORDS[q.step];
  const NavArrow = ({ back }) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' },
    h('path', { d: back ? 'M19 12H5' : 'M5 12h14' }), h('path', { d: back ? 'm12 19-7-7 7-7' : 'm12 5 7 7-7 7' }));
  /** The one lead to deal with now, full size, with the next few names under it. */
  function ReplyNext({ session, data, reload, onAll }) {
    const [pos, setPos] = React.useState(0);
    const [dir, setDir] = React.useState('next');
    const order = React.useMemo(() => replyQueue(data.leads), [data.leads]);
    // A lead the agent dealt with leaves the queue, so the same place now shows the next one.
    const at = Math.min(pos, Math.max(0, order.length - 1));
    const top = order[at];
    const goTo = n => { setDir(n < at ? 'back' : 'next'); setPos(n); };
    if (!top) {
      const g = nextSteps(data.leads);
      return h('div', { className: 'dh-next-done' },
        h('h3', null, 'You’re up to date'),
        h('p', null, 'No buyer is waiting for you right now. We’ll tell you on Telegram when a new one asks.'),
        g.coming.length > 0 && h('p', null, 'Next viewing: ' + (g.coming[0].name || 'a buyer') + ', ' + g.coming[0].time.when + '.'),
        h('button', { type: 'button', className: 'dh-agent-secondary', onClick: onAll }, 'See all leads'));
    }
    const wait = top.step === 'reply' ? waitText(top.lead) : '';
    const late = wait && !/min$/.test(wait);
    return h('div', { className: 'dh-next' },
      h('div', { className: 'dh-next-head' },
        h('p', { className: 'dh-next-label' }, 'Reply next'),
        h('div', { className: 'dh-next-nav' },
          h('button', { type: 'button', className: 'dh-next-arrow is-back', disabled: at === 0, onClick: () => goTo(at - 1), 'aria-label': 'Previous buyer' }, h(NavArrow, { back: true })),
          h('p', { className: 'dh-next-count', 'aria-live': 'polite' }, `${at + 1} of ${order.length}`),
          h('button', { type: 'button', className: 'dh-next-arrow', disabled: at >= order.length - 1, onClick: () => goTo(at + 1), 'aria-label': 'Next buyer' }, h(NavArrow, {})))),
      h('p', { className: 'dh-next-why' }, stepWords(top),
        wait && h('span', { className: late ? 'dh-next-wait is-late' : 'dh-next-wait' }, ' · waiting ' + wait)),
      h('ul', { className: 'dh-lead-list', 'data-dir': dir }, h(LeadCard, { key: top.lead.id, session, lead: top.lead, free: data.free, focused: false, onChanged: () => reload(false) })),
      at < order.length - 1 && h('div', { className: 'dh-next-then' }, h('p', null, 'Then'),
        h('ol', null, order.slice(at + 1, at + 4).map((q, i) => h('li', { key: q.lead.id, 'data-score': scoreEdge(q.lead) },
          h('button', { type: 'button', onClick: () => goTo(at + 1 + i) },
            h('b', null, q.lead.name || 'No name'), h('span', null, stepWords(q)))))),
        order.length - at > 4 && h('p', { className: 'dh-next-more' }, `and ${order.length - at - 4} more`)));
  }

  return function LeadInbox({ session, store, focus }) {
    const own = useLeads(store ? { session: '' } : session);
    const { data, reload } = store || own;
    const [filter, setFilter] = React.useState('open'), [kind, setKind] = React.useState('any');
    const [mode, setMode] = React.useState('next');
    // Sorted once per load; each filter keeps that order.
    const sorted = React.useMemo(() => sortLeads(data.leads), [data.leads]);
    // Cards are added 30 at a time: a full card for each of hundreds of leads made the list slow to open.
    const [limit, setLimit] = React.useState(LIST_STEP);
    React.useEffect(() => { setLimit(LIST_STEP); }, [filter, kind, mode]);
    React.useEffect(() => { if (focus) { setFilter('all'); setKind('any'); setMode('all'); } }, [focus]);
    if (mode === 'next' && !data.loading && !data.message && data.leads.length) {
      return h('section', { className: 'dh-lead-inbox', 'aria-label': 'Your leads' },
        h(ReplyNext, { session, data, reload, onAll: () => setMode('all') }),
        h('button', { type: 'button', className: 'dh-next-switch', onClick: () => setMode('all') }, `See all ${data.leads.length} leads`));
    }
    const groups = {
      open: ['Open', l => !CLOSED.includes(l.status)], reply: ['Need reply', needsReply], due: ['Follow-up due', l => isDue(l)],
      won: ['Deals', l => l.status === 'deal'], all: ['All', () => true] };
    const inGroup = sorted.filter(groups[filter][1]), shown = kind === 'any' ? inGroup : inGroup.filter(l => leadType(l) === kind);
    const upTo = Math.max(limit, focus ? shown.findIndex(l => l.id === focus) + 1 : 0), visible = shown.slice(0, upTo);
    return h('section', { className: 'dh-lead-inbox', 'aria-label': 'Your leads' },
      h('div', { className: 'dh-next-head' }, h('h2', { className: 'dh-agent-h2' }, 'All your leads'),
        data.leads.length > 0 && h('button', { type: 'button', className: 'dh-next-switch', onClick: () => setMode('next') }, 'Back to reply next')),
      data.loading ? h('p', { className: 'dh-agent-lead', role: 'status' }, 'Loading your leads…')
        : data.message ? h('p', { role: 'alert', className: 'dh-agent-error' }, data.message)
        : !data.leads.length ? h('div', { className: 'dh-agent-empty' }, h('p', null, 'No enquiries yet.'), h('p', null, 'When a buyer asks about your homes or your profile, you’ll see it here.'))
        : h(React.Fragment, null,
            h('div', { className: 'dh-lead-filters' }, Object.entries(groups).map(([key, [label, test]]) =>
              h('button', { key, type: 'button', 'aria-pressed': filter === key, onClick: () => setFilter(key) }, `${label} (${data.leads.filter(test).length})`))),
            h('div', { className: 'dh-lead-filters dh-lead-types', role: 'group', 'aria-label': 'Type of enquiry' }, Object.entries(LEAD_TYPES).map(([key, label]) =>
              h('button', { key, type: 'button', 'aria-pressed': kind === key, onClick: () => setKind(key) },
                `${label} (${key === 'any' ? inGroup.length : inGroup.filter(l => leadType(l) === key).length})`))),
            shown.length ? h('ul', { className: 'dh-lead-list' }, visible.map((lead, n) => h(React.Fragment, { key: lead.id },
              isOld(lead) && !(n > 0 && isOld(visible[n - 1])) && h('li', { className: 'dh-lead-divider' }, 'Older than 2 weeks, still not answered'),
              h(LeadCard, { session, lead, free: data.free, focused: focus === lead.id, onChanged: () => reload(false) }))))
              : h('p', { className: 'dh-agent-meta' }, 'Nothing here.'),
            shown.length > visible.length && h('button', { type: 'button', className: 'dh-agent-secondary dh-lead-more', onClick: () => setLimit(upTo + LIST_STEP) },
              `Show ${Math.min(LIST_STEP, shown.length - visible.length)} more (${shown.length - visible.length} left)`)));
  };
}
