import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const site = new URL('../.wrangler/site-agents/', import.meta.url);
const { loadSavedListings, toggleSavedListing, offersVideo, SAVED_LISTINGS_KEY } = await import(new URL('owner-listings-feed.js', site).href);

test('the save heart adds and removes a listing and survives bad stored data', () => {
  assert.deepEqual(toggleSavedListing([], 'OL-1'), ['OL-1']);
  assert.deepEqual(toggleSavedListing(['OL-1', 'OL-2'], 'OL-1'), ['OL-2']);
  const store = (v: string | null) => ({ getItem: (k: string) => (k === SAVED_LISTINGS_KEY ? v : null) });
  assert.deepEqual(loadSavedListings(store('["OL-1",5,"OL-2"]')), ['OL-1', 'OL-2']);
  assert.deepEqual(loadSavedListings(store('not json')), []);
  assert.deepEqual(loadSavedListings(store('{"a":1}')), []);
  assert.deepEqual(loadSavedListings(store(null)), []);
});

test('the video chip shows only where the video booking form is offered', () => {
  assert.equal(offersVideo({ reference: 'OL-1', videoViewing: true }), true);
  assert.equal(offersVideo({ reference: 'OL-1', videoViewing: false }), false);
  assert.equal(offersVideo({ reference: 'OL-1', listedBy: 'agent', videoViewing: true }), false, 'agent listings take enquiries, not video bookings');
});

test('the top-bar heart and the cards share one saved list, and the heart opens the Saved homes panel', () => {
  const code = readFileSync(new URL('owner-listings-feed.js', site), 'utf8');
  const home = readFileSync(new URL('homepage.js', site), 'utf8');
  assert.match(home, /h\(AgentChip, \{ react: React \}\),\s*h\(SavedButton, \{ onOpen: \(\) => home\(openSaved\) \}\),/, 'heart sits in the top bar, before the phone Menu button');
  assert.match(code, /const \[saved, setSaved\] = useSavedListings\(React\);/, 'cards use the shared list');
  assert.match(code, /window\.addEventListener\(OPEN_SAVED_EVENT, openPanel\)/);
  assert.match(code, /if \(!saved\.length\) return null;/, 'no empty heart before the first save');
  assert.match(code, /'Saved on this phone or computer only\.'/);
  assert.match(code, /savedPanel, h\('section'/, 'panel is outside the animated section so it covers the screen');
});

test('the top bar keeps Buy, Rent, Find an agent, Agent sign in and List a property, and Buy/Rent open the real listings', () => {
  const home = readFileSync(new URL('homepage.js', site), 'utf8');
  const nav = home.slice(home.indexOf('id: "dh-home-navigation"'), home.indexOf('function PropertyCard'));
  for (const label of ['"Buy"', '"Rent"', '"Find an agent"', '"List a property"']) assert.ok(nav.includes(label), label);
  for (const gone of ['Explore properties', 'Agencies & agents', 'Display currency']) assert.ok(!nav.includes(gone), gone + ' left the top bar');
  assert.match(home, /const browse = \(purpose\) => home\(\(\) => showListings\(purpose\)\);/);
  assert.match(home, /"Find an agent", \(\) => home\(\(\) => scrollToSection\("dh-agents"\)\)/, 'Find an agent shows the real verified agents');
  const app = readFileSync(new URL('app.js', site), 'utf8');
  assert.ok(app.includes('dhHomepage.Header,{}') && app.includes('dhHomepage.Footer,{}'), 'every page uses the new top bar and footer');
  assert.match(home, /function FooterCurrency\(\)/, 'currency moved to the footer');
});

test('the calm card shows five pieces and a short monthly figure; the details move to the listing page', async () => {
  const { shortLkr } = await import(new URL('owner-listings-feed.js', site).href);
  assert.equal(shortLkr(1057043), '1.06M');
  assert.equal(shortLkr(4404345), '4.4M');
  assert.equal(shortLkr(176174), '176K');
  assert.equal(shortLkr(2000000), '2M');
  const code = readFileSync(new URL('owner-listings-feed.js', site), 'utf8');
  const card = code.slice(code.indexOf("className: 'dh-property-body dh-calm-body'"), code.indexOf("'View home →'"));
  assert.ok(!card.includes('dh-card-cta') && !card.includes('Based on an 80% loan ·'), 'no navy button or loan basis line on the card');
  assert.match(card, /h\('h3', \{ className: 'dh-calm-place', title: l\.title \}/, 'one-line place, full title on hover and on the listing page');
});
