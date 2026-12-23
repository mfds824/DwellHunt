import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const site = (f: string) => readFileSync(new URL('../.wrangler/site-agents/' + f, import.meta.url), 'utf8');

test('WhatsApp shows once beside the enquiry form, and again only in the phone bar', () => {
  assert.doesNotMatch(site('owner-listings-feed.js'), /dh-wa-button/); // not inside "Enquiry sent"
  assert.equal(site('listing-page.js').match(/className: 'dh-button dh-wa-button', href: ways\.chat/g)!.length, 2);
});
