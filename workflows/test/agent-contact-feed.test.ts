import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = ['Code.gs', 'Agents.gs', 'AgentProfiles.gs', 'OwnerListings.gs'].map(f => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8')).join('\n');

function setup() {
  const c: any = {}; runInNewContext(source, c);
  const row = (cols: string[], v: any) => cols.map(k => v[k] ?? '');
  const agent = (id: string, status: string, phone: string) => row(c.DH_AGENT_COLUMNS, { 'Agent ID': id, Name: 'Agent ' + id, Agency: 'Homes', Status: status, Phone: phone, Email: 'private@example.test' });
  const profile = (id: string, show: string, call = '') => row(c.DH_PROFILE_COLUMNS, { 'Agent ID': id, 'Show WhatsApp': show, 'Call Phone': call });
  const listing = (ref: string, id: string) => { const r: any[] = []; const set = (k: string, v: string) => { r[c.dhOwnerCol_(k)] = v; };
    set('Reference', ref); set('Status', 'published'); set('Agent ID', id); set('Expires At', '2099-01-01T00:00:00Z'); set('Email', 'owner@example.test');
    set('Public Listing', JSON.stringify({ title: ref, contact: { via: 'DwellHunt', displayName: 'Homes' } })); return r; };
  const data: any = { agents: [agent('AG-1', 'approved', '+94771111111'), agent('AG-2', 'approved', '+94772222222'), agent('AG-3', 'suspended', '+94773333333')],
    profiles: [profile('AG-1', 'yes', '+94112345678'), profile('AG-2', 'no'), profile('AG-3', 'yes')] };
  let reads = 0;
  Object.assign(c, { log: () => {}, dhAgentSheet_: () => 'agents', dhProfileSheet_: () => 'profiles', dhAgentRows_: (s: string) => { reads++; return data[s]; }, dhOwnerSheet_: () => 'o',
    dhOwnerRows_: () => [listing('A', 'AG-1'), listing('A2', 'AG-1'), listing('B', 'AG-2'), listing('C', 'AG-3'), listing('D', '')] });
  return { c, reads: () => reads };
}

test('a listing carries its agent\'s numbers only when the agent shows them and is approved', () => {
  const { c, reads } = setup(), l = [...c.dhOwnerListingsPublic_().listings] as any[];
  assert.deepEqual([l[0].agentContact.whatsapp, l[0].agentContact.phone], ['94771111111', '94112345678']);
  assert.equal(l[1].agentContact.whatsapp, '94771111111');
  assert.equal(l[2].agentContact.name, 'Agent AG-2'); assert.equal('whatsapp' in l[2].agentContact || 'phone' in l[2].agentContact, false, 'number is off');
  assert.equal(l[3].agentContact, undefined, 'suspended'); assert.equal(l[4].agentContact, undefined, 'owners never carry a number');
  assert.equal(reads(), 2, 'one read per sheet, however many listings');
  assert.doesNotMatch(JSON.stringify(l), /772222222|773333333|example\.test/);
  assert.ok([...c.dhOwnerListingsPublic_(true).listings].every((x: any) => !x.agentContact));
  c.dhProfileSheet_ = () => { throw new Error('busy'); };
  assert.equal(c.dhOwnerListingsPublic_().listings.length, 5);
});

test('loading an agent: shared while in flight, tried again after a failure, not after a 404', async () => {
  (globalThis as any).window = { DWELLHUNT_VIEWING: { agentApiUrl: 'https://api.test/agents' } };
  const { loadAgent } = await import('../.wrangler/site-agents/agent-profiles.js');
  const replies = (...codes: number[]) => { const f: any = async () => { const s = codes[f.calls++] ?? 500; if (!s) throw new Error('offline'); return { ok: s === 200, status: s, json: async () => ({ ok: true, agent: { id: 'x' } }) }; }; f.calls = 0; return f; };
  const now = async () => {}, id = 'AG-2612-0001';
  const once = replies(200); const both = await Promise.all([loadAgent(id, once, now), loadAgent(id, once, now)]);
  assert.deepEqual([both[0]?.id, both[1]?.id, once.calls], ['x', 'x', 1]);
  const flaky = replies(0, 503, 200); assert.equal((await loadAgent(id, flaky, now))?.id, 'x'); assert.equal(flaky.calls, 3);
  const down = replies(); assert.equal(await loadAgent(id, down, now), null); assert.equal(down.calls, 3);
  const gone = replies(404); assert.equal(await loadAgent(id, gone, now), null); assert.equal(gone.calls, 1);
});
