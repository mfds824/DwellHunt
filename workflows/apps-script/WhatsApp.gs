/* DwellHunt's public WhatsApp number runs on the WhatsApp Cloud API (Meta), so the WhatsApp app cannot read it.
 * The Worker checks Meta's signature on each webhook call and passes only the message fields here (gateway action
 * "whatsapp_inbound"). Every new message is logged in DwellHunt_WhatsApp and forwarded to the admin Telegram chat,
 * photos and documents included; the team answers on the admin bot with /wa <number> <text>.
 * WhatsApp allows a free-form reply only within 24 hours of the person's last message.
 * Script properties: WHATSAPP_TOKEN (permanent system-user token), WHATSAPP_PHONE_NUMBER_ID, optional
 * WHATSAPP_API_VERSION (default v23.0). In development, replies go only to DEV_TEST_WHATSAPP. */
var DH_WA_SHEET = 'DwellHunt_WhatsApp';
var DH_WA_COLUMNS = ['Time', 'Direction', 'Number', 'Name', 'Type', 'Text', 'Message ID', 'Status'];
var DH_WA_WINDOW_MS = 24 * 3600000;
var DH_WA_ACK_GAP_MS = 12 * 3600000;
var DH_WA_ACK_TEXT = 'Thanks for messaging DwellHunt. Our team has your message and will reply here soon.';

