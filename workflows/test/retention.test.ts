import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (f: string) => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8');

// A sheet that supports just what the retention jobs use.
const fakeSheet = (rows: string[][]) => ({
  getLastRow: () => rows.length + 1,
  getRange: (row: number, col: number, height = 1, width = 1) => ({
    getDisplayValues: () => rows.slice(row - 2, row - 2 + height).map(r => r.slice(col - 1, col - 1 + width)),
    setValue: (v: string) => { rows[row - 2][col - 1] = v; },
  }),
});

const load = (props: Record<string, string>, leadRows: string[][] = [], waRows: string[][] = []) => {
  const c: any = vm.createContext({
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null }) },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => fakeSheet(waRows) }) },
  });
  vm.runInContext([read('Code.gs'), read('Leads.gs'), read('WhatsApp.gs')].join('\n'), c);
  c.dhLeadSheet_ = () => fakeSheet(leadRows);
  c.log = () => {};
  return c;
};

const daysAgo = (n: number) => new Date(Date.now() - n * 86400000).toISOString();
const lead = (c: any, values: Record<string, string>) => (c.DH_LEAD_COLUMNS as string[]).map(k => values[k] ?? '');
const person = { 'Customer Name': 'Nimal', Phone: '0770000000', Email: 'a@example.com', Message: 'hello', 'Consent At': 'then', 'Consent Version': 'v1' };

test('nothing is removed until a retention period of at least 90 days is set', () => {
  for (const value of [undefined, '', '30', 'ten']) {
    const rows: string[][] = [];
    const c = load(value === undefined ? {} : { SPREADSHEET_ID: 's', LEAD_RETENTION_DAYS: value }, rows);
    rows.push(lead(c, { ...person, Date: daysAgo(2000) }));
    assert.equal(c.dhLeadRetention_(''), 0);
    assert.ok(rows[0].includes('Nimal'));
  }
});

test('old enquiries lose personal details but keep consent; recent ones and deals stay', () => {
  const rows: string[][] = [];
  const c = load({ SPREADSHEET_ID: 's', LEAD_RETENTION_DAYS: '365' }, rows);
  rows.push(lead(c, { ...person, Date: daysAgo(400) }),
    lead(c, { ...person, Date: daysAgo(30) }),
    lead(c, { ...person, Date: daysAgo(400), 'Status Updated At': daysAgo(10) }),
    lead(c, { ...person, Date: daysAgo(400), Outcome: 'deal' }));
  assert.equal(c.dhLeadRetention_(''), 1);
  const get = (i: number, k: string) => rows[i][(c.DH_LEAD_COLUMNS as string[]).indexOf(k)];
  for (const k of ['Customer Name', 'Phone', 'Email', 'Message']) assert.equal(get(0, k), '');
  assert.equal(get(0, 'Consent Version'), 'v1');
  assert.ok(get(0, 'Redacted At'));
  for (const i of [1, 2, 3]) assert.equal(get(i, 'Customer Name'), 'Nimal');
  assert.equal(c.dhLeadRetention_(''), 0);
});

test('live retention uses its own setting', () => {
  const rows: string[][] = [];
  const c = load({ SPREADSHEET_ID: 's', LEAD_RETENTION_DAYS: '365' }, rows);
  rows.push(lead(c, { ...person, Date: daysAgo(400) }));
  assert.equal(c.dhLeadRetention_('LIVE_'), 0);
});

test('old WhatsApp messages lose number, name and text', () => {
  const wa = [[daysAgo(400), 'in', '94770000000', 'Nimal', 'text', 'hi', 'id1', 'received'],
    [daysAgo(1), 'in', '94770000000', 'Nimal', 'text', 'hi', 'id2', 'received']];
  const c = load({ SPREADSHEET_ID: 's', WHATSAPP_RETENTION_DAYS: '365' }, [], wa);
  assert.equal(c.dhWaRetention_(''), 1);
  assert.deepEqual(wa[0].slice(1), ['in', '', '', 'text', '', 'id1', 'redacted']);
  assert.equal(wa[1][3], 'Nimal');
});
