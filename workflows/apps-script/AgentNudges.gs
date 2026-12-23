/* Follow-up reminders to agents about buyers who are still waiting, and the split test that compares them with today's system.
 *
 * WHAT IS SENT. Only to the agent, in the Agents bot, never to the buyer. At most four per lead, over three days (2-1-1):
 *   day 1: 15 minutes and 2 hours after the enquiry, while nobody has marked it
 *   day 2: 2:00 pm      day 3: 5:00 pm      (also after "No answer"; on day 1 the agent has just tried)
 * Between 8 am and 8 pm Sri Lanka time. One that falls outside its short window is skipped, not sent late: the morning list
 * covers the night. Any other stage, a reminder day chosen by the agent, "No reminder" or /nudges off stops them.
 *
 * ON AND OFF. Script Property AGENT_NUDGES (LIVE_AGENT_NUDGES in Production); empty = off. Only leads from the first day on count.
 *   test 2026-12-28   half the leads get the reminders (B), half only the morning list as today (A)
 *   on 2026-12-28     every lead gets them
 * No publishing is needed. Our own test enquiries always get them, and are left out of the result.
 *
 * It runs inside the five-minute lead maintenance (Leads.gs), so there is no timer of its own. */
var DH_NUDGE_SHEET = 'DwellHunt_Agent_Nudges';
var DH_NUDGE_COLUMNS = ['Lead ID', 'Agent ID', 'Version', 'Sent', 'Last At', 'Stopped'];
var DH_NUDGE_FROM = 8 * 60, DH_NUDGE_UNTIL = 20 * 60; // minutes after midnight, Sri Lanka
// after / until = minutes since the enquiry; day = days since the enquiry, with from / until as minutes after midnight.
var DH_NUDGE_STEPS = [{ after: 15, until: 60 }, { after: 120, until: 180 },
  { day: 1, from: 14 * 60, until: 16 * 60 }, { day: 2, from: 17 * 60, until: 19 * 60 }];
// The result: answered within a day. 50% to 70% is the smallest change worth finding.
var DH_NUDGE_TEST = { baseline: 0.5, target: 0.7, hours: 24 };

/** { mode: 'test' | 'on', start } or null when off or not understood. */
function dhNudgePlan_(prefix) {
  const m = /^(test|on)\s+(\d{4}-\d{2}-\d{2})$/.exec(String(PropertiesService.getScriptProperties().getProperty(prefix + 'AGENT_NUDGES') || '').trim());
  return m ? { mode: m[1], start: m[2] } : null;
}
/** A or B from the lead ID (random hex), so the same lead always gets the same version. */
function dhNudgeVersion_(id) { return parseInt(String(id).slice(-1), 16) % 2 ? 'B' : 'A'; }
function dhNudgeSheet_() { return sheet(DH_NUDGE_SHEET, DH_NUDGE_COLUMNS); }
function dhNudgeOffName_(agentId) { return 'AGENT_NUDGES_OFF_' + agentId; }
function dhNudgeLocal_(ms) { const d = new Date(ms + 330 * 60000); return { day: d.toISOString().slice(0, 10), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() }; }

/** The number (1-4) of the reminder due now for a lead that arrived at `arrived`, or 0. */
function dhNudgeStep_(arrived, status, at) {
  const here = dhNudgeLocal_(at), waited = (at - arrived) / 60000, first = Date.parse(dhNudgeLocal_(arrived).day), days = (Date.parse(here.day) - first) / 86400000;
  if (here.minutes < DH_NUDGE_FROM || here.minutes >= DH_NUDGE_UNTIL) return 0;
  return DH_NUDGE_STEPS.findIndex(s => s.after ? status !== 'no answer' && waited >= s.after && waited < s.until
    : days === s.day && here.minutes >= s.from && here.minutes < s.until) + 1;
}

