import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const site = (f: string) => readFileSync(new URL('../.wrangler/site-agents/' + f, import.meta.url), 'utf8');
const a: any = await import('../.wrangler/site-agents/agent-analytics.js');
const { replyQueue }: any = await import('../.wrangler/site-agents/agent-leads.js');

const NOW = Date.parse('2026-12-21T06:00:00Z'), DAY = 864e5; // Monday 21 December, 11:30 am in Sri Lanka
const iso = (daysAgo: number) => new Date(NOW - daysAgo * DAY).toISOString();
const lead = (id: string, status: string, daysAgo: number, extra: any = {}) => ({ id, name: id, status, date: iso(daysAgo), about: 'Flat · 📅 Wants to view', reference: 'OL-1', priority: 'WARM', next: [], ...extra });
const many = (n: number, status: string, daysAgo = 20) => Array.from({ length: n }, (_, i) => lead(status + i, status, daysAgo));
const home = (reference: string, price: number, extra: any = {}) => a.cleanHome({ reference, category: 'apartment', purpose: 'buy', price, currency: 'LKR', bedrooms: 2, floorArea: 1000, floorUnit: 'sqft', location: { city: 'Nugegoda', district: 'Colombo' }, publishedAt: iso(20), ...extra });
const listing = (extra: any = {}) => ({ reference: 'OL-1', title: 'Flat', city: 'Nugegoda', status: 'published', expiresAt: iso(-20), ...extra });

test('Today starts with the same buyer as Reply next, whatever mix of leads there is', () => {
  const pool = [lead('fresh', 'new', 1), lead('hot', 'new', 0.1, { priority: 'HOT' }), lead('old', 'new', 30), lead('again', 'follow-up', 3, { priority: 'COLD' }),
    lead('went', 'viewing booked', 5, { time: { confirmed: true, ahead: false, when: 'Sat 19 Dec', start: NOW - 2 * DAY } }),
    lead('today', 'viewing booked', 5, { time: { confirmed: true, ahead: true, when: 'Mon 21 Dec, 4:00 pm', start: NOW + 36e5 } }),
    lead('due', 'contacted', 9, { followUp: '2026-12-20' }), lead('viewed', 'viewing done', 12), lead('offer', 'offer made', 15), lead('gone', 'new', 2, { erased: true })];
  for (let mask = 1; mask < 1 << pool.length; mask++) {
    const leads = pool.filter((_, i) => mask >> i & 1), first = replyQueue(leads, '2026-12-21')[0];
    const task = a.nextActions(a.leadRows(leads), [], NOW)[0];
    assert.equal(task && task.go.lead, first && first.lead.id, leads.map(l => l.id).join());
  }
});

test('each task says what to do, and old enquiries wait until fresh buyers are answered', () => {
  const rows = a.leadRows([lead('Dilan', 'new', 2, { priority: 'HOT' }), lead('Amaya', 'new', 1), lead('Old', 'new', 30), lead('Seen', 'viewing done', 6)]);
  const list = a.nextActions(rows, a.listingTable(rows, [listing({ expiresAt: iso(-5) })], [home('OL-1', 2e7)], {}, NOW), NOW);
  assert.deepEqual(list.map((x: any) => x.kind), ['reply', 'offer', 'renew', 'old']);
  assert.equal(list[0].title, 'Reply to 2 buyers'); assert.equal(list[0].why, 'Dilan has waited 2 days. 1 of them is HOT.');
  assert.deepEqual(list[2].go, { tab: 'listings' });
  assert.deepEqual(a.nextActions([], [], NOW), []);
});

test('the report card grades a step only after 5 buyers, and a viewing goal of 35% earns an A', () => {
  const card = (leads: any[]) => a.reportCard(a.leadRows(leads), NOW), step = (c: any, k: string) => c.list.find((x: any) => x.key === k);
  const few = card(many(4, 'contacted'));
  assert.equal(step(few, 'viewing').grade, ''); assert.equal(step(few, 'viewing').need, 1); assert.equal(few.grade, '');
  const good = card([...many(13, 'contacted'), ...many(7, 'viewing booked')]);
  assert.equal(step(good, 'viewing').grade, 'A'); assert.equal(step(good, 'viewing').target, 7);
  const weak = card([...many(18, 'contacted'), ...many(2, 'viewing booked')]);
  assert.equal(step(weak, 'viewing').grade, 'D'); assert.equal(weak.focus, 'viewing');
  assert.equal(step(card([...many(20, 'contacted', 2)]), 'viewing').of, 0, 'buyers from the last week never lower the grade');
});

test('periods compare fairly, and the limit counts only closed leads', () => {
  const rows = a.leadRows([...many(6, 'contacted', 5), ...many(4, 'contacted', 40)]);
  const p = a.pick(rows, { days: 30 }, NOW);
  assert.equal(p.now.length, 6); assert.equal(a.summary(p.now, p.before).change, 2);
  assert.equal(a.closedCut(a.leadRows(many(300, 'contacted'))), false, 'every open lead is sent, so nothing is missing');
  assert.equal(a.closedCut(a.leadRows(many(200, 'not interested'))), true);
  assert.equal(a.pick(a.leadRows(many(200, 'not interested', 5)), { days: 30 }, NOW).before, null);
});

test('price is compared only with 3 or more similar homes', () => {
  const mine = home('OL-1', 3e7), others = [home('b', 2e7), home('c', 2e7), home('d', 2e7)];
  assert.equal(a.priceCheck(mine, [mine, ...others.slice(1)]).gap, undefined);
  assert.equal(a.priceCheck(mine, [mine, ...others]).gap, 50);
  assert.equal(a.priceCheck(mine, [mine, home('x', 2e7, { purpose: 'rent' }), ...others.slice(1)]).gap, undefined, 'a rental is not a similar home');
});

test('the download has no names, contact details or notes, and cannot start a formula', () => {
  const csv = a.toCsv(a.leadRows([lead('L1', 'new', 1, { name: 'Dilan Fernando', phone: '+94771234567', email: 'd@example.test', note: 'secret', about: '=SUM(A1) · Question', reference: '' })]));
  assert.doesNotMatch(csv, /Dilan|94771234567|example\.test|secret/); assert.match(csv, /'=SUM/);
});

test('the tab is wired to the dashboard, sends nothing, and has no emojis', () => {
  const src = site('agent-analytics.js'), portal = site('agent-portal.js');
  assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}]/u); assert.doesNotMatch(src, /agentCall|localStorage|innerHTML|method:/);
  assert.equal((src.match(/fetch\(/g) || []).length, 1, 'only the public listings feed');
  assert.match(portal, /onGo: go => go\.lead \? setTab\('leads', go\.lead\) : setTab\(go\.tab\)/);
  assert.match(site('index.html'), /agent-analytics\.css/);
  const kinds = [...src.matchAll(/(?:leadsRule|listing)\('(\w+)'/g)].map(m => m[1]), how = src.slice(src.indexOf('const HOW = {'), src.indexOf('const IMPROVE'));
  kinds.forEach(k => assert.match(how, new RegExp('\\n  ' + k + ': '), k + ' has steps'));
});
