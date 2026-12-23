import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// The live site's copy (the build folder the website is published from).
const site = new URL('../.wrangler/site-agents/', import.meta.url);
const { spellingFixes, applySpellingFixes, suggestWord } = await import(new URL('spelling.js', site).href);

test('common property words that are misspelt get a suggestion that keeps the capitals', () => {
  assert.deepEqual(spellingFixes('Prime Resedencies'), [{ from: 'Resedencies', to: 'Residencies' }]);
  assert.equal(applySpellingFixes('Spacous apartmnet with balcany in Kirulapane', spellingFixes('Spacous apartmnet with balcany in Kirulapane')),
    'Spacious apartment with balcony in Kirulapana');
  assert.equal(suggestWord('LUXERY'), 'LUXURY');
  assert.equal(suggestWord('Penthose'), 'Penthouse');
});

test('correct words, other spellings of place names, short words and names we do not know are left alone', () => {
  for (const text of ['Ceiling height is high, power backup, garden view', 'Kirulapone and Wellawatta, close to Dehiwela',
    'Beautifully kept, conditions apply, unfinished annexes', 'Fairway Latitude, Park Heights, Rex Residencies', 'Tower A, 3rd floor, Kandy road'])
    assert.deepEqual(spellingFixes(text), [], text);
});

test('the listing form offers the suggestion under title, project name and description, and only changes text on a tap', () => {
  const form = readFileSync(new URL('owner-listing.js', site), 'utf8');
  assert.match(form, /const SPELL_KEYS = \['title', 'building', 'description'\]/);
  assert.match(form, /spellCheck: true/, 'the browser underlines mistakes in those fields');
  assert.match(form, /onClick: \(\) => change\(key, applySpellingFixes\(d\[key\], fixes\)\)/, 'text changes only from the Use this / Fix spelling button');
  assert.match(form, /'Keep as typed'/);
});
