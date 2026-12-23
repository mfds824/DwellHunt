/* An approved agent's own viewing times: usual hours, busy half-hours, booking rules and the times Daywise picked.
 * Once the agent chooses to share them, buyers see the free start times on the agent's listings (never why a time is busy).
 * A buyer's choice is only a request: the agent confirms it. One row per agent, no buyer details.
 * Gateway action: agent_times (op "get" or "save"). Dates and times are Sri Lanka time; times are minutes after midnight. */
var DH_AGENT_TIMES_SHEET = 'DwellHunt_Agent_Times';
var DH_AGENT_TIMES_COLUMNS = ['Agent ID', 'Times', 'Updated At'];
var DH_AGENT_TIMES_AHEAD = 14, DH_AGENT_ASKED_DAYS = 28;

function dhAgentTimesSheet_() { return sheet(DH_AGENT_TIMES_SHEET, DH_AGENT_TIMES_COLUMNS); }
function dhAgentTimesDay_(offset) { return new Date(Date.now() + 5.5 * 3600000 + offset * 86400000).toISOString().slice(0, 10); }

/** Keeps only known fields with sensible values; past days and days too far ahead are dropped. Bad input is refused. */
function dhAgentTimesClean_(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t)) fail('INVALID_REQUEST', 422, ['times']);
  const from = dhAgentTimesDay_(0), to = dhAgentTimesDay_(DH_AGENT_TIMES_AHEAD);
  const dayOk = d => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= from && d <= to;
  const half = (m, a, b) => Number.isInteger(m) && m % 30 === 0 && m >= a && m <= b;
  const pick = (v, list, usual) => list.indexOf(v) >= 0 ? v : usual;
  if (!Array.isArray(t.hours) || t.hours.length !== 7 || !t.hours.every(x => x && half(x.from, 420, 1200) && half(x.to, 480, 1260) && x.to - x.from >= 60)) fail('INVALID_REQUEST', 422, ['hours']);
  const kinds = { video: !!(t.kinds && t.kinds.video === true), visit: !!(t.kinds && t.kinds.visit === true) };
  if (!kinds.video && !kinds.visit) fail('INVALID_REQUEST', 422, ['kinds']);
  const busy = (Array.isArray(t.busy) ? t.busy : []).map(String).filter((k, i, all) =>
    /^\d{4}-\d{2}-\d{2}-\d{3,4}$/.test(k) && dayOk(k.slice(0, 10)) && half(Number(k.slice(11)), 420, 1230) && all.indexOf(k) === i).slice(0, 450);
  const plan = !Array.isArray(t.plan) ? null : t.plan.filter(x => x && dayOk(String(x.d)) && half(x.s, 420, 1230) && (x.k === 'video' || x.k === 'visit')).slice(0, 90)
    .map(x => ({ d: x.d, s: x.s, k: x.k }));
  return { share: t.share === true, hours: t.hours.map(x => ({ on: x.on === true, from: x.from, to: x.to })), kinds, busy, plan,
    gap: pick(t.gap, [0, 30, 60, 90], 60), notice: pick(t.notice, [3, 6, 12], 3), cap: pick(t.cap, [2, 3, 4, 5, 6, 8, 10, 12], 5) };
}

/** The areas of the agent's live listings, with how many viewings buyers asked for there in the last 4 weeks. */
function dhAgentAreas_(agentId) {
  const oc = dhOwnerCol_, c = dhLeadCol_, refs = {}, areas = {}, since = Date.now() - DH_AGENT_ASKED_DAYS * 86400000;
  dhOwnerRows_(dhOwnerSheet_()).forEach(r => {
    const area = clean(String(r[oc('City')] || '').replace(/[|<>]/g, ' '), 60);
    if (r[oc('Agent ID')] !== agentId || r[oc('Status')] !== 'published' || !area) return;
    refs[r[oc('Reference')]] = area;
    areas[area] = areas[area] || { area, listings: 0, asked: 0 };
    areas[area].listings++;
  });
  dhLeadRows_(dhLeadSheet_()).forEach(r => {
    const area = Object.prototype.hasOwnProperty.call(refs, r[c('Property ID')]) ? refs[r[c('Property ID')]] : '';
    if (area && ['video_viewing', 'schedule_tour'].indexOf(r[c('Customer Type')]) >= 0 && Date.parse(r[c('Date')]) >= since) areas[area].asked++;
  });
  return Object.keys(areas).map(k => areas[k]).sort((a, b) => b.asked + b.listings - a.asked - a.listings || (a.area < b.area ? -1 : 1)).slice(0, 12);
}

/** The agent's free start times on one of their live listings, as UTC start times: { slots (video calls), visitSlots }, or null when
 * the listing is not an agent's. Empty until the agent shares them. Times saved before sharing existed stay private. */
