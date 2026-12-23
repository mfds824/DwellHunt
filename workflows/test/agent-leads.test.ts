import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash, randomUUID } from 'node:crypto';
import worker, { agentSafeResponse } from '../cloudflare/worker';

const source = ['Code.gs', 'Agents.gs', 'Leads.gs', 'AgentLeads.gs', 'AgentViewings.gs']
  .map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');
const MINE = 'AG-2611-0001', OTHER = 'AG-2611-0002';

function setup(status = 'approved') {
  const sheets: Record<string, any[][]> = {};
  const c: any = { PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => /LEAD_RETENTION_DAYS$/.test(k) ? '730' : null }) },
    Utilities: { getUuid: () => randomUUID(), DigestAlgorithm: { SHA_256: 's' },
      computeDigest: (_: string, s: string) => [...createHash('sha256').update(s).digest()].map(b => (b > 127 ? b - 256 : b)) } };
  runInNewContext(source, c);
  c.sheet = (name: string, cols: string[]) => {
    const rows = sheets[name] ||= [cols.slice()];
    return { getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push(r.slice()); },
      getRange: (row: number, col: number, nr = 1, nc = 1) => ({
        getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(col - 1, col - 1 + nc).map(v => String(v ?? ''))),
        setValue: (v: any) => { rows[row - 1][col - 1] = v; },
        setValues: (vs: any[][]) => { vs.forEach((r, i) => r.forEach((v, j) => { rows[row - 1 + i][col - 1 + j] = v; })); } }) };
  };
  c.log = () => {}; c.DH_VIEWING_CONTEXT_ = 'production'; c.safeCell = (v: any) => v;
  c.dhLeadSheet_ = () => c.sheet('DwellHunt_Leads', c.DH_LEAD_COLUMNS);
  c.dhOwnerSheet_ = () => null; c.dhOwnerCol_ = (n: string) => ['Agent ID', 'Reference', 'Title'].indexOf(n);
  c.dhOwnerRows_ = () => [[MINE, 'OL-2611-0001', 'My flat'], [OTHER, 'OL-2611-0002', 'Their flat']];
  const agent = (id: string) => c.DH_AGENT_COLUMNS.map((k: string) => ({ 'Agent ID': id, Status: status, Name: id, Email: id + '@x.test' } as any)[k] ?? '');
  sheets.DwellHunt_Agents = [c.DH_AGENT_COLUMNS.slice(), agent(MINE), agent(OTHER)];
  const lead = (id: string, ref: string, date = '2026-12-10T05:00:00.000Z') => c.DH_LEAD_COLUMNS.map((k: string) =>
    ({ 'Lead ID': id, 'Property ID': ref, Date: date, 'Customer Name': 'Buyer ' + id, Phone: '+94771234567', 'Lead Status': 'new', 'Ai lead priority': 'HOT' } as any)[k] ?? '');
  sheets.DwellHunt_Leads = [c.DH_LEAD_COLUMNS.slice(), lead('L1', 'OL-2611-0001'), lead('L2', 'OL-2611-0002'), lead('L3', MINE)];
  const session = (id: string) => c.dhAgentStartSession_({ s: c.sheet('DwellHunt_Agents', c.DH_AGENT_COLUMNS), row: id === MINE ? 2 : 3 }, { id }, 'code', true).session;
  return { c, sheets, session, lead };
}

test('an agent sees only enquiries about their own listings and profile, newest first', () => {
  const h = setup(), r = h.c.dhAgentLeads_({ session: h.session(MINE) });
  assert.deepEqual([...r.leads].map((l: any) => l.id), ['L3', 'L1']);
  assert.equal(r.leads[1].about, 'My flat');
});

test('stages, notes and follow-up are saved on own leads only, and only allowed steps', () => {
  const h = setup(), session = h.session(MINE);
  h.c.dhAgentLeadUpdate_({ session, leadId: 'L1', op: 'c', note: 'Call Friday', followUp: '2026-12-20' });
  h.c.dhAgentLeadUpdate_({ session, leadId: 'L1', note: 'Called', followUp: '' });
  const l = h.c.dhAgentLeads_({ session }).leads.find((x: any) => x.id === 'L1');
  assert.equal(l.status, 'contacted'); assert.equal(l.note, 'Called'); assert.equal(l.followUp, '');
  assert.equal(h.sheets.DwellHunt_Agent_Lead_Notes.length, 2, 'one note row per lead, updated in place');
  assert.throws(() => h.c.dhAgentLeadUpdate_({ session, leadId: 'L1', op: 'c' }), /INVALID_REQUEST/, 'not a step from "contacted"');
  assert.throws(() => h.c.dhAgentLeadUpdate_({ session, leadId: 'L2', op: 'c' }), /NOT_FOUND/, 'another agent\'s lead');
  assert.throws(() => h.c.dhAgentLeadUpdate_({ session, leadId: 'L1', followUp: 'soon' }), /INVALID_REQUEST/);
});

test('a pending agent has no lead access', () => {
  const h = setup('pending'), session = h.session(MINE);
  assert.throws(() => h.c.dhAgentLeads_({ session }), /SIGNED_OUT/);
  assert.throws(() => h.c.dhAgentLeadUpdate_({ session, leadId: 'L1', op: 'c' }), /SIGNED_OUT/);
});

test('retention erases the note with the lead, and the inbox shows no personal details', () => {
  const h = setup(), session = h.session(MINE);
  h.c.dhAgentLeadUpdate_({ session, leadId: 'L1', note: 'Lives near the school', followUp: '2026-12-20' });
  h.sheets.DwellHunt_Leads[1][h.c.DH_LEAD_COLUMNS.indexOf('Date')] = '2020-01-01T00:00:00.000Z';
  h.c.dhLeadRetention_('LIVE_');
  const l = h.c.dhAgentLeads_({ session }).leads.find((x: any) => x.id === 'L1');
  assert.equal(l.erased, true); assert.equal(l.name, ''); assert.equal(l.note, ''); assert.equal(l.followUp, '');
});

test('Worker: lead routes need a session, and only listed lead fields reach the browser', async () => {
  const env = { WEBSITE_ORIGIN: 'https://site.example.test', VIEWING_BACKEND: 'apps-script', AUTOMATION_ENVIRONMENT: 'production',
    APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/dummy/exec', APPS_SCRIPT_AUTH_BODY_JSON: '{"gatewaySecret":"dummy"}' } as any;
  const post = (path: string, body: unknown) => worker.fetch(new Request('https://api.example.test/api/dwellhunt/agents/' + path,
    { method: 'POST', headers: { Origin: env.WEBSITE_ORIGIN, 'Content-Type': 'text/plain' }, body: JSON.stringify(body) }), env);
  assert.equal((await post('leads', {})).status, 401);
  assert.equal((await post('leads/update', { leadId: 'L1' })).status, 401);
  const safe = agentSafeResponse({ ok: true, httpStatus: 200, leads: [{ id: 'L1', next: ['c', 'x'], secret: 's', 'Alert Key': 'k' }] }) as any;
  assert.equal('secret' in safe.leads[0] || 'Alert Key' in safe.leads[0], false);
  assert.deepEqual(safe.leads[0].next, ['c']);
});
