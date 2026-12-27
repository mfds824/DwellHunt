import { rulesFor } from './owner-listing-model.js?v=20261228-ag12';

// The key facts and the description as the "how your listing will look" card shows them. Suggestions: description-editor.js.
const text = value => String(value ?? '').trim().replace(/\s+/g, ' ');
const entered = value => text(value) !== '' && Number.isFinite(Number(value)) && Number(value) >= 0;
const count = (value, singular, plural = singular + 's') => `${Number(value).toLocaleString('en-US')} ${Number(value) === 1 ? singular : plural}`;
export function listingKeyFacts(d) {
  const rules = rulesFor(d.selection.propertyCategory), facts = [];
  if (rules.rooms && entered(d.bedrooms)) facts.push({ icon: '🛏', label: count(d.bedrooms, 'bedroom') });
  if (rules.rooms && entered(d.bathrooms)) facts.push({ icon: '🛁', label: count(d.bathrooms, 'bathroom') });
  if (rules.roomOnly && d.bathroomType) facts.push({ icon: '🛁', label: d.bathroomType === 'attached' ? 'Attached bathroom' : 'Shared bathroom' });
  if (!rules.landOnly && !rules.roomOnly && entered(d.parking)) facts.push({ icon: '🚗', label: count(d.parking, 'parking space') });
  if (rules.floorArea && Number(d.floorArea) > 0) facts.push({ icon: '📐', label: `${Number(d.floorArea).toLocaleString('en-US')} ${d.floorUnit}` });
  if ((rules.land || (rules.annex && d.selection.listingPurpose === 'buy')) && Number(d.landArea) > 0) facts.push({ icon: '🌳', label: `${Number(d.landArea).toLocaleString('en-US')} ${d.landUnit}` });
  return facts;
}
export function descriptionBlocks(value) {
  const blocks = [];
  for (const line of String(value || '').split(/\r?\n/)) {
    if (/^\s*[•*-]\s+/.test(line)) {
      const item = line.replace(/^\s*[•*-]\s+/, '');
      if (blocks.at(-1)?.type === 'list') blocks.at(-1).items.push(item); else blocks.push({ type: 'list', items: [item] });
    } else if (line.trim()) {
      if (blocks.at(-1)?.type === 'paragraph') blocks.at(-1).text += '\n' + line; else blocks.push({ type: 'paragraph', text: line });
    } else if (blocks.at(-1)?.type === 'paragraph') blocks.push({ type: 'break' });
  }
  return blocks.filter(block => block.type !== 'break');
}
