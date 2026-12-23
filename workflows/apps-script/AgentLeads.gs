/* The agent's lead inbox on the website. An approved agent sees only the enquiries about their own listings or sent
 * from their own public profile, records what happened (the same stages as the Telegram buttons, DH_LEAD_OPS) and
 * keeps a private note and follow-up date per lead. Gateway actions: agent_leads (read-only), agent_lead_update.
 * Notes are kept in their own sheet, so the leads sheet is unchanged; they are erased with the lead (retention). */
var DH_AGENT_NOTE_SHEET = 'DwellHunt_Agent_Lead_Notes';
var DH_AGENT_NOTE_COLUMNS = ['Lead ID', 'Agent ID', 'Note', 'Follow Up', 'Updated At'];
var DH_AGENT_LEADS_SHOWN = 200;      // closed and erased leads sent to the dashboard, newest first
var DH_AGENT_OPEN_LEADS_MAX = 2000;  // open leads are all sent, so an old lead with a follow-up due is never hidden; this is only a safety limit
var DH_AGENT_LEADS_CLOSED = ['deal', 'not interested', 'spam'];

function dhAgentNoteSheet_() { return sheet(DH_AGENT_NOTE_SHEET, DH_AGENT_NOTE_COLUMNS); }

/** The property references whose enquiries belong to this agent: their listings, plus their id (profile enquiries). */
function dhAgentLeadRefs_(agentId) {
  const oc = dhOwnerCol_, refs = {};
  refs[agentId] = 'Your profile';
  dhOwnerRows_(dhOwnerSheet_()).forEach(r => { if (r[oc('Agent ID')] === agentId) refs[r[oc('Reference')]] = r[oc('Title')] || r[oc('Reference')]; });
  return refs;
}

// Shown after the listing title on the dashboard, so the agent sees how the buyer wants to view.
var DH_AGENT_LEAD_VIEWING = { video_viewing: ' · 🎥 Video viewing', schedule_tour: ' · 📅 Wants to view' };
function dhAgentLeads_(p) {
  const agent = dhAgentSession_(p.session).agent, refs = dhAgentLeadRefs_(agent.id), c = dhLeadCol_;
  const notes = {};
  dhAgentRows_(dhAgentNoteSheet_(), DH_AGENT_NOTE_COLUMNS).forEach(n => { if (n[1] === agent.id) notes[n[0]] = n; });
  const rows = dhLeadRows_(dhLeadSheet_()), av = dhAvRows_(), memo = {};
  let open = 0, closed = 0;
  const leads = rows.filter(r => Object.prototype.hasOwnProperty.call(refs, r[c('Property ID')])).reverse()
    .filter(r => r[c('Redacted At')] || DH_AGENT_LEADS_CLOSED.indexOf(r[c('Lead Status')]) >= 0 ? closed++ < DH_AGENT_LEADS_SHOWN : open++ < DH_AGENT_OPEN_LEADS_MAX)
    .map(r => {
      const id = r[c('Lead ID')], note = notes[id], status = r[c('Lead Status')] || 'new';
      return { id, date: r[c('Date')], name: r[c('Customer Name')], phone: r[c('Phone')], email: r[c('Email')],
        reference: r[c('Property ID')], about: refs[r[c('Property ID')]] + (DH_AGENT_LEAD_VIEWING[r[c('Customer Type')]] || ''), message: r[c('Message')], budget: r[c('Budget')],
        preferredDate: r[c('Preferred Date')], preferredTime: r[c('Preferred Time')], zone: dhLeadZone_(r[c('Time Zone')]), priority: r[c('Ai lead priority')], status,
        next: (DH_LEAD_NEXT_OPS[status] || []).slice(), erased: !!r[c('Redacted At')], time: r[c('Redacted At')] ? null : dhAvState_(agent.id, r, rows, refs, av, memo),
        note: note ? note[2] : '', followUp: note ? note[3] : '' };
    });
  // The free times the agent shares, for "Send 3 times". A problem here must not hide the leads.
  let free = { slots: [], visitSlots: [] };
  try { free = dhAgentFreeTimes_(agent.id, av); } catch (e) { log(agent.id, 'AGENT_FREE_TIMES_FAILED'); }
  return { httpStatus: 200, status: 'ok', leads, free };
}