/** Every five minutes: gives new leads their version, then sends what is due, one message per agent. Returns messages sent. */
function dhAgentNudges_(prefix) {
  const plan = dhNudgePlan_(prefix);
  if (!plan || dhBotFor_('agent') !== 'agent') return 0;
  const t = Date.now(), c = dhLeadCol_, props = PropertiesService.getScriptProperties(), start = Date.parse(plan.start + 'T00:00:00+05:30');
  const leads = dhLeadRows_(dhLeadSheet_()).filter(r => {
    const at = Date.parse(r[c('Date')]);
    return at >= start && t - at < 3 * 86400000 && ['new', 'follow-up', 'no answer', ''].indexOf(r[c('Lead Status')]) >= 0 && r[c('Alert Key')] && !r[c('Redacted At')];
  });
  if (!leads.length) return 0;
  const col = dhAgentTgCol_, s = dhNudgeSheet_(), saved = dhAgentRows_(s, DH_NUDGE_COLUMNS), notes = dhAgentRows_(dhAgentNoteSheet_(), DH_AGENT_NOTE_COLUMNS);
  const agents = dhAgentTgRows_(dhAgentTgSheet_()).filter(x => x[col('Status')] === 'connected' && x[col('Chat ID')]);
  let sent = 0;
  agents.forEach(x => {
    const agentId = x[col('Agent ID')];
    try {
      const agent = dhAgentApproved_(agentId);
      if (!agent || props.getProperty(dhNudgeOffName_(agentId))) return;
      const refs = dhAgentLeadRefs_(agentId), due = [];
      leads.forEach(r => {
        const id = r[c('Lead ID')], status = r[c('Lead Status')] || 'new';
        if (!Object.prototype.hasOwnProperty.call(refs, r[c('Property ID')])) return;
        let at = saved.findIndex(n => n[0] === id);
        if (at < 0) {
          if (status === 'no answer') return; // answered before it was ever counted
          const row = [id, agentId, r[c('Test')] === 'yes' ? 'T' : plan.mode === 'on' ? 'on' : dhNudgeVersion_(id), '0', '', ''];
          s.appendRow(row.map(safeCell)); at = saved.push(row) - 1;
        }
        const n = saved[at], note = notes.find(y => y[0] === id && y[1] === agentId);
        if (n[2] === 'A' || n[5] || (note && dhIsDay_(note[3]))) return;
        const step = dhNudgeStep_(Date.parse(r[c('Date')]), status, t);
        if (step > Number(n[3])) due.push({ r, id, status, step, row: at + 2 });
      });
      if (!due.length) return;
      // Marked first: if a run stops half way, nobody is reminded twice.
      due.forEach(d => { s.getRange(d.row, 4).setValue(d.step); s.getRange(d.row, 5).setValue(now()); });
      const m = dhNudgeMessage_(agent, due, refs, t);
      if (dhTgSendVerified_(x[col('Chat ID')], m.text, m.markup, 'agent')) sent++;
    } catch (e) { log(agentId, 'AGENT_NUDGE_FAILED'); }
  });
  return sent;
}

function dhNudgeWaited_(minutes) { return minutes < 90 ? Math.round(minutes) + ' minutes' : Math.round(minutes / 60) + ' hours'; }
/** One lead with all its buttons, or a short list to open when several are due at once. */
function dhNudgeMessage_(agent, due, refs, t) {
  const h = dhLeadHtml_, c = dhLeadCol_, name = d => h(d.r[c('Customer Name')] || 'A buyer'), home = d => h(refs[d.r[c('Property ID')]]);
  if (due.length > 1) {
    const buttons = due.slice(0, 10).map((d, i) => ({ text: (i + 1) + '. ' + (d.r[c('Customer Name')] || 'No name').slice(0, 22), callback_data: 'G|' + d.id + '|' + d.r[c('Alert Key')] + '|o' })), rows = [];
    for (let i = 0; i < buttons.length; i += 2) rows.push(buttons.slice(i, i + 2));
    return { text: '⏰ <b>' + due.length + ' buyers are waiting for you</b>\n\n' + due.slice(0, 10).map((d, i) => (i + 1) + '. <b>' + name(d) + '</b> · ' + home(d)).join('\n') +
      '\n\nTap a name to open it.' + (due.length > 10 ? ' Send /leads to see them all.' : ''), markup: { inline_keyboard: rows } };
  }
  const d = due[0], tried = d.status === 'no answer', waited = dhNudgeWaited_((t - Date.parse(d.r[c('Date')])) / 60000);
  const head = d.step < 3 ? name(d) + ' has waited ' + waited : tried ? 'Try ' + name(d) + ' again' : name(d) + ' still has no reply';
  const say = d.step === 1 ? 'A quick reply helps while they are still looking.' : d.step === 2 ? 'Last reminder for today.'
    : (tried ? 'A call at another time of day may work.' : 'Send a message or call them today.') + (d.step === 4 ? ' This is the last reminder. If they do not want it, tap Not interested.' : '');
  return { text: '⏰ <b>' + head + '</b>\n🏠 ' + home(d) + '\n\n' + say + '\nTap a button after you reply. That stops the reminders.',
    markup: dhAgentLeadButtons_(d.id, d.r[c('Alert Key')], d.status, { phone: d.r[c('Phone')], text: dhAgentWaText_(agent, d.r, refs), time: dhAvStateNow_(agent.id, d.r) }) };
}

