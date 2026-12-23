import { test } from 'node:test';
import assert from 'node:assert/strict';
import { publicAgentSafe, agentSafeResponse } from '../cloudflare/worker';

test('only a plain WhatsApp number passes to the public page, and the switch reaches the dashboard', () => {
  assert.equal((publicAgentSafe({ id: 'AG-2612-0001', whatsapp: '94771234567' }) as any).whatsapp, '94771234567');
  for (const whatsapp of ['', undefined, 'javascript:alert(1)', '+94 77']) assert.equal('whatsapp' in publicAgentSafe({ id: 'x', whatsapp }), false);
  const safe = agentSafeResponse({ ok: true, httpStatus: 200, profile: { showWhatsApp: true } }) as any;
  assert.equal(safe.profile.showWhatsApp, true);
});

test('a plain call number passes to the public page, and the chosen call number reaches the dashboard', () => {
  assert.equal((publicAgentSafe({ id: 'AG-2612-0001', phone: '94112345678' }) as any).phone, '94112345678');
  for (const phone of ['', undefined, 'tel:+94', '+94 11']) assert.equal('phone' in publicAgentSafe({ id: 'x', phone }), false);
  assert.equal((agentSafeResponse({ ok: true, httpStatus: 200, profile: { showWhatsApp: true, callPhone: '94112345678' } }) as any).profile.callPhone, '94112345678');
  assert.equal((agentSafeResponse({ ok: true, httpStatus: 200, profile: { callPhone: '<b>' } }) as any).profile.callPhone, '');
});
