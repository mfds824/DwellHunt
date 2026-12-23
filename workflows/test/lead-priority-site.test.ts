import { test } from 'node:test';
import assert from 'node:assert/strict';

const site = '../.wrangler/site-agents/';
const { agentEnquiryPayload } = await import(site + 'owner-listings-feed.js');
const { sortLeads, priorityLabel, leadBadge, scoreEdge } = await import(site + 'agent-leads.js');

test('the viewing tick and timing go with an enquiry on an agent listing only', () => {
  const agent = { listedBy: 'agent', title: 'T', reference: 'OL-1', location: {} }, owner = { ...agent, listedBy: 'owner' };
  const form = { name: 'A', email: 'a@b.test', phoneCode: '+94', phone: '', message: 'm', date: '2026-12-24', view: true, timeline: 'now' };
  const sent = (l: any, f: any) => { const p = agentEnquiryPayload(l, { ...form, ...f }); return [p.enquiry_type, p.preferred_date, p.timeline]; };
  assert.deepEqual(sent(agent, {}), ['schedule_tour', '2026-12-24', 'now']);
  assert.deepEqual(sent(agent, { date: '' }), ['schedule_tour', '', 'now']);
  assert.deepEqual(sent(agent, { view: false }), ['general', '', 'now'], 'a date left behind after unticking is not sent');
  assert.deepEqual(sent(agent, { view: false, timeline: 'bad' }), ['general', '', '']);
  assert.deepEqual(sent(owner, {}), ['schedule_tour', '2026-12-24', '']);
});

test('the dashboard lists leads in the same order as the bot', () => {
  const l = (id: string, day: string, priority: string, more: any = {}) => ({ id, date: `2026-12-${day}T05:00:00Z`, priority, status: 'new', ...more });
  const newestFirst = [l('warm2', '18', 'WARM'), l('cold', '18', 'COLD'), l('hot', '18', 'HOT'), l('view', '17', 'COLD', { preferredDate: '2026-12-19', status: 'contacted' }),
    l('warm1', '17', 'WARM'), l('due', '16', 'COLD', { followUp: '2026-12-19', status: 'contacted' }), l('done', '15', 'WARM', { status: 'contacted' }),
    l('late', '12', 'COLD'), l('stale', '01', 'HOT'), l('deal', '01', 'HOT', { status: 'deal' })];
  assert.deepEqual(sortLeads(newestFirst, '2026-12-19').map((x: any) => x.id), ['view', 'hot', 'due', 'late', 'warm1', 'warm2', 'cold', 'stale', 'done', 'deal']);
  const badge = (o: any) => leadBadge(l('x', '18', 'COLD', o), '2026-12-19');
  assert.deepEqual(badge({}), ['COLD', 'Later']); assert.equal(badge({ status: 'contacted' }), null, 'an answered lead no longer shows its first score');
  assert.deepEqual(badge({ status: 'contacted', followUp: '2026-12-19' }), ['DUE', 'Follow up today']);
  assert.deepEqual(badge({ status: 'contacted', followUp: '2026-12-18' }), ['DUE', 'Follow-up overdue']);
  assert.deepEqual(badge({ preferredDate: '2026-12-19' }), ['TODAY', 'Asked to view today']);
  assert.deepEqual(badge({ preferredDate: '2026-12-19', priority: 'HOT' }), ['HOT', 'HOT']);
  assert.deepEqual(leadBadge(l('x', '12', 'COLD'), '2026-12-19'), ['WARM', 'WARM']);
  assert.equal(priorityLabel('COLD'), 'Later'); assert.equal(priorityLabel('HOT'), 'HOT');
  // A HOT lead left unanswered for over 2 weeks sorts after fresh Later leads, so it must not still say HOT.
  assert.deepEqual(leadBadge(l('stale', '01', 'HOT'), '2026-12-19'), ['OLD', 'Over 2 weeks old']);
  assert.deepEqual(leadBadge(l('stale', '01', 'HOT', { status: 'contacted' }), '2026-12-19'), null);
  assert.equal(scoreEdge(l('stale', '01', 'HOT'), '2026-12-19'), 'OLD');
  assert.equal(scoreEdge(l('hot', '18', 'HOT'), '2026-12-19'), 'HOT');
});
