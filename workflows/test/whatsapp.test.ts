import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash, createHmac } from 'node:crypto';
import { runInNewContext } from 'node:vm';
import worker, { WHATSAPP_PATH, whatsappEvents } from '../cloudflare/worker';

const read = (f: string) => readFileSync(new URL('../apps-script/' + f, import.meta.url), 'utf8');
const source = ['Code.gs', 'Leads.gs', 'OwnerListings.gs', 'OwnerTelegram.gs', 'Agents.gs', 'AgentTelegram.gs', 'AgentViewings.gs', 'WhatsApp.gs'].map(read).join('\n');
const ADMIN = '8394706632', BUYER = '94771112233', PHONE_ID = '1483747728149338';

function fakeSheet() {
  const rows: any[][] = [];
  return {
    rows, getLastRow: () => rows.length, appendRow: (r: any[]) => { rows.push([...r]); },
    getRange: (row: number, column: number, nr = 1, nc = 1) => ({
      getDisplayValues: () => rows.slice(row - 1, row - 1 + nr).map(r => r.slice(column - 1, column - 1 + nc).map(v => String(v ?? ''))),
      setValue: (v: any) => { rows[row - 1][column - 1] = v; },
    }),
  };
}

function harness(env: 'production' | 'development' = 'production', mediaHost = 'lookaside.fbsbx.com') {
  const store: Record<string, string> = { LIVE_TELEGRAM_ID: ADMIN, DEV_TEST_TELEGRAM_ID: ADMIN, TELEGRAM_BOT_TOKEN: '100001:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA',
    LIVE_SPREADSHEET_ID: 'test-sheet', SPREADSHEET_ID: 'dev-sheet', WHATSAPP_TOKEN: 'dummy-wa-token', WHATSAPP_PHONE_NUMBER_ID: PHONE_ID };
  if (env === 'development') { store.DWELLHUNT_ENVIRONMENT = 'development'; store.DEV_TEST_WHATSAPP = '+94 77 999 0000'; }
  const telegram: { method: string; data: any }[] = [], graph: { url: string; auth: string; body: any }[] = [], logs: string[] = [];
  const sheets: Record<string, any> = {};
  const context: any = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => store[k] ?? null, setProperty: (k: string, v: string) => { store[k] = v; } }) },
    MailApp: { sendEmail: () => {} },
    Utilities: { formatDate: (d: Date) => d.toISOString().slice(0, 10), getUuid: () => '00000001-1111-2222-3333-444455556666', DigestAlgorithm: { SHA_256: 'sha256' },
      computeDigest: (_a: string, s: string) => [...createHash('sha256').update(String(s)).digest()].map(b => b > 127 ? b - 256 : b) },
    UrlFetchApp: { fetch: (url: string, opts: any = {}) => {
      const t = /^https:\/\/api\.telegram\.org\/bot[\w:-]+\/(\w+)$/.exec(url);
      if (t) { telegram.push({ method: t[1], data: typeof opts.payload === 'string' ? JSON.parse(opts.payload) : opts.payload });
        return { getContentText: () => JSON.stringify({ ok: true, result: {} }), getResponseCode: () => 200 }; }
      graph.push({ url, auth: opts.headers?.Authorization ?? '', body: opts.payload ? JSON.parse(opts.payload) : null });
      if (/\/messages$/.test(url)) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ messages: [{ id: 'wamid.out' + graph.length }] }) };
      if (/\/media-1$/.test(url)) return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ url: `https://${mediaHost}/file?x=1`, file_size: 1000 }) };
      return { getResponseCode: () => 200, getBlob: () => ({ setName(n: string) { (this as any).name = n; return this; } }), getContentText: () => '' };
    } },
    SpreadsheetApp: { openById: () => ({ getSheetByName: () => null }) },
  };
  runInNewContext(source, context);
  context.sheet = (name: string, cols: string[]) => { const s = sheets[name] ||= fakeSheet(); if (!s.rows.length) s.rows.push(cols); return s; };
  context.log = (_id: string, code: string) => logs.push(code);
  context.DH_VIEWING_CONTEXT_ = env === 'production' ? 'production' : '';
  const admin = () => telegram.filter(x => x.method === 'sendMessage' && x.data.chat_id === ADMIN).map(x => x.data.text);
  const sends = () => graph.filter(x => /\/messages$/.test(x.url) && x.body.type === 'text').map(x => x.body);
  return { c: context, telegram, graph, logs, sheets, admin, sends };
}
const inbound = (messages: any[], phoneNumberId = PHONE_ID) => ({ phoneNumberId, messages, failures: [] });
const text = (id: string, body: string, from = BUYER) => ({ id, from, type: 'text', name: 'Nuwan', text: body, caption: '', mediaId: '', filename: '' });

