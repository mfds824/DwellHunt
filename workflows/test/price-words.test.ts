import { test } from 'node:test';
import assert from 'node:assert/strict';
const prices = await import(new URL('../.wrangler/site-agents/price-input.js', import.meta.url).href);

test('amounts in words use lakhs below one million, then millions', () => {
  assert.equal(prices.priceInWords('100000', 'LKR'), 'One lakh rupees');
  assert.equal(prices.priceInWords('150000', 'LKR'), 'One lakh fifty thousand rupees');
  assert.equal(prices.priceInWords('1000000', 'LKR'), 'One million rupees');
  assert.equal(prices.priceInWords('1500000', 'LKR'), 'One million five lakh rupees');
  assert.equal(prices.priceInWords('25500000', 'LKR'), 'Twenty-five million five lakh rupees');
  assert.equal(prices.priceInWords('1500000', 'USD'), 'One million five hundred thousand US dollars');
  assert.equal(prices.priceSummary('1000000', 'LKR'), 'LKR 1 million · One million rupees');
});