function dhAgentSlotsPublic_(reference) {
  const oc = dhOwnerCol_, row = dhOwnerRows_(dhOwnerSheet_()).find(r => r[oc('Reference')] === reference), id = row ? row[oc('Agent ID')] : '';
  if (!id) return null;
  const agent = dhAgentRows_(dhAgentSheet_(), DH_AGENT_COLUMNS).find(r => r[dhAgentCol_('Agent ID')] === id);
  if (row[oc('Status')] !== 'published' || !agent || agent[dhAgentCol_('Status')] !== 'approved') return { slots: [], visitSlots: [] };
  return dhAgentFreeTimes_(id);
}
/** The free start times an agent shares: { slots (video calls), visitSlots }. av = the viewing rows, when already read. */
function dhAgentFreeTimes_(id, av) {
  const none = { slots: [], visitSlots: [] };
  const saved = dhAgentRows_(dhAgentTimesSheet_(), DH_AGENT_TIMES_COLUMNS).find(r => r[0] === id);
  let t = null;
  if (saved) try { t = dhAgentTimesClean_(JSON.parse(saved[1])); } catch (e) { log(id, 'AGENT_TIMES_UNREADABLE'); }
  if (!t || !t.share) return none;
  // A viewing confirmed on any of the agent's listings takes that time off all of them (AgentViewings.gs).
  const earliest = Date.now() + t.notice * 3600000, booked = dhAvConfirmed_(id, av), open = (start, kind) => !booked.some(b => dhAvOverlap_(b.start, b.kind, start, kind));
  for (let n = 0; n < 7; n++) {
    const day = dhAgentTimesDay_(n), u = t.hours[new Date(day + 'T00:00:00Z').getUTCDay()], midnight = Date.parse(day + 'T00:00:00+05:30');
    if (!u.on) continue;
    for (let m = u.from; m + 30 <= u.to; m += 60) {
      const start = midnight + m * 60000, iso = new Date(start).toISOString().replace('.000Z', 'Z'), free = x => t.busy.indexOf(day + '-' + x) < 0;
      if (start < earliest || !free(m)) continue;
      if (t.kinds.video && open(start, 'video')) none.slots.push(iso);
      if (t.kinds.visit && m + 60 <= Math.min(u.to, 1080) && free(m + 30) && open(start, 'visit')) none.visitSlots.push(iso); // visits end by 6:00 pm
    }
  }
  return none;
}

/* "Send 3 times": three of the agent's free times on three days, all in the buyer's daytime, as a WhatsApp message in the buyer's
 * own time. The agent sends it; nothing is booked. The same rules and words as the dashboard (agent-leads.js). */