test('a WhatsApp message is logged, forwarded to the admin chat with a /wa line, marked read and acknowledged once', () => {
  const h = harness();
  const r = h.c.dhWaInbound_(inbound([text('wamid.1', 'Is the Nugegoda house\nstill available?')]));
  assert.equal(r.processed, 1);
  const alert = h.admin().at(-1)!;
  assert.match(alert, /WhatsApp<\/b> · Nuwan · \+94771112233/);
  assert.match(alert, /Nugegoda house\nstill available/, 'line breaks are kept');
  assert.match(alert, /\/wa 94771112233 your message/);
  assert.ok(h.graph.some(x => x.body?.status === 'read' && x.body.message_id === 'wamid.1'));
  assert.equal(h.sends().length, 1);
  assert.match(h.sends()[0].text.body, /Our team has your message/);
  assert.ok(h.graph.every(x => x.auth === 'Bearer dummy-wa-token' && x.url.startsWith('https://graph.facebook.com/v23.0/')));
  // Meta retries the same message: not forwarded again. A second message in the same conversation: no second auto-reply.
  h.c.dhWaInbound_(inbound([text('wamid.1', 'Is the Nugegoda house still available?')]));
  h.c.dhWaInbound_(inbound([text('wamid.2', 'Also, is parking included?')]));
  assert.equal(h.admin().filter(t => /WhatsApp<\/b>/.test(t)).length, 2);
  assert.equal(h.sends().length, 1);
  const rows = h.sheets.DwellHunt_WhatsApp.rows;
  assert.deepEqual(rows.slice(1).map((r: any[]) => r[1]), ['in', 'out', 'in']);
  assert.equal(rows[1][2], "'" + BUYER, 'the number is stored as text');
});

test('messages for another phone number are ignored', () => {
  const h = harness();
  assert.equal(h.c.dhWaInbound_(inbound([text('wamid.x', 'hi')], '999')).status, 'whatsapp_ignored');
  assert.equal(h.admin().length, 0);
  assert.equal(h.graph.length, 0);
});

test('/wa replies only within 24 hours of the person\'s last message', () => {
  const h = harness();
  h.c.dhAdminCommand_('/wa 94770000001 Hello');
  assert.match(h.admin().at(-1)!, /has not messaged DwellHunt on WhatsApp in the last 24 hours/);
  assert.equal(h.sends().length, 0);
  h.c.dhWaInbound_(inbound([text('wamid.3', 'Hello?')]));
  const r = h.c.dhAdminCommand_('/wa +94771112233 Yes, it is available.\nCan you view on Saturday?');
  assert.equal(r.status, 'admin_wa_sent');
  assert.equal(h.sends().at(-1)!.to, BUYER);
  assert.equal(h.sends().at(-1)!.text.body, 'Yes, it is available.\nCan you view on Saturday?');
  assert.match(h.admin().at(-1)!, /Sent on WhatsApp to \+94771112233/);
  assert.match(h.c.DH_ADMIN_HELP_, /\/wa 94771234567/);
});

test('development sends WhatsApp only to the test number', () => {
  const h = harness('development');
  h.c.dhWaInbound_(inbound([text('wamid.4', 'hi')]));
  assert.equal(h.sends().length, 0, 'no auto-reply to a real buyer from development');
  assert.ok(h.logs.includes('DEV_WHATSAPP_SKIPPED'));
  h.c.dhWaInbound_(inbound([text('wamid.5', 'test', '94779990000')]));
  assert.equal(h.sends().length, 1);
  assert.equal(h.sends()[0].to, '94779990000');
});

test('a photo is fetched from Meta and posted to the admin chat; Meta\'s token never goes to another host', () => {
  const h = harness();
  h.c.dhWaInbound_(inbound([{ id: 'wamid.6', from: BUYER, type: 'image', name: 'Nuwan', text: '', caption: 'Rates notice', mediaId: 'media-1', filename: '' }]));
  assert.match(h.admin().at(-1)!, /📷 Photo\nRates notice/);
  const doc = h.telegram.find(x => x.method === 'sendDocument')!;
  assert.equal(doc.data.chat_id, ADMIN);
  assert.equal(doc.data.caption, 'From +94771112233: Rates notice');
  assert.equal(doc.data.document.name, 'whatsapp-image.jpg');
  const bad = harness('production', 'evil.example.test');
  bad.c.dhWaInbound_(inbound([{ id: 'wamid.7', from: BUYER, type: 'image', name: '', text: '', caption: '', mediaId: 'media-1', filename: '' }]));
  assert.ok(bad.logs.includes('WHATSAPP_MEDIA_REFUSED'));
  assert.ok(bad.graph.every(x => !x.url.includes('evil.example.test')));
  assert.equal(bad.telegram.filter(x => x.method === 'sendDocument').length, 0);
});

