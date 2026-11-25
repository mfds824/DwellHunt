// Runs against the published website source (the .wrangler/site-agents worktree), not the older owner-phase-a copy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Copied as .mjs with the cache versions removed, so both files share one model module.
const dir = mkdtempSync(join(tmpdir(), 'dh-titles-'));
const read = (name: string) => readFileSync(new URL(`../.wrangler/site-agents/${name}`, import.meta.url), 'utf8').replace(/(from '\.\/[\w-]+)\.js\?v=[\w-]+'/g, "$1.mjs'");
for (const name of ['owner-listing-model', 'title-suggestions']) writeFileSync(join(dir, `${name}.mjs`), read(`${name}.js`));
const load = (name: string): Promise<any> => import(pathToFileURL(join(dir, `${name}.mjs`)).href);
const model = await load('owner-listing-model'), { suggestOwnerTitles: suggest, titleFactsKey } = await load('title-suggestions');
rmSync(dir, { recursive: true, force: true });

const draft = (category: string, extra = {}, purpose = 'rent') => ({ ...model.createOwnerDraft({ propertyCategory: category, listingPurpose: purpose }),
  ownerName: 'Kamal Perera', phone: '+94771234567', phoneNumber: '0771234567', email: 'k@example.test', city: 'Nugegoda', district: 'Colombo', street: '45 Temple Road', bedrooms: '3', bathrooms: '2', ...extra });

test('a title naming the city is blocked after the owner chooses district only', () => {
  const d = draft('house'); d.title = suggest(d)[0];
  assert.equal(d.title, '3-Bedroom House for Rent in Nugegoda');
  assert.equal(model.titleProblem(d), '');
  const hidden = { ...d, locationPrecision: 'district' };
  assert.match(model.titleProblem(hidden), /district only/);
  assert.match(model.validateOwnerStep(hidden, 4).title, /Nugegoda/);
  assert.ok(model.validateOwnerDraft(hidden).some((s: any) => s.errors.title));
  hidden.title = suggest(hidden)[0];
  assert.equal(hidden.title, '3-Bedroom House for Rent in Colombo');
  assert.equal(model.titleProblem(hidden), '');
  assert.equal(model.ownerSubmission(hidden).publicListing.title, hidden.title);
});

test('every rental type gets three usable titles once its details are entered', () => {
  for (const category of ['house', 'villa', 'apartment', 'annex'])
    assert.equal(suggest(draft(category, { furnishing: 'unfurnished' })).length, 3, category);
  assert.equal(suggest(draft('room', { bathroomType: 'shared' })).length, 3);
  assert.equal(suggest(draft('commercial', { commercialType: 'shop', floorArea: '1200' })).length, 3);
  for (const t of suggest(draft('villa', { features: ['Solar power'], pool: true, furnishing: 'fully-furnished' }))) assert.match(t, /for Rent/);
  assert.ok(suggest(draft('annex', { features: ['Hot water'], separateEntrance: 'yes', annexPosition: 'upstairs' })).includes('Upstairs 3-Bedroom Annex with Separate Entrance for Rent in Nugegoda'));
});

test('wording is tidy', () => {
  assert.ok(suggest(draft('apartment', { sharedFacilities: ['Children’s play area'] })).includes('3-Bedroom Apartment with Children’s Play Area for Rent in Nugegoda'));
  assert.ok(suggest(draft('house', { features: ['24-hour security'] }))[1].includes('24-Hour Security'));
  for (const city of ['nugegoda', 'NUGEGODA']) assert.match(suggest(draft('house', { city }))[0], /in Nugegoda$/);
  assert.match(suggest(draft('house', { city: 'x'.repeat(90) }))[0], /in Colombo$/);
});

test('private details never appear, and public places are not treated as private', () => {
  for (const t of suggest(draft('house', { city: 'Nugegoda 0779998887' }))) assert.ok(!/\d{7}/.test(t), t);
  assert.match(suggest(draft('house', { street: 'Nugegoda' }))[0], /in Nugegoda$/);
  assert.match(suggest(draft('house', { city: 'Kandy', district: 'Kandy', locationPrecision: 'district' }))[0], /in Kandy$/);
  assert.match(suggest(draft('annex', { ownerName: 'Ann' }))[0], /Annex/);
  assert.deepEqual(suggest(draft('villa', { ownerName: 'Villa' })), []);   // the form then asks the owner to write a title
  for (const t of suggest(draft('apartment', { building: 'Havelock City' }))) assert.ok(!/Havelock/.test(t));
  for (const title of ['Call 077 123 4567', 'House by Kamal Perera', 'House at 45 temple road', 'Mail k@other.test', 'House [private detail omitted]'])
    assert.notEqual(model.titleProblem(draft('house', { title })), '', title);
  assert.equal(model.publicText('Ring 0771234567 or +94771234567, Kamal Perera', draft('house')).match(/omitted/g)!.length, 3);
  for (const title of ['3-Bedroom House, LKR 150,000 a month', 'House · 1,200 sqft']) assert.equal(model.titleProblem(draft('house', { title })), '', title);
});

test('changing a fact used by the titles marks suggestions out of date', () => {
  for (const change of [{ bedrooms: '5' }, { furnishing: 'fully-furnished' }, { locationPrecision: 'district' }, { bathrooms: '1' }])
    assert.notEqual(titleFactsKey(draft('house')), titleFactsKey(draft('house', change)));
});