function dhWaSheet_() { return sheet(DH_WA_SHEET, DH_WA_COLUMNS); }
function dhWaCol_(name) { return DH_WA_COLUMNS.indexOf(name); }
function dhWaNumber_(v) { const d = String(v == null ? '' : v).replace(/\D/g, ''); return /^\d{8,15}$/.test(d) ? d : ''; }
/** Message text keeps its line breaks; other control characters become spaces. */
function dhWaText_(v, max) { return typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''; }
/** The newest rows (enough for duplicate checks and the 24-hour window). */
function dhWaRecent_(s) {
  const last = s.getLastRow(); if (last < 2) return [];
  const first = Math.max(2, last - 999);
  return s.getRange(first, 1, last - first + 1, DH_WA_COLUMNS.length).getDisplayValues().map(r => r.map(v => String(v).replace(/^'/, '')));
}
function dhWaLastIn_(rows, number) {
  const col = dhWaCol_;
  return rows.reduce((t, r) => r[col('Direction')] === 'in' && r[col('Number')] === number ? Math.max(t, Date.parse(r[col('Time')]) || 0) : t, 0);
}
function dhWaApiBase_() {
  const v = cfg('WHATSAPP_API_VERSION', 'v23.0');
  if (!/^v\d{1,2}\.\d$/.test(v)) throw new Error('CONFIG_WHATSAPP_API_VERSION');
  return 'https://graph.facebook.com/' + v + '/';
}
function dhWaAuth_() { return { Authorization: 'Bearer ' + cfg('WHATSAPP_TOKEN') }; }
function dhWaApi_(body) {
  const r = UrlFetchApp.fetch(dhWaApiBase_() + encodeURIComponent(cfg('WHATSAPP_PHONE_NUMBER_ID')) + '/messages',
    { method: 'post', contentType: 'application/json', headers: dhWaAuth_(), payload: JSON.stringify(body), muteHttpExceptions: true });
  let j = {}; try { j = JSON.parse(r.getContentText()); } catch (e) {}
  if (r.getResponseCode() >= 300) { const err = new Error('WHATSAPP_FAILED'); err.waCode = j && j.error ? j.error.code : ''; throw err; }
  return j;
}

/** Sends a free-form text. Returns { ok, reason } and logs the message. */
function dhWaSend_(to, text) {
  to = dhWaNumber_(to);
  if (!to || !String(text || '').trim()) return { ok: false, reason: 'invalid' };
  if (dhIsDevelopment_() && to !== dhWaNumber_(cfg('DEV_TEST_WHATSAPP', ''))) { log('', 'DEV_WHATSAPP_SKIPPED'); return { ok: false, reason: 'development' }; }
  const body = String(text).slice(0, 4000);
  try {
    const j = dhWaApi_({ messaging_product: 'whatsapp', recipient_type: 'individual', to: to, type: 'text', text: { body: body, preview_url: false } });
    const id = j.messages && j.messages[0] ? String(j.messages[0].id || '') : '';
    dhWaSheet_().appendRow([now(), 'out', "'" + to, '', 'text', body.slice(0, 3000), id, 'sent'].map(safeCell));
    return { ok: true };
  } catch (e) {
    log('', 'WHATSAPP_SEND_FAILED');
    return { ok: false, reason: e.waCode === 131047 ? 'window' : 'api', code: e.waCode || '' };
  }
}

/** Gateway action "whatsapp_inbound": { phoneNumberId, messages: [...], failures: [...] } from the Worker. */
function dhWaInbound_(p) {
  const expected = cfg('WHATSAPP_PHONE_NUMBER_ID', '');
  if (expected && String(p.phoneNumberId || '') !== expected) { log('', 'WHATSAPP_OTHER_NUMBER'); return { httpStatus: 200, status: 'whatsapp_ignored' }; }
  const s = dhWaSheet_(), col = dhWaCol_, rows = dhWaRecent_(s), h = dhLeadHtml_;
  const seen = {}; rows.forEach(r => { if (r[col('Message ID')]) seen[r[col('Message ID')]] = true; });
  let received = 0;
  (Array.isArray(p.messages) ? p.messages.slice(0, 20) : []).forEach(m => {
    const id = clean(m && m.id, 200), from = dhWaNumber_(m && m.from);
    if (!id || !from || seen[id]) return;
    seen[id] = true;
    const type = clean(m.type, 20).replace(/[^a-z_]/g, '') || 'unknown', name = clean(m.name, 60);
    const text = dhWaText_(m.text, 3000), caption = dhWaText_(m.caption, 1000);
    const lastIn = dhWaLastIn_(rows, from);
    const row = [now(), 'in', "'" + from, name, type, text || caption, id, 'received'];
    s.appendRow(row.map(safeCell));
    rows.push(row.map(v => String(v).replace(/^'/, '')));
    received++;
    const what = type === 'text' ? '' : type === 'image' ? '📷 Photo' : type === 'document' ? '📄 Document' + (m.filename ? ': ' + h(clean(m.filename, 80)) : '')
      : type === 'audio' ? '🎤 Voice note' : type === 'video' ? '🎬 Video' : type === 'location' ? '📍 Location' : type === 'button' || type === 'interactive' ? '🔘 Button' : '📎 ' + h(type);
    dhAdminSend_(['💬 <b>WhatsApp</b> · ' + h(name || 'no name') + ' · +' + h(from), '',
      what ? what : null, (text || caption) ? h(text || caption) : null, '',
      'Reply: /wa ' + from + ' your message'].filter(x => x !== null).join('\n'));
    if (m.mediaId) dhWaMediaToAdmin_(m, '+' + from);
    try { dhWaApi_({ messaging_product: 'whatsapp', status: 'read', message_id: id }); } catch (e) { log('', 'WHATSAPP_READ_FAILED'); }
    // One automatic "we have it" reply per conversation, not for every message.
    if (!(lastIn > Date.now() - DH_WA_ACK_GAP_MS)) dhWaSend_(from, DH_WA_ACK_TEXT);
  });
  (Array.isArray(p.failures) ? p.failures.slice(0, 20) : []).forEach(f => {
    const to = dhWaNumber_(f && f.recipient);
    dhAdminSend_('⚠️ <b>WhatsApp message not delivered</b>' + (to ? ' to +' + h(to) : '') + (f && f.code ? ' · error ' + h(clean(String(f.code), 12)) : '') +
      (f && f.title ? '\n' + h(clean(f.title, 200)) : ''));
  });
  return { httpStatus: 200, status: 'whatsapp_received', processed: received };
}

/** Downloads a photo, voice note or document from Meta and posts it to the admin chat. Meta's token goes only to Meta hosts. */
function dhWaMediaToAdmin_(m, label) {
  if (dhTelegramDisabled_()) return false;
  try {
    const meta = JSON.parse(UrlFetchApp.fetch(dhWaApiBase_() + encodeURIComponent(clean(m.mediaId, 100)), { headers: dhWaAuth_(), muteHttpExceptions: true }).getContentText());
    const url = String(meta.url || ''), host = (/^https:\/\/([^/?#]+)\//.exec(url) || [])[1] || '';
    if (!/(^|\.)(fbsbx\.com|whatsapp\.net|facebook\.com)$/.test(host) || Number(meta.file_size) > 19000000) { log('', 'WHATSAPP_MEDIA_REFUSED'); return false; }
    const file = UrlFetchApp.fetch(url, { headers: dhWaAuth_(), muteHttpExceptions: true });
    if (file.getResponseCode() !== 200) { log('', 'WHATSAPP_MEDIA_FAILED'); return false; }
    const ext = { image: '.jpg', audio: '.ogg', video: '.mp4', sticker: '.webp' }[m.type] || '';
    const blob = file.getBlob().setName(clean(m.filename, 80).replace(/[\\/:*?"<>|]/g, '_') || 'whatsapp-' + clean(m.type, 20) + ext);
    const r = UrlFetchApp.fetch('https://api.telegram.org/bot' + cfg('TELEGRAM_BOT_TOKEN') + '/sendDocument', { method: 'post', muteHttpExceptions: true,
      payload: { chat_id: String(dhLeadChat_()), caption: ('From ' + label + (m.caption ? ': ' + dhWaText_(m.caption, 900) : '')).slice(0, 1000), document: blob } });
    if (!JSON.parse(r.getContentText()).ok) { log('', 'WHATSAPP_MEDIA_TG_FAILED'); return false; }
    return true;
  } catch (e) { log('', 'WHATSAPP_MEDIA_FAILED'); return false; }
}

/** Admin bot: /wa 94771234567 text. Only within 24 hours of that person's last WhatsApp message. */
function dhWaReplyCommand_(text) {
  const h = dhLeadHtml_, m = /^\/wa(?:@\w+)?\s+\+?(\d{8,15})\s+([\s\S]*\S[\s\S]*)$/i.exec(text);
  if (!m) { dhAdminSend_('⚠️ Use /wa 94771234567 your message (the number from the WhatsApp alert).'); return { status: 'admin_missing_text' }; }
  const to = m[1], lastIn = dhWaLastIn_(dhWaRecent_(dhWaSheet_()), to);
  if (!(lastIn > Date.now() - DH_WA_WINDOW_MS)) {
    dhAdminSend_('⚠️ +' + h(to) + ' has not messaged DwellHunt on WhatsApp in the last 24 hours. WhatsApp only allows a free reply within 24 hours of their last message, so contact them another way.');
    return { status: 'admin_wa_window_closed' };
  }
  const sent = dhWaSend_(to, m[2].trim().slice(0, 3000));
  dhAdminSend_(sent.ok ? '✅ Sent on WhatsApp to +' + h(to) + '.'
    : sent.reason === 'development' ? '⚠️ Development: WhatsApp replies go only to the test number.'
    : sent.reason === 'window' ? '⚠️ WhatsApp refused it: more than 24 hours since their last message.'
    : '⚠️ Could not send on WhatsApp' + (sent.code ? ' (error ' + h(String(sent.code)) + ')' : '') + '.');
  return { status: sent.ok ? 'admin_wa_sent' : 'admin_wa_failed' };
}
