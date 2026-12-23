import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'dh-profile-'));
for (const name of ['agent-profiles', 'verified-badge', 'place-line'])
  writeFileSync(join(dir, name + '.mjs'), readFileSync(new URL(`../.wrangler/site-agents/${name}.js`, import.meta.url), 'utf8')
    .replace(/from '\.\/([\w-]+)\.js\?v=[\w-]+'/g, "from './$1.mjs'"));

test('profile listings filter by rent or sale and type, and sort by newest or price', async () => {
  const { profileListings } = await import(pathToFileURL(join(dir, 'agent-profiles.mjs')).href);
  const list = [
    { reference: 'A', purpose: 'rent', category: 'apartment', price: 150000, publishedAt: '2026-11-01' },
    { reference: 'B', purpose: 'buy', category: 'villa', price: 90000000, publishedAt: '2026-11-20' },
    { reference: 'C', purpose: 'rent', category: 'annex', price: 60000, publishedAt: '2026-11-10' },
  ];
  const refs = (o: any) => profileListings(list, o).map((l: any) => l.reference).join('');
  assert.equal(refs({}), 'BCA');
  assert.equal(refs({ purpose: 'rent' }), 'CA');
  assert.equal(refs({ purpose: 'buy' }), 'B');
  assert.equal(refs({ type: 'annex' }), 'C');
  assert.equal(refs({ sort: 'price-up' }), 'CAB');
  assert.equal(refs({ sort: 'price-down', purpose: 'rent' }), 'AC');
  assert.equal(list.map(l => l.reference).join(''), 'ABC', 'the original list is not reordered');
});
