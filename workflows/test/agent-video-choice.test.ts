import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const { agentEnquiryPayload } = await import('../.wrangler/site-agents/owner-listings-feed.js');
const source = ['Code.gs', 'Leads.gs', 'Agents.gs', 'AgentTelegram.gs', 'AgentViewings.gs', 'AgentLeads.gs', 'OwnerListings.gs'].map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');

test('a video call is sent only when the agent offers it, the buyer wants to view and chose it', () => {
  const agent = { listedBy: 'agent', title: 'T', reference: 'OL-1', location: {} };
  const type = (l: any, f: any) => agentEnquiryPayload(l, { name: 'A', email: 'a@b.test', phone: '', message: 'm', date: '', view: true, viewing: 'video', agentVideo: true, ...f }).enquiry_type;
  assert.equal(type(agent, {}), 'video_viewing');
  assert.equal(type(agent, { viewing: 'in-person' }), 'schedule_tour');
  assert.equal(type(agent, { agentVideo: false }), 'schedule_tour', 'the agent turned video off');
  assert.equal(type(agent, { view: false }), 'general');
  assert.equal(type({ ...agent, listedBy: 'owner', videoViewing: true }, {}), 'video_viewing', 'owner listings work as before');
  assert.equal(type({ ...agent, listedBy: 'owner' }, {}), 'general');
});

test('the agent sees a video request in Telegram, by email and on the dashboard', () => {
  const c: any = { Utilities: { formatDate: () => 'now' } }; runInNewContext(source, c);
  const sent: string[] = [], mails: string[] = [];
  const listing: any[] = []; listing[c.dhOwnerCol_('Reference')] = 'OL-2612-0001'; listing[c.dhOwnerCol_('Agent ID')] = 'AG-2612-0001'; listing[c.dhOwnerCol_('Title')] = 'Flat';
  const agentRow = c.DH_AGENT_COLUMNS.map((k: string) => ({ 'Agent ID': 'AG-2612-0001', Status: 'approved', Name: 'Kasun', Email: 'k@example.test' } as any)[k] ?? '');
  Object.assign(c, { log: () => {}, dhOwnerSheet_: () => 'o', dhOwnerRows_: () => [listing], dhAgentFind_: () => ({ r: agentRow }), dhAgentChat_: () => '1', dhBotFor_: () => 'agent',
    dhTgSendVerified_: (_c: string, t: string) => { sent.push(t); return true; }, dhAgentMail_: (...a: string[]) => { mails.push(a[3]); return 'ok'; }, dhAgentTelegramEmailLine_: () => '', dhAgentLeadButtons_: () => ({}) });
  const lead = (enquiryType: string) => ({ enquiryType, propertyId: 'OL-2612-0001', name: 'Ravi', email: 'r@example.test', phone: '', preferredDate: '', message: 'Hi' });
  const scored = { priority: 'WARM', labels: [] };
  c.dhAgentForwardLead_(lead('video_viewing'), scored, 'L1', 'key'); c.dhAgentForwardLead_(lead('schedule_tour'), scored, 'L2', 'key');
  assert.match(sent[0], /🎥 Wants a video viewing\n👉 Agree a time with the buyer/); assert.match(mails[0], /wants a video viewing\. Agree a time/);
  assert.match(sent[1], /📅 Wants a viewing/); assert.doesNotMatch(sent[1] + mails[1], /Agree a time|video viewing/);
  assert.match(c.dhLeadAlertText_(lead('video_viewing'), { ...scored, next: 'Call' }, {}), /agent hosts the call/);

  const row = (type: string) => c.DH_LEAD_COLUMNS.map((k: string) => ({ 'Lead ID': type, 'Property ID': 'OL-2612-0001', 'Customer Type': type } as any)[k] ?? '');
  Object.assign(c, { sheet: () => 'n', dhAgentSession_: () => ({ agent: { id: 'AG-2612-0001' } }), dhAgentNoteSheet_: () => 'n', dhAgentRows_: () => [], dhLeadSheet_: () => 'l', dhLeadRows_: () => [row('general'), row('schedule_tour'), row('video_viewing')] });
  assert.deepEqual([...c.dhAgentLeads_({}).leads].map((l: any) => l.about), ['Flat · 🎥 Video viewing', 'Flat · 📅 Wants to view', 'Flat']);
});
