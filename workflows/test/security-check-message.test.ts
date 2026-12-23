import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const site = (f: string) => new URL('../.wrangler/site-agents/' + f, import.meta.url);
const { agentEnquiryPayload, securityCheckMessage } = await import('../.wrangler/site-agents/owner-listings-feed.js');

/** Loads lead-turnstile.js with a fake page whose security check ends the way `outcome` says. */
function page(outcome: 'ok' | 'error' | 'cancel') {
  const posted: any[] = [], url = 'https://dwellhunt-viewing-api-production.countdracula-11537.workers.dev/api/dwellhunt/leads';
  const element = () => { const on: any = {}; return { on, append() {}, remove() {}, close() {}, showModal() {}, setAttribute() {}, addEventListener(k: string, f: any) { on[k] = f; } } as any; };
  const buttons: any[] = [];
  const window: any = { DWELLHUNT_VIEWING: { turnstileSiteKey: 'k', leadUrl: url }, fetch: async (u: string, init: any) => { posted.push(JSON.parse(init.body)); return { ok: true, status: 200 }; },
    turnstile: { remove() {}, render(_: any, o: any) { queueMicrotask(() => outcome === 'ok' ? o.callback('token') : outcome === 'error' ? o['error-callback']() : buttons[0].on.click()); return 1; } } };
  const document = { createElement: (tag: string) => { const e = element(); if (tag === 'button') buttons.push(e); return e; }, body: element(), head: element() };
  runInNewContext(readFileSync(site('lead-turnstile.js'), 'utf8'), { window, document, Request: class {}, URL, setTimeout: () => 0, clearTimeout() {}, queueMicrotask });
  return { posted, send: () => window.fetch(url, { body: '{"a":1}' }) };
}

test('a failed or closed security check sends nothing and tells the buyer what happened', async () => {
  const ok = page('ok'); await ok.send(); assert.equal(ok.posted[0].turnstile_token, 'token');
  for (const [outcome, text] of [['error', /security check didn’t work in this browser, so your enquiry was not sent/], ['cancel', /You closed the security check, so your enquiry was not sent/]] as const) {
    const p = page(outcome); const error = await p.send().then(() => null, (e: any) => e);
    assert.ok(error); assert.equal(p.posted.length, 0); assert.match(securityCheckMessage(error, 'enquiry'), text);
  }
  assert.match(securityCheckMessage(new Error('human'), 'request'), /your request was not sent/, 'the server refused the check');
  assert.equal(securityCheckMessage(new Error('send'), 'enquiry'), '');
});

test('a filled hidden box is reported with the enquiry, and no form pretends it was sent', () => {
  const l = { listedBy: 'agent', title: 'T', reference: 'OL-1', location: {} }, f = { name: 'A', email: 'a@b.test', phone: '', message: 'm' };
  assert.equal((agentEnquiryPayload(l, { ...f, hiddenBox: true }) as any).hidden_box, true);
  assert.equal('hidden_box' in agentEnquiryPayload(l, f), false);
  assert.doesNotMatch(readFileSync(site('owner-listings-feed.js'), 'utf8'), /honeypot\.current\.value\) \{ setState\(\{ phase: 'done'/);
});

test('an agent application has no hidden box, and "Application received" needs a saved application', () => {
  const js = readFileSync(site('agent-portal.js'), 'utf8');
  assert.doesNotMatch(js, /honeypot|website:/);
  const check = js.indexOf("if (!r.status) throw new Error('Your application was not saved"), done = js.indexOf('done: true, already: !!r.duplicate');
  assert.ok(check > 0 && check < done);
  assert.match(js, /useHumanCheck\(check, 'agent_signup'/, 'the security check stays');
});

test('the consent box and Send enquiry sit together in the part that stays pinned on computers', () => {
  const js = readFileSync(site('owner-listings-feed.js'), 'utf8');
  const foot = js.slice(js.lastIndexOf("className: 'dh-ol-enquiry-foot'"));
  assert.ok(foot.indexOf("onChange: set('consent')") > 0 && foot.indexOf("onChange: set('consent')") < foot.indexOf("'Send enquiry')"));
  assert.match(readFileSync(site('owner-listings-feed.css'), 'utf8'), /\.dh-lp-aside \.dh-ol-enquiry-foot \{ position: sticky; bottom: 0/);
});

test('the owner listing form has no hidden box that could block a real owner', async () => {
  const js = readFileSync(site('owner-listing.js'), 'utf8');
  assert.doesNotMatch(js, /honeypot|dh-hp|website:/);
  assert.match(js, /action: 'owner_listing'/, 'the security check stays');
  const { sendOwnerListing } = await import('../.wrangler/site-agents/owner-listing.js') as any;
  let sent: any;
  const reply = (body: object) => async (_: string, init: any) => { sent = JSON.parse(init.body); return new Response(JSON.stringify(body)); };
  assert.equal((await sendOwnerListing('u', { title: 'T' }, 'tok', reply({ ok: true, status: 'received', reference: 'OL-2612-0009' }))).reference, 'OL-2612-0009');
  assert.deepEqual(sent, { title: 'T', turnstile_token: 'tok' });
  await assert.rejects(sendOwnerListing('u', {}, 't', reply({ ok: true })), /still here/, 'no reference means it was not saved');
});

test('a question about an owner listing is not recorded as a viewing, but a suggested day is', async () => {
  const { questionOnly } = await import('../.wrangler/site-agents/owner-listings-feed.js') as any;
  const l = { listedBy: 'owner', videoViewing: true, title: 'T', reference: 'OL-1', location: {} };
  const f = { name: 'A', email: 'a@b.test', phone: '', message: 'm', viewing: 'video', date: '2026-12-24' };
  const sent = (x: any) => { const p = agentEnquiryPayload(l, x) as any; return [p.enquiry_type, p.preferred_date]; };
  assert.deepEqual(sent(questionOnly(f)), ['general', ''], 'a day left from the other form is not sent');
  assert.deepEqual(sent(f), ['video_viewing', '2026-12-24']);
});

test('a listing report says "sent" only when it was saved, and has no hidden box that could lose it', () => {
  const js = readFileSync(site('listing-page.js'), 'utf8');
  assert.doesNotMatch(js, /honeypot|dh-hp/);
  assert.match(js, /\(await r\.json\(\)\)\.status !== 'received'\) throw/);
  assert.match(readFileSync(site('lead-turnstile.js'), 'utf8'), /action: 'listing_report'/, 'the security check stays');
});
