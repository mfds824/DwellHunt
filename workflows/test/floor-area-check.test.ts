import { test } from 'node:test';
import assert from 'node:assert/strict';
// The live site's listing form model (the build copy the website is published from).
const model = await import(new URL('../.wrangler/site-agents/owner-listing-model.js', import.meta.url).href);

const draft = (extra: Record<string, unknown>) => ({ ...model.createOwnerDraft({ listingPurpose: 'rent', propertyCategory: 'apartment' }), ...extra });

test('a floor area too big for the bedrooms is flagged, with a square-feet hint when square metres were chosen', () => {
  const sqm = model.floorAreaWarning(draft({ bedrooms: '2', floorArea: '1500', floorUnit: 'sqm' }));
  assert.match(sqm, /1,500 sqm is very large for 2 bedrooms \(about 16,146 sqft\)\. Did you mean square feet\?/);
  assert.match(model.floorAreaWarning(draft({ bedrooms: '4', floorArea: '5000', floorUnit: 'sqm' })), /Did you mean square feet/);
  assert.match(model.floorAreaWarning(draft({ bedrooms: '1', floorArea: '6000', floorUnit: 'sqft' })), /6,000 sqft is very large for 1 bedroom\. Please check/);
  assert.ok(model.unusualFigures(draft({ bedrooms: '2', floorArea: '1500', floorUnit: 'sqm', price: '150000' })).some((w: string) => /Did you mean square feet/.test(w)),
    'it is also listed with the other figures to confirm before sending');
});

test('normal sizes, large homes within reason, and empty fields raise nothing', () => {
  assert.equal(model.floorAreaWarning(draft({ bedrooms: '2', floorArea: '1500', floorUnit: 'sqft' })), '');
  assert.equal(model.floorAreaWarning(draft({ bedrooms: '2', floorArea: '3500', floorUnit: 'sqft' })), '');
  assert.equal(model.floorAreaWarning(draft({ bedrooms: '3', floorArea: '140', floorUnit: 'sqm' })), '');
  assert.equal(model.floorAreaWarning(draft({ bedrooms: '', floorArea: '', floorUnit: 'sqft' })), '');
});
