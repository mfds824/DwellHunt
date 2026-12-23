import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runInNewContext } from 'node:vm';

// listing-page.js imports other site modules by versioned URLs; copy the two it needs with the versions removed.
const dir = mkdtempSync(join(tmpdir(), 'dh-quarter-'));
for (const name of ['listing-page', 'verified-badge', 'fact-icons'])
  writeFileSync(join(dir, name + '.mjs'), readFileSync(new URL(`../.wrangler/site-agents/${name}.js`, import.meta.url), 'utf8')
    .replace(/from '\.\/([\w-]+)\.js\?v=[\w-]+'/g, "from './$1.mjs'"));

test('quarterly and yearly rent give the right advance in the move-in cost', async () => {
  const { moveInCost } = await import(pathToFileURL(join(dir, 'listing-page.mjs')).href);
  assert.deepEqual(moveInCost({ price: 300000, billingPeriod: 'quarter', advanceMonths: 6, securityDeposit: 50000 }), { advance: 600000, months: 6, deposit: 50000, total: 650000 });
  assert.equal(moveInCost({ price: 1200000, billingPeriod: 'year', advanceMonths: 3 }).advance, 300000);
  assert.equal(moveInCost({ price: 100000, billingPeriod: 'month', advanceMonths: 3 }).advance, 300000);
});

test('Apps Script keeps quarterly as the listing price period', () => {
  const c: any = {};
  runInNewContext(readFileSync(new URL('../apps-script/OwnerListings.gs', import.meta.url), 'utf8'), c);
  assert.equal(c.dhOwnerPricePeriod_({ purpose: 'rent', billingPeriod: 'quarter' }), 'quarter');
  assert.equal(c.dhOwnerPriceText_({ purpose: 'rent', billingPeriod: 'quarter', currency: 'LKR', price: 300000 }), 'LKR 300,000 / quarter');
});