/** Records a stage (op c, n, v or d) and/or saves the note and follow-up date of one of the agent's own leads. */
function dhAgentLeadUpdate_(p) {
  const agent = dhAgentSession_(p.session).agent, refs = dhAgentLeadRefs_(agent.id), c = dhLeadCol_;
  const id = clean(p.leadId, 40), s = dhLeadSheet_(), rows = dhLeadRows_(s);
  const index = rows.findIndex(r => r[c('Lead ID')] === id);
  // Someone else's lead and a lead that does not exist get the same reply.
  if (!id || index < 0 || !Object.prototype.hasOwnProperty.call(refs, rows[index][c('Property ID')])) fail('NOT_FOUND', 404);
  if (rows[index][c('Redacted At')]) fail('NOT_FOUND', 404);
  const op = p.op == null ? '' : String(p.op);
  if (op === 'by' || op === 'zy') {
    const done = op === 'by' ? dhAvConfirm_(agent, s, index) : dhAvAgentCancel_(agent, s, index);
    if (done.error) fail(done.error, done.error === 'INVALID_REQUEST' ? 422 : 409);
    return { httpStatus: 200, status: 'saved', emailed: done.emailed, others: done.others || 0, missed: done.missed || 0 };
  }
  if (op) {
    const status = rows[index][c('Lead Status')] || 'new';
    if ((DH_LEAD_NEXT_OPS[status] || []).indexOf(op) < 0) fail('INVALID_REQUEST', 422, ['op']);
    dhLeadRecordStatus_(s, index, rows[index], op);
  }
  if (p.note !== undefined || p.followUp !== undefined) {
    const followUp = clean(p.followUp, 10);
    if (followUp && !/^\d{4}-\d{2}-\d{2}$/.test(followUp)) fail('INVALID_REQUEST', 422, ['followUp']);
    dhAgentNoteSave_(agent.id, id, { note: p.note === undefined ? undefined : clean(p.note, 1000), followUp: p.followUp === undefined ? undefined : followUp });
  }
  return { httpStatus: 200, status: 'saved' };
}

/** The agent's note and follow-up day on one lead; both '' when there is none. */
function dhAgentNote_(agentId, leadId) {
  const n = dhAgentRows_(dhAgentNoteSheet_(), DH_AGENT_NOTE_COLUMNS).find(x => x[0] === leadId && x[1] === agentId);
  return { note: n ? n[2] : '', followUp: n ? n[3] : '' };
}
/** Saves a note and/or follow-up day; a part left undefined keeps what was there. */
function dhAgentNoteSave_(agentId, leadId, change) {
  const s = dhAgentNoteSheet_(), all = dhAgentRows_(s, DH_AGENT_NOTE_COLUMNS);
  const at = all.findIndex(n => n[0] === leadId && n[1] === agentId), was = at < 0 ? ['', '', '', ''] : all[at];
  const values = [leadId, agentId, change.note === undefined ? was[2] : change.note, change.followUp === undefined ? was[3] : change.followUp, now()].map(safeCell);
  if (at < 0) s.appendRow(values); else s.getRange(at + 2, 1, 1, values.length).setValues([values]);
}

/** Called by the lead retention clean-up: a note may describe the person, so it goes when their details go. */
function dhAgentNotesErase_(leadIds) {
  if (!leadIds.length) return;
  const s = dhAgentNoteSheet_();
  dhAgentRows_(s, DH_AGENT_NOTE_COLUMNS).forEach((n, i) => {
    if (leadIds.indexOf(n[0]) >= 0) { s.getRange(i + 2, 3).setValue(''); s.getRange(i + 2, 4).setValue(''); }
  });
}
