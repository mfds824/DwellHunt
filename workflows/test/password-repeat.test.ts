import { test } from 'node:test';
import assert from 'node:assert/strict';

const { repeatProblem, passwordKey } = await import('../.wrangler/site-agents/password-strength.js');

test('a new password has to be typed the same way twice', () => {
  assert.equal(repeatProblem('river lamp coconut', 'river lamp coconut'), '');
  assert.match(repeatProblem('river lamp coconut', ''), /again/);
  for (const wrong of ['river lamp coconu', 'River lamp coconut', 'river lamp coconut ']) assert.match(repeatProblem('river lamp coconut', wrong), /different/);
});

test('two spellings of the same letters count as a match, because they give the same key', async () => {
  assert.equal(repeatProblem('cafe\u0301 river lamp', 'caf\u00e9 river lamp'), '');
  assert.equal(await passwordKey('cafe\u0301 river lamp', 'a@b.lk'), await passwordKey('caf\u00e9 river lamp', 'a@b.lk'));
});
