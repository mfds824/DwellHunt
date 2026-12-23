import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const at = (f: string) => new URL('../.wrangler/site-agents/' + f, import.meta.url);

test('How it works leads with the result, leaves the payment warning to the booking form and footer', () => {
  const js = readFileSync(at('homepage.js'), 'utf8'), part = js.slice(js.indexOf('function FeatureCards'), js.indexOf('dh-how-owners'));
  assert.match(part, /See the home before you travel/);
  assert.doesNotMatch(js.slice(js.indexOf('function FeatureCards'), js.indexOf('function AreaTiles')), /advance|deed/);
  assert.match(js, /Before paying any money, have a lawyer check the deed/);
  assert.match(readFileSync(at('owner-listings-feed.js'), 'utf8'), /never asks for an advance/);
  assert.match(part, /Your new home starts with a hello/); assert.doesNotMatch(part, /DwellHunt Verified/); // generated people carry no badge
  assert.match(part, /"How it works:"/); // the menu and footer links still name this section
  for (const photo of ['video', 'people', 'times']) assert.ok(existsSync(at(`assets/feature-${photo}.webp`)));
  for (const photo of ['apartment', 'house']) assert.ok(existsSync(at(`assets/saved-${photo}.webp`)));
  const css = readFileSync(at('homepage.css'), 'utf8');
  assert.equal(css.split('{').length, css.split('}').length);
});
