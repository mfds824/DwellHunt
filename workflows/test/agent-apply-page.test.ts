import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const js = readFileSync(new URL('../.wrangler/site-agents/agent-portal.js', import.meta.url), 'utf8');
const apply = js.slice(js.indexOf('const APPLY_REASONS'), js.indexOf('/** Uploads one photo'));

test('the apply page leads with what agents get, and its sample is marked as made up', () => {
  assert.match(apply, /h\('h1', null, 'Know which buyer to call first'\)/);
  assert.match(apply, /'Sample'/); assert.match(apply, /These buyers are not real\./);
  assert.match(apply, /className: 'dh-crm', 'aria-hidden': 'true'/);
});

test('the application still sends the same details, with consent and the security check', () => {
  assert.match(apply, /agentCall\('signup', \{ name: [^\n]*email: [^\n]*phone, registrationNo/);
  assert.match(apply, /consent: true, showPhone: true, turnstile_token: token/);
  assert.match(apply, /if \(!f\.consent\) missing\.push\('consent'\)/); assert.match(apply, /if \(!token\)/);
});

test('the page makes only the promise the owner of DwellHunt agreed to on 2026-12-22', () => {
  assert.match(apply, /'Free for agents now\.'\), ' No commission on your deals\. We’ll tell you before any price changes\.'/);
  assert.doesNotMatch(apply, /guarantee|free forever|always free/i);
});