var DH_THREE_FROM = 7 * 60, DH_THREE_UNTIL = 21 * 60; // on the buyer's clock
function dhThreePick_(slots, zone) {
  const days = [], ok = slots.filter(x => Date.parse(x) > Date.now()).sort().map(iso => ({ iso, at: dhLeadLocal_(Date.parse(iso), zone || 'Asia/Colombo') }))
    .filter(x => x.at && x.at.minutes >= DH_THREE_FROM && x.at.minutes <= DH_THREE_UNTIL);
  ok.forEach(x => { const last = days[days.length - 1]; if (last && last[0].at.day === x.at.day) last.push(x); else days.push([x]); });
  // Three different days, and an early, a middle and a late time.
  const out = days.slice(0, 3).map((d, n) => d[n === 0 ? 0 : n === 1 ? Math.floor((d.length - 1) / 2) : d.length - 1].iso);
  ok.forEach(x => { if (out.length < 3 && out.indexOf(x.iso) < 0) out.push(x.iso); });
  return out.sort();
}
/** { kind: 'video' or 'visit', times: [iso] }; free = how many times there were before the buyer's night was left out. */
function dhThreeTimes_(type, zone, free) {
  const abroad = !!zone && !dhLeadSameTime_(Date.now(), zone);
  const kind = type === 'video_viewing' ? 'video' : type === 'schedule_tour' ? 'visit' : (abroad ? free.slots.length > 0 : !free.visitSlots.length) ? 'video' : 'visit';
  const slots = kind === 'video' ? free.slots : free.visitSlots;
  return { kind, times: dhThreePick_(slots, zone), free: slots.length };
}
function dhThreeText_(agent, name, home, zone, pick) {
  const first = String(name || '').trim().split(/\s+/)[0], place = dhLeadPlace_(zone || 'Asia/Colombo');
  const line = (iso, i) => { const ms = Date.parse(iso), a = dhLeadLocal_(ms, zone || 'Asia/Colombo'), b = dhLeadLocal_(ms, 'Asia/Colombo');
    return (i + 1) + '. ' + a.date + ', ' + a.time + (dhLeadSameTime_(ms, zone) ? '' : ' (' + (a.day === b.day ? '' : b.date + ', ') + b.time + ' in Sri Lanka)'); };
  const one = pick.times.length === 1, at = one ? 'at this time:' : 'at one of these times:';
  return ['Hello' + (first ? ' ' + first : '') + ', this is ' + agent.name + (agent.agency && agent.agency !== agent.name ? ' from ' + agent.agency : '') + '.',
    home ? pick.kind === 'video' ? 'I can show you "' + home + '" on a video call ' + at : 'You can visit "' + home + '" ' + at : pick.kind === 'video' ? 'We can talk on a video call ' + at : 'We can meet ' + at]
    .concat(pick.times.map(line), ['Times are ' + place + ' time.', one ? 'Does it suit you? I will confirm it with you.' : 'Which one suits you? I will confirm it with you.']).join('\n');
}
/** The Telegram button. The times are worked out when it is pressed, so an old message never offers a taken time. */
function dhThreeTelegram_(q, agent, r) {
  const c = dhLeadCol_, h = dhLeadHtml_, chat = String(q.message.chat.id), zone = dhLeadZone_(r[c('Time Zone')]), name = r[c('Customer Name')] || 'this buyer';
  const say = (text, markup) => dhTgSendVerified_(chat, text, markup);
  if (DH_THREE_STAGES.indexOf(r[c('Lead Status')] || 'new') < 0 || dhAvConfirmed_(agent.id).some(x => x.leadId === r[c('Lead ID')] && x.start > Date.now())) { ack(q, 'This buyer does not need new times now.'); return { ignored: true }; }
  const pick = dhThreeTimes_(r[c('Customer Type')], zone, dhAgentFreeTimes_(agent.id)), number = dhLeadPhoneKey_(r[c('Phone')]);
  if (!pick.times.length) {
    ack(q, 'No free times to send.');
    say(pick.free ? '🕒 All your free ' + (pick.kind === 'video' ? 'video call' : 'visit') + ' times are at night in ' + h(dhLeadPlace_(zone || 'Asia/Colombo')) + '. Please add other times under Times on your dashboard.'
      : '🕒 You have no free ' + (pick.kind === 'video' ? 'video call' : 'visit') + ' times to send. Please set them under Times on your dashboard, then press the button again.');
    return { status: 'agent_three_times_none' };
  }
  const home = dhAgentLeadRefs_(agent.id)[r[c('Property ID')]], text = dhThreeText_(agent, r[c('Customer Name')], home === 'Your profile' ? '' : home, zone, pick);
  ack(q, 'Your free times');
  say('🕒 <b>' + (pick.times.length === 1 ? '1 free time' : pick.times.length + ' free times') + ' for ' + h(name) + '</b>\n' + pick.times.map((x, i) => { const ms = Date.parse(x), b = dhLeadLocal_(ms, 'Asia/Colombo'), theirs = dhLeadTheirs_(ms, zone);
    return (i + 1) + '. ' + b.date + ', ' + b.time + (theirs ? ' in Sri Lanka · ' + h(theirs) : ''); }).join('\n') +
    (zone ? '' : '\n\nWe do not know this buyer\'s time zone, so the message says Sri Lanka time.') + '\n\nYou can change the message before you send it. Nothing is booked yet.',
  number && number.length <= 15 ? { inline_keyboard: [[{ text: '💬 Open WhatsApp', url: 'https://wa.me/' + number + '?text=' + encodeURIComponent(text) }]] } : undefined);
  return { status: 'agent_three_times' };
}

function dhAgentTimes_(p) {
  const agent = dhAgentSession_(p.session).agent, s = dhAgentTimesSheet_();
  const rows = dhAgentRows_(s, DH_AGENT_TIMES_COLUMNS), i = rows.findIndex(r => r[0] === agent.id);
  if (p.op === 'save') {
    const times = dhAgentTimesClean_(p.times), values = [agent.id, JSON.stringify(times), now()].map(safeCell);
    if (i < 0) s.appendRow(values); else s.getRange(i + 2, 1, 1, values.length).setValues([values]);
    return { httpStatus: 200, status: 'saved', times };
  }
  if (p.op !== 'get') fail('INVALID_REQUEST', 422, ['op']);
  let times = null;
  // An unreadable row only means the agent starts again from the usual hours.
  if (i >= 0) try { times = dhAgentTimesClean_(JSON.parse(rows[i][1])); } catch (e) { log(agent.id, 'AGENT_TIMES_UNREADABLE'); }
  // Confirmed viewings as busy half-hours, so the agent's own page shows those times as taken too.
  const booked = [];
  dhAvConfirmed_(agent.id).forEach(b => { for (let x = 0; x < dhAvMinutes_(b.kind); x += 30) { const d = new Date(b.start + (330 + x) * 60000), day = d.toISOString().slice(0, 10);
    if (day >= dhAgentTimesDay_(0)) booked.push(day + '-' + (d.getUTCHours() * 60 + d.getUTCMinutes())); } });
  return { httpStatus: 200, status: 'ok', times, booked, areas: dhAgentAreas_(agent.id) };
}
