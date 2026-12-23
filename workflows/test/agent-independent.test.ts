import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = ['Code.gs', 'Agents.gs', 'AgentProfiles.gs', 'OwnerListings.gs'].map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const { hasAgency, agencyText } = await import('../.wrangler/site-agents/agent-profiles.js');

test('an agent without an agency goes by their own name; real agency names are kept', () => {
  const c: any = {}; runInNewContext(source, c);
  for (const word of ['', ' ', 'No', 'none', 'N/A', 'n/a.', 'Nil', '-', 'Independent', 'self-employed', 'Freelance', 'No agency'])
    assert.equal(c.dhAgencyOrName_(word, 'Lasith K'), 'Lasith K', word);
  for (const name of ['Lanka Homes', 'Independent Realty', 'No 1 Homes', 'Nona Estates', 'NAI Global', 'ලංකා නිවාස'])
    assert.equal(c.dhAgencyOrName_(name, 'Lasith K'), name, name);
  // Someone already saved with "No" is corrected wherever the profile is read, without changing the sheet.
  const row = c.DH_AGENT_COLUMNS.map((k: string) => ({ Name: 'Lasith K', Agency: 'No' } as any)[k] ?? '');
  assert.equal(c.dhAgentProfile_(row).agency, 'Lasith K');
  assert.equal(c.dhPublicAgent_(row, {}, ['no']).agency, 'Lasith K');
});

test('the application email and the admin alert say independent agent', () => {
  const mail: any[] = [], sent: any[] = [], rows: any[][] = [];
  const c: any = { Utilities: { formatDate: () => '2612', getUuid: () => 'a-b-c-d'.repeat(5) }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) } };
  runInNewContext(source, c);
  Object.assign(c, { dhAgentSheet_: () => ({ appendRow: (r: any[]) => rows.push(r), getLastRow: () => rows.length + 1, getRange: () => ({ setValue: () => {}, getDisplayValues: () => rows }) }),
    safeCell: (v: any) => v, log: () => {}, dhAgentSite_: () => 'https://site.test', dhTelegramDisabled_: () => false, dhLeadHtml_: (s: any) => String(s), dhLeadWhatsApp_: () => '', dhLeadChat_: () => '1',
    tg: (_: string, d: any) => { sent.push(d); return {}; }, dhAgentMail_: (_i: string, _t: string, _s: string, text: string) => { mail.push(text); return 'ok'; } });
  const apply = (agency: string, email: string) => c.dhAgentSignup_({ name: 'Lasith K', agency, email, phone: '+94771234567', consent: true });
  assert.equal(apply('No', 'a@b.test').status, 'pending');
  assert.equal(rows[0][c.DH_AGENT_COLUMNS.indexOf('Agency')], 'Lasith K');
  assert.match(mail[0], /as an independent agent\. Your agent ID/); assert.match(sent[0].text, /Lasith K<\/b> · Independent agent[\s\S]*ask for one proof/);
  apply('Lanka Homes', 'c@d.test');
  assert.match(mail[1], /as an agent with Lanka Homes\./); assert.match(sent[1].text, /check the agency/);
});

test('a listing already saved under "No" shows the agent by name; every other listing keeps its contact', () => {
  const c: any = {}; runInNewContext(source, c);
  const row = (cols: string[], v: any) => cols.map(k => v[k] ?? '');
  const agents = [row(c.DH_AGENT_COLUMNS, { 'Agent ID': 'AG-1', Name: 'Lasith K', Agency: 'No' })];
  const listing = (ref: string, agent: string, displayName: string) => { const r: any[] = []; const set = (k: string, v: string) => { r[c.dhOwnerCol_(k)] = v; };
    set('Reference', ref); set('Status', 'published'); set('Agent ID', agent); set('Expires At', '2099-01-01T00:00:00Z'); set('Public Listing', JSON.stringify({ title: ref, contact: { via: 'DwellHunt', displayName } })); return r; };
  Object.assign(c, { dhAgentSheet_: () => 'agents', dhAgentRows_: () => agents, dhOwnerSheet_: () => 'owners',
    dhOwnerRows_: () => [listing('A', 'AG-1', 'No'), listing('B', 'AG-2', 'Parakrama'), listing('C', '', 'Private owner'), listing('D', 'AG-9', 'No')] });
  assert.deepEqual([...c.dhOwnerListingsPublic_().listings].map((l: any) => l.contact.displayName), ['Lasith K', 'Parakrama', 'Private owner', 'DwellHunt agent']);
  c.dhAgentSheet_ = () => { throw new Error('no sheet'); };
  assert.equal(c.dhOwnerListingsPublic_().listings.length, 4, 'a problem with the agents sheet never hides listings');
});

test('the site shows Independent agent only when there is no agency', () => {
  assert.equal(agencyText({ name: 'Lasith K', agency: 'lasith k ' }), 'Independent agent');
  assert.equal(agencyText({ name: 'Lasith K', agency: '' }), 'Independent agent');
  assert.equal(agencyText({ name: 'Kasun', agency: 'Parakrama' }), 'Parakrama'); assert.equal(hasAgency(null), false);
});

test('a new agent who saw the notice starts with the number on; an older form leaves it off', () => {
  const rows: any[][] = [], profiles: any[][] = [];
  const c: any = { Utilities: { formatDate: () => '2612', getUuid: () => 'a-b-c-d'.repeat(5) }, PropertiesService: { getScriptProperties: () => ({ getProperty: () => null }) } };
  runInNewContext(source, c);
  const sheetOf = (list: any[][]) => ({ list, appendRow: (r: any[]) => list.push(r), getLastRow: () => list.length + 1, getRange: () => ({ setValue: () => {} }) });
  Object.assign(c, { dhAgentSheet_: () => sheetOf(rows), dhProfileSheet_: () => sheetOf(profiles), dhAgentRows_: (s: any) => s.list, dhOwnerSafeUrl_: () => true,
    safeCell: (v: any) => v, log: () => {}, dhAgentSite_: () => '', dhAgentReviewAlert_: () => '', dhAgentMail_: () => 'ok' });
  const apply = (email: string, more: any) => c.dhAgentSignup_({ name: 'Lasith K', agency: 'No', email, phone: '+94771234567', consent: true, ...more });
  apply('a@b.test', { showPhone: true }); apply('c@d.test', {});
  const id = (n: number) => rows[n][c.DH_AGENT_COLUMNS.indexOf('Agent ID')];
  assert.equal(c.dhProfileOf_(id(0)).showWhatsApp, true); assert.equal(c.dhProfileOf_(id(0)).videoViewings, false);
  assert.equal(c.dhProfileOf_(id(1)).showWhatsApp, false); assert.equal(profiles.length, 1);
  c.dhProfileSheet_ = () => { throw new Error('busy'); };
  assert.equal(apply('e@f.test', { showPhone: true }).status, 'pending', 'a profile problem never loses an application');
});
