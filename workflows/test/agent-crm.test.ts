import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const site = (f: string) => new URL('../.wrangler/site-agents/' + f, import.meta.url);
const { pipelineColumns, PIPELINE } = await import('../.wrangler/site-agents/agent-crm.js');
const { firstTab, DASH_TABS } = await import('../.wrangler/site-agents/agent-portal.js');

const NOW = Date.parse('2026-12-21T06:00:00Z'); // Monday 21 December, Sri Lanka
const lead = (status: string, daysAgo: number, extra: any = {}) => ({ id: 'l' + Math.random(), status, date: new Date(NOW - daysAgo * 864e5).toISOString(), about: 'Flat · Wants to view', priority: 'WARM', next: [], ...extra });

test('every stage has one column, and leads that left are not on the board', () => {
  const cols = pipelineColumns([lead('new', 1), lead('follow-up', 1), lead('no answer', 2), lead('viewing booked', 3), lead('offer made', 4), lead('deal', 5), lead('not interested', 1), lead('did not come', 1)]);
  assert.deepEqual(cols.map((c: any) => [c.label, c.leads.length]), [['New', 2], ['Contacted', 1], ['Viewing confirmed', 1], ['Viewing done', 0], ['Offer made', 1], ['Deal done', 1]]);
  assert.equal(PIPELINE.length, 6);
});

test('the dashboard opens on the remembered tab, and the profile link opens Account', () => {
  const store = (v: string | null) => ({ getItem: () => v });
  assert.equal(firstTab('#agents', store(null)), 'leads'); assert.equal(firstTab('#agents', store('analytics')), 'analytics');
  assert.equal(firstTab('#agents', store('nonsense')), 'leads'); assert.equal(firstTab('#agents=profile', store('pipeline')), 'account');
  assert.equal(firstTab('#agents', { getItem: () => { throw Error('blocked'); } }), 'leads');
  assert.deepEqual(DASH_TABS.map((t: any) => t[1]), ['Leads', 'Pipeline', 'Analytics', 'Times', 'Listings', 'Account']);
});