/** The agent chose "No reminder" on a lead. */
function dhNudgeStop_(leadId) {
  const s = dhNudgeSheet_(), at = dhAgentRows_(s, DH_NUDGE_COLUMNS).findIndex(n => n[0] === leadId);
  if (at >= 0) s.getRange(at + 2, 6).setValue(now());
}
/** /nudges on | off */
function dhAgentNudgesCommand_(chat, agent, text) {
  const props = PropertiesService.getScriptProperties(), name = dhNudgeOffName_(agent.id), word = (/^\/nudges(?:@\w+)?\s+(on|off)\b/i.exec(text) || [])[1];
  if (word && word.toLowerCase() === 'off') props.setProperty(name, '1');
  else if (word) props.deleteProperty(name);
  const off = !!props.getProperty(name);
  dhTgSendVerified_(chat, off ? '🔕 Reminders about waiting buyers are off. Send /nudges on to get them again. New enquiries still arrive here.'
    : '⏰ Reminders about waiting buyers are on. You may get one when a buyer has had no reply, between 8 am and 8 pm. Send /nudges off to stop them.');
  return { status: off ? 'agent_nudges_off' : 'agent_nudges_on' };
}

/** A against B. As in Experiments.gs, the number of leads is fixed before the test, and no winner is named until each is 28 days old. */
function dhNudgeResult_(rows, saved, at) {
  const c = dhLeadCol_, day = 86400000, need = dhExpSize_(DH_NUDGE_TEST.baseline, DH_NUDGE_TEST.target), people = { A: [], B: [] }, seen = {};
  const byId = {}; saved.forEach(n => { byId[n[0]] = n[2]; });
  rows.filter(r => (byId[r[c('Lead ID')]] === 'A' || byId[r[c('Lead ID')]] === 'B') && !dhLeadIsTest_(r) && r[c('Lead Status')] !== 'spam')
    .map(r => ({ r, t: Date.parse(r[c('Date')]) })).sort((a, b) => a.t - b.t).forEach(e => {
      // One person counts once, with their first enquiry.
      const ids = [String(e.r[c('Email')]).toLowerCase(), dhLeadPhoneKey_(e.r[c('Phone')])].filter(Boolean);
      if (ids.some(id => seen[id])) return;
      ids.forEach(id => { seen[id] = true; });
      people[byId[e.r[c('Lead ID')]]].push(e);
    });
  const arm = v => {
    const list = people[v].slice(0, need).filter(e => at - e.t >= DH_NUDGE_TEST.hours * 3600000), old = list.filter(e => at - e.t >= DH_LEAD_SUCCESS_DAYS * day);
    const quick = e => { const w = Date.parse(e.r[c('Status Updated At')]) - e.t; return w >= 0 && w <= DH_NUDGE_TEST.hours * 3600000; };
    return { all: people[v].length, leads: list.length, quick: list.filter(quick).length, old: old.length, won: old.filter(e => dhLeadSuccess_(e.r)).length };
  };
  const A = arm('A'), B = arm('B'), ready = A.old >= need && B.old >= need;
  const main = dhExpCompare_(A.quick, A.leads, B.quick, B.leads), won = dhExpCompare_(A.won, A.old, B.won, B.old), clear = x => !!x && x.p < 0.05;
  return { need, ready, A, B, main, won, verdict: !ready ? 'early' : (clear(won) && won.diff < 0) || (clear(main) && main.diff < 0) ? 'worse' : clear(main) ? 'better' : 'same' };
}
function dhNudgeReport_() {
  const saved = dhAgentRows_(dhNudgeSheet_(), DH_NUDGE_COLUMNS);
  if (!saved.some(n => n[2] === 'A' || n[2] === 'B')) return '';
  const x = dhNudgeResult_(dhLeadRows_(dhLeadSheet_()), saved, Date.now()), of = (a, b) => b ? Math.round(a * 100 / b) + '% (' + a + ' of ' + b + ')' : 'none yet';
  const arm = (title, a) => '<b>' + title + '</b>\n• Leads: ' + a.all + '\n• Marked by the agent within 24 hours: ' + of(a.quick, a.leads) + '\n• Viewing or deal in ' + DH_LEAD_SUCCESS_DAYS + ' days: ' + of(a.won, a.old);
  return ['🧪 <b>Split test: follow-up reminders</b>', arm('A: Morning list only (now)', x.A), arm('B: With reminders 2-1-1', x.B),
    { early: '⏳ Too early to decide. Each version needs ' + x.need + ' leads that are ' + DH_LEAD_SUCCESS_DAYS + ' days old; the smaller one has ' + Math.min(x.A.old, x.B.old) + '. Do not pick a winner yet.',
      same: '➖ No clear difference.', worse: '⚠️ B did worse. Keep A.', better: '✅ Agents marked more leads within a day with B.' }[x.verdict],
    'A reminder also reminds the agent to press a button, so B can look faster than it is. Check that viewings and deals rise too.'].join('\n\n');
}
