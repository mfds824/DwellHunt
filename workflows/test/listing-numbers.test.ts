import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = ['Code.gs', 'OwnerListings.gs'].map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');

function submit(existing: string[], logged: string[] = []) {
  const c: any = { Utilities: { formatDate: () => '2611', getUuid: () => 'abcdef0123456789' } };
  runInNewContext(source, c);
  const col = c.DH_OWNER_COLUMNS.indexOf('Reference'), rows: any[][] = existing.map(r => { const a = c.DH_OWNER_COLUMNS.map(() => ''); a[col] = r; return a; });
  const added: any[][] = [];
  c.dhOwnerSheet_ = () => ({ appendRow: (r: any[]) => added.push(r), getLastRow: () => 1, getRange: () => ({ setValue: () => {} }) });
  c.dhOwnerRows_ = () => rows;
  c.sheet = (_n: string) => ({ getLastRow: () => logged.length + 1, getRange: () => ({ getDisplayValues: () => logged.map(r => [r]) }) });
  c.log = () => {}; c.dhOwnerReviewAlert_ = () => 'x'; c.dhOwnerEmail_ = () => 'x';
  c.dhOwnerPublicListing_ = () => ({ title: 'Flat', price: 1, currency: 'LKR', photos: [{ url: 'u' }], purpose: 'rent', category: 'apartment', location: {} });
  return c.dhOwnerListing_({ owner: { name: 'A', email: 'a@x.test', phone: '+94771234567' }, consent: true, draftId: 'd1',
    selection: { listingRole: 'owner', listingPurpose: 'rent', propertyCategory: 'apartment' }, privateLocation: { district: 'Colombo', city: 'Colombo 05' },
    confirmations: { authorized: true, accurate: true, photoPermission: true } }).reference;
}

test('a new listing never reuses a number after earlier listings were permanently deleted', () => {
  assert.equal(submit([]), 'OL-2611-0001');
  assert.equal(submit(['OL-2611-0001', 'OL-2611-0002']), 'OL-2611-0003');
  assert.equal(submit(['OL-2611-0002', 'OL-2611-0004', 'OL-2611-0005']), 'OL-2611-0006', '0001 and 0003 were deleted');
  assert.equal(submit(['OL-2610-0009', 'OL-2611-0002']), 'OL-2611-0003', 'other months do not count');
  assert.equal(submit(['OL-2611-0002'], ['OL-2611-0007', '', 'VR-2611-0050']), 'OL-2611-0008', 'a deleted newest number in the log is not reused');
});

test('approving a listing with a duplicate number renumbers only that listing, and a wrong key is still refused', () => {
  const c: any = { Utilities: {} };
  runInNewContext(source, c);
  const C = c.DH_OWNER_COLUMNS, at = (n: string) => C.indexOf(n);
  const row = (ref: string, key: string, status: string, title: string) => { const a = C.map(() => ''); a[at('Reference')] = ref; a[at('Review Key')] = key; a[at('Status')] = status;
    a[at('Title')] = title; a[at('Public Listing')] = JSON.stringify({ title }); a[at('Listed By')] = 'agent'; return a; };
  const rows = [row('OL-2611-0004', 'oldkey', 'rejected', 'Old'), row('OL-2611-0005', 'k5', 'published', 'Five'), row('OL-2611-0004', 'newkey', 'pending review', 'New')];
  const sent: string[] = [], emails: any[] = [];
  Object.assign(c, { dhOwnerSheet_: () => ({ getRange: (r: number, k: number) => ({ setValue: (v: any) => { rows[r - 2][k - 1] = v; } }) }), dhOwnerRows_: () => rows.map(r => r.map(String)),
    sheet: () => ({ getLastRow: () => 1 }), log: () => {}, ack: () => {}, tg: () => ({}), dhLeadChat_: () => '5', dhLeadHtml_: String, dhAdminSend_: (t: string) => sent.push(t),
    dhOwnerNotify_: () => {}, dhOwnerDateText_: String, dhOwnerEmail_: (_o: any, ref: string, kind: string) => { emails.push([ref, kind]); return 'x'; } });
  const press = (key: string) => c.dhOwnerAction_({ data: 'O|OL-2611-0004|' + key + '|p', from: { id: 5 }, message: { chat: { id: 5 }, message_id: 1 } });
  assert.throws(() => press('wrong'), /UNAUTHORIZED_AGENT/);
  assert.equal(press('newkey').status, 'owner_published');
  assert.equal(rows[2][at('Reference')], 'OL-2611-0006'); assert.equal(rows[2][at('Status')], 'published');
  assert.equal(rows[0][at('Reference')], 'OL-2611-0004'); assert.equal(rows[0][at('Status')], 'rejected', 'the older listing is untouched');
  assert.deepEqual(emails, [['OL-2611-0006', 'agent_published']]);
  assert.match(sent[0], /0006/); assert.match(rows[2][at('Notes')], /renumbered from OL-2611-0004/);
});

test('the privacy filter hides a name or unit as a whole word only, and still hides contact details anywhere', () => {
  const c: any = { Utilities: {} };
  runInNewContext(source, c);
  const title = (t: string, name: string, unit = '') => c.dhOwnerPublicListing_({ title: t, location: {}, photos: [] }, { name, email: 'a@x.test', phone: '+94771234567' },
    { unit, street: '12 Lake Rd', building: '' }).title;
  assert.equal(title('Annex in Kandy', 'Ann'), 'Annex in Kandy');
  assert.equal(title('Studio Apartment', 'Studio A'), 'Studio Apartment');
  assert.equal(title('Flat of Ann, Kandy', 'ann'), 'Flat of [private detail omitted], Kandy');
  assert.equal(title('Unit 12-B flat', 'Kamal', '12-B'), 'Unit [private detail omitted] flat');
  assert.equal(title('Tower 112-BX', 'Kamal', '12-B'), 'Tower 112-BX');
  assert.equal(title('Call 0771234567 or a@x.test at 12 Lake Rd', 'J. (Jo) Silva'), 'Call [private detail omitted] or [private detail omitted] at [private detail omitted]');
});

test('a listing keeps only a known view', () => {
  const c: any = { Utilities: {} };
  runInNewContext(source, c);
  const pub = (view: unknown) => c.dhOwnerPublicListing_({ title: 'Flat', location: {}, photos: [], view }, { name: 'A', email: 'a@x.test', phone: '+94771234567' }, {}).view;
  assert.equal(pub('sea'), 'sea'); assert.equal(pub('golf'), 'golf');
  assert.equal(pub('<b>ocean</b>'), undefined); assert.equal(pub(undefined), undefined);
});
