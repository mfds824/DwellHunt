import { test } from 'node:test';
import assert from 'node:assert/strict';

const { onReturn, noteChanges } = await import('../.wrangler/site-agents/agent-leads.js');

test('leads reload when the agent comes back, not while hidden and not over and over', () => {
  const doc: any = new EventTarget(), win = new EventTarget(); let time = 0, calls = 0;
  const go = (at: number, state: string, from: any = doc) => { time = at; doc.visibilityState = state; from.dispatchEvent(new Event(from === doc ? 'visibilitychange' : 'focus')); return calls; };
  const stop = onReturn(() => { calls++; }, 10000, doc, win as any, () => time);
  assert.equal(go(5000, 'visible'), 0, 'just loaded');
  assert.equal(go(20000, 'hidden'), 0);
  assert.equal(go(30000, 'visible'), 1);
  assert.equal(go(30010, 'visible', win), 1, 'focus right after does not load twice');
  assert.equal(go(50000, 'visible', win), 2);
  stop(); assert.equal(go(90000, 'visible'), 2);
});

test('saving a note sends only what changed, so a reminder set in Telegram is kept', () => {
  assert.deepEqual(noteChanges({ note: '', followUp: '' }, 'Likes the view', ''), { note: 'Likes the view' });
  assert.deepEqual(noteChanges({ note: 'a', followUp: '2026-12-21' }, 'a', ''), { followUp: '' }, 'clearing a date is a change');
  assert.deepEqual(noteChanges({ note: 'a' }, 'a', ''), {});
});
