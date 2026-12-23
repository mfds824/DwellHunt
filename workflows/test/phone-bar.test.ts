import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// The live site's copy (the build folder the website is published from).
const site = new URL('../.wrangler/site-agents/', import.meta.url);
const { phoneWithCode, splitPhone } = await import(new URL('phone-field.js', site).href);
const read = (f: string) => readFileSync(new URL(f, site), 'utf8');

test('the phone bar joins the country code and number, dropping a leading 0, and keeps a number typed with its own code', () => {
  assert.equal(phoneWithCode('+94', '077 123 4567'), '+94771234567');
  assert.equal(phoneWithCode('+94', '771234567'), '+94771234567');
  assert.equal(phoneWithCode('+44', '07911 123456'), '+447911123456');
  assert.equal(phoneWithCode('+94', '+44 7911 123456'), '+447911123456', 'a + number wins over the picked code');
  assert.equal(phoneWithCode('+94', '0044 7911 123456'), '+447911123456');
  assert.equal(phoneWithCode('+94', ''), '');
  assert.equal(phoneWithCode(undefined, '0771234567'), '+94771234567', 'Sri Lanka when no code was chosen');
});

test('a saved number opens back in the bar with its country, Sri Lanka first', () => {
  assert.deepEqual(splitPhone('94112345678'), { country: 'LK', code: '+94', number: '112345678' });
  assert.deepEqual(splitPhone('+447911123456'), { country: 'GB', code: '+44', number: '7911123456' });
  assert.deepEqual(splitPhone(''), { country: 'LK', code: '+94', number: '' });
});

test('every phone box on the site uses the bar with Sri Lanka chosen', () => {
  for (const [file, ids] of [['owner-listings-feed.js', ['dh-vb-phone', 'dh-ol-phone']], ['agent-portal.js', ['dh-agent-phone', 'dh-agent-call-phone']], ['owner-listing.js', ['dh-owner-phoneNumber']]] as const) {
    const code = read(file);
    for (const id of ids) assert.match(code, new RegExp(`h\\(PhoneField, \\{[^}]*id: '${id}'`), `${file} ${id}`);
    assert.doesNotMatch(code, /h\('input', \{[^}]*type: 'tel'/, `${file} has no plain phone box left`);
  }
  const old = read('viewing-ui.js');
  assert.match(old, /<img class="dh-wa-flag" src="\.\/assets\/flags\/lk\.svg"/);
  assert.match(old, /<option value="\+94" data-iso="lk" selected>/);
  assert.match(read('owner-listings-feed.js'), /phoneCountry: 'LK', phoneCode: '\+94'/);
});