test('the board moves leads only through the same update call and steps the backend allows', () => {
  const js = readFileSync(site('agent-crm.js'), 'utf8'), portal = readFileSync(site('agent-portal.js'), 'utf8');
  assert.match(js, /agentCall\('leads\/update', \{ session: session\.session, leadId: lead\.id, op \}\)/);
  assert.match(js, /\(lead\.next \|\| \[\]\)\.filter\(op => MOVE_LABELS\[op\]\)/);
  assert.doesNotMatch(js, /fetch\(|localStorage|innerHTML/);
  assert.match(portal, /createLeadStore/); assert.match(portal, /pendingNow \? \{ session: '' \} : session/, 'agents waiting for approval do not load leads');
});

test('the guide puts each open lead in the first step it fits, HOT first, and leaves the rest as a count', async () => {
  const { nextSteps } = await import('../.wrangler/site-agents/agent-leads.js');
  const today = '2026-12-21', d = (n: number) => new Date(Date.parse(today + 'T06:00:00Z') - n * 864e5).toISOString();
  const leads = [
    { id: 'warm', status: 'new', priority: 'WARM', date: d(3) },
    { id: 'hot', status: 'new', priority: 'HOT', date: d(0) },
    { id: 'due', status: 'contacted', priority: 'WARM', date: d(9), followUp: '2026-12-20' },
    { id: 'went', status: 'viewing booked', date: d(5), time: { confirmed: true, ahead: false, when: 'Sat 19 Dec, 10:00 am', start: 1 } },
    { id: 'soon', status: 'viewing booked', date: d(2), time: { confirmed: true, ahead: true, when: 'Thu 24 Dec, 10:00 am', start: Date.parse('2026-12-24T04:30:00Z') } },
    { id: 'offer', status: 'offer made', date: d(20) },
    { id: 'quiet', status: 'contacted', date: d(4) },
    { id: 'done', status: 'deal', date: d(30) }, { id: 'gone', status: 'did not come', date: d(30) }, { id: 'erased', status: 'new', erased: true, date: d(1) },
  ];
  const g = nextSteps(leads, today);
  assert.deepEqual(g.steps.map((s: any) => [s.key, s.leads.map((l: any) => l.id)]), [['reply', ['hot', 'warm']], ['result', ['went']], ['due', ['due']], ['offer', ['offer']]]);
  assert.deepEqual(g.coming.map((l: any) => l.id), ['soon']);
  assert.equal(g.waiting, 1, 'only the contacted lead with nothing due is left waiting');
  assert.deepEqual(nextSteps([], today), { steps: [], coming: [], waiting: 0 });
});

test('Reply next is one queue in the guide order, and the wait shows minutes, hours or days', async () => {
  const { replyQueue, waitText } = await import('../.wrangler/site-agents/agent-leads.js');
  const today = '2026-12-21', d = (n: number) => new Date(Date.parse(today + 'T06:00:00Z') - n * 864e5).toISOString();
  const leads = [
    { id: 'warm', status: 'new', priority: 'WARM', date: d(3) },
    { id: 'hot', status: 'new', priority: 'HOT', date: d(0) },
    { id: 'offer', status: 'offer made', date: d(20) },
    { id: 'done', status: 'deal', date: d(30) },
  ];
  assert.deepEqual(replyQueue(leads, today).map((q: any) => [q.lead.id, q.step]), [['hot', 'reply'], ['warm', 'reply'], ['offer', 'offer']]);
  assert.deepEqual(replyQueue([], today), []);
  const now = Date.parse('2026-12-21T10:00:00Z');
  assert.equal(waitText({ date: '2026-12-21T09:48:00Z' }, now), '12 min');
  assert.equal(waitText({ date: '2026-12-21T07:00:00Z' }, now), '3 hours');
  assert.equal(waitText({ date: '2026-12-21T09:00:00Z' }, now), '1 hour');
  assert.equal(waitText({ date: '2026-12-18T10:00:00Z' }, now), '3 days');
  assert.equal(waitText({ date: '2026-12-20' }, now), '1 day', 'a date with no time counts in days');
  assert.equal(waitText({ date: '' }, now), '');
});

test('the Leads tab opens on Reply next, and Pipeline is the overview without the guide', () => {
  const leadsSrc = readFileSync(site('agent-leads.js'), 'utf8'), crm = readFileSync(site('agent-crm.js'), 'utf8');
  assert.match(leadsSrc, /useState\('next'\)/);
  assert.match(leadsSrc, /'aria-label': 'Previous buyer'/);
  assert.match(leadsSrc, /'aria-label': 'Next buyer'/);
  assert.doesNotMatch(crm, /GuideStep|nextSteps/);
  const pipeline = crm.slice(crm.indexOf('function Pipeline('), crm.indexOf('return { Pipeline }'));
  assert.doesNotMatch(pipeline, /h\(Terraces/, 'Pipeline is a step flow, not stage bars');
  assert.match(pipeline, /translateX\(\$\{-i \* 100\}%\)/, 'the arrows slide one step at a time');
  assert.match(pipeline, /pipelineColumns\(data\.leads\)\.map\(c => \(\{ \.\.\.c, leads: sortLeads\(c\.leads\) \}\)\)/, 'each step lists its leads most urgent first');
  assert.match(crm, /h\(StepLeads, \{ leads: col\.leads/, 'a step shows one lead at a time');
  assert.match(crm, /'aria-label': 'Next lead'/);
});

test('many leads stay fast: one shared date formatter, one sort per load, and 30 cards at a time', () => {
  const leadsSrc = readFileSync(site('agent-leads.js'), 'utf8'), crm = readFileSync(site('agent-crm.js'), 'utf8');
  assert.equal((leadsSrc.match(/new Intl\.DateTimeFormat/g) || []).length, 1, 'the formatter is made once, not for every date');
  assert.match(leadsSrc, /const sorted = React\.useMemo\(\(\) => sortLeads\(data\.leads\), \[data\.leads\]\)/);
  assert.match(leadsSrc, /const LIST_STEP = 30;/);
  assert.match(crm, /const columns = React\.useMemo\(/);
});

test('the WhatsApp button opens a ready, polite message the agent sends themselves', async () => {
  const { whatsappText, whatsappLink } = await import('../.wrangler/site-agents/agent-leads.js');
  const agent = { name: 'Kasun Perera', agency: 'Lanka Homes' };
  assert.equal(whatsappText({ name: 'Nimal Silva', about: '3-bedroom house in Nugegoda · 📅 Wants to view' }, agent),
    'Hello Nimal, this is Kasun Perera from Lanka Homes. Thank you for asking about "3-bedroom house in Nugegoda" on DwellHunt. When would you like to see it? You can reply here or call me.');
  assert.match(whatsappText({ name: 'Ann', about: 'Flat · 🎥 Video viewing', preferredDate: '2026-12-27', preferredTime: '10:00' }, agent),
    /I can show it to you on a video call\. You asked for Sunday 27 December, 10:00\. Does that still suit you\?/);
  assert.match(whatsappText({ name: '', about: 'Your profile' }, { name: 'Sahan', agency: 'Sahan' }), /^Hello, this is Sahan\. Thank you for contacting me on DwellHunt\. How can I help you\?/);
  assert.doesNotMatch(whatsappText({ name: 'A', about: 'Flat' }, agent), /\p{Extended_Pictographic}/u, 'no emojis');
  assert.equal(whatsappLink('0771234567', 'Hi there'), 'https://wa.me/94771234567?text=Hi%20there');
});

test('Listings has Edit my listings instead of New post; buyers see Under offer', () => {
  const portal = readFileSync(site('agent-portal.js'), 'utf8');
  assert.doesNotMatch(portal, /PostComposer|'New post'/);
  assert.match(portal, /function ListingEditor/); assert.match(portal, /agentCall\('listings\/edit'/);
  assert.match(portal, /RENEW_TICKS\.some\(\(\[k\]\) => ticks\[k\] !== true\)/, 'renew waits for all three ticks');
  assert.match(portal, /Yes, it is rented \/ sold/, 'rented / sold asks first');
  assert.match(readFileSync(site('owner-listings-feed.js'), 'utf8'), /l\.underOffer === true && h\('span', \{ className: 'dh-offer-badge' \}, 'Under offer'\)/);
  assert.match(readFileSync(site('listing-page.js'), 'utf8'), /l\.underOffer === true && h\('span', \{ className: 'dh-lp-pill is-offer'/);
});

test('type filters narrow the list to visits, video calls or questions, without a second score', async () => {
  const { leadType } = await import('../.wrangler/site-agents/agent-leads.js');
  assert.equal(leadType({ about: 'Flat · 🎥 Video viewing' }), 'video');
  assert.equal(leadType({ about: 'Flat · 📅 Wants to view' }), 'visit');
  assert.equal(leadType({ about: 'Flat' }), 'question'); assert.equal(leadType({ about: 'Your profile' }), 'question');
  const src = readFileSync(site('agent-leads.js'), 'utf8');
  assert.match(src, /LEAD_TYPES = \{ any: 'All types', visit: 'Visits', video: 'Video calls', question: 'Questions' \}/);
  assert.match(src, /shown = kind === 'any' \? inGroup : inGroup\.filter\(l => leadType\(l\) === kind\)/, 'filters keep the one priority order');
});