// --- Worker ---
const env = {
  TRIGGER_SECRET_KEY: 'dummy-trigger-secret', WEBSITE_ORIGIN: 'https://mfds824.github.io', TELEGRAM_WEBHOOK_SECRET: 'dummy-telegram-secret',
  TURNSTILE_SECRET_KEY: 'dummy-turnstile-secret', AUTOMATION_ENABLED: 'true', AUTOMATION_ENVIRONMENT: 'production', VIEWING_BACKEND: 'apps-script',
  APPS_SCRIPT_EXEC_URL: 'https://script.google.com/macros/s/dummy/exec', APPS_SCRIPT_AUTH_BODY_JSON: JSON.stringify({ gateway_secret: 'dummy-gateway-secret' }),
  WHATSAPP_VERIFY_TOKEN: 'dummy-verify-token', WHATSAPP_APP_SECRET: 'dummy-app-secret',
} as any;
const url = 'https://api.example.test' + WHATSAPP_PATH;
const meta = (value: any) => ({ object: 'whatsapp_business_account', entry: [{ id: 'waba', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp',
  metadata: { phone_number_id: PHONE_ID, display_phone_number: '94770000000' }, ...value } }] }] });
const post = (body: unknown, secret = env.WHATSAPP_APP_SECRET) => {
  const raw = JSON.stringify(body);
  return new Request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex') }, body: raw });
};

test('Meta\'s webhook check echoes the challenge only for the right verify token', async () => {
  const ok = await worker.fetch(new Request(url + '?hub.mode=subscribe&hub.verify_token=dummy-verify-token&hub.challenge=12345'), env);
  assert.equal(ok.status, 200);
  assert.equal(await ok.text(), '12345');
  assert.equal((await worker.fetch(new Request(url + '?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=1'), env)).status, 403);
  assert.equal((await worker.fetch(new Request(url + '?hub.mode=subscribe&hub.verify_token=dummy-verify-token&hub.challenge=1'), { ...env, WHATSAPP_VERIFY_TOKEN: undefined })).status, 403);
});

test('signed messages reach Apps Script as plain fields; unsigned ones and receipts do not', async () => {
  const original = globalThis.fetch;
  try {
    const calls: any[] = [];
    globalThis.fetch = (async (_u: any, init: any) => { calls.push(JSON.parse(String(init.body))); return Response.json({ ok: true, httpStatus: 200 }); }) as any;
    const message = meta({ contacts: [{ wa_id: BUYER, profile: { name: 'Nuwan' } }],
      messages: [{ id: 'wamid.9', from: BUYER, timestamp: '1', type: 'image', image: { id: 'media-1', caption: 'Deed page', mime_type: 'image/jpeg' } }] });
    assert.equal((await worker.fetch(post(message, 'wrong-secret'), env)).status, 401);
    assert.equal((await worker.fetch(post(message), { ...env, WHATSAPP_APP_SECRET: undefined })).status, 401);
    assert.equal(calls.length, 0);
    const res = await worker.fetch(post(message), env);
    assert.equal(res.status, 200);
    assert.equal(calls[0].action, 'whatsapp_inbound');
    assert.deepEqual(calls[0].payload, { phoneNumberId: PHONE_ID, failures: [], messages: [{ id: 'wamid.9', from: BUYER, type: 'image', name: 'Nuwan', text: '',
      caption: 'Deed page', mediaId: 'media-1', filename: '' }] });
    // "delivered" / "read" receipts are answered without a gateway call; failures are passed on.
    assert.equal((await worker.fetch(post(meta({ statuses: [{ id: 'wamid.out', status: 'read', recipient_id: BUYER }] })), env)).status, 200);
    assert.equal(calls.length, 1);
    await worker.fetch(post(meta({ statuses: [{ id: 'wamid.out', status: 'failed', recipient_id: BUYER, errors: [{ code: 131047, title: 'Re-engagement message' }] }] })), env);
    assert.deepEqual(calls[1].payload.failures, [{ recipient: BUYER, code: '131047', title: 'Re-engagement message' }]);
    globalThis.fetch = (async () => { throw new Error('down'); }) as any;
    assert.equal((await worker.fetch(post(message), env)).status, 503, 'Meta retries when the gateway is down');
  } finally { globalThis.fetch = original; }
});

test('whatsappEvents reads text, buttons and locations and ignores other objects', () => {
  assert.deepEqual(whatsappEvents({ object: 'page', entry: [] }).messages, []);
  const e = whatsappEvents(meta({ messages: [
    { id: 'a', from: BUYER, type: 'text', text: { body: 'hi' } },
    { id: 'b', from: BUYER, type: 'interactive', interactive: { button_reply: { title: 'Yes' } } },
    { id: 'c', from: BUYER, type: 'location', location: { name: 'Home', latitude: 6.9, longitude: 79.8 } }] }));
  assert.deepEqual(e.messages.map(m => m.text), ['hi', 'Yes', 'Home, 6.9, 79.8']);
});
