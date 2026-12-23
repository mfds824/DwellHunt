/* DwellHunt agent accounts. Agents apply, the DwellHunt team approves them in Telegram, and approved agents sign in
 * with a 6-digit code sent by email or with an optional password (only a salted hash is stored). A signed-in agent sees their own listings and sends new
 * ones into the same review queue as owners (OwnerListings.gs). Buyer enquiries about an agent's listing are saved in
 * DwellHunt_Leads as usual and then emailed to that agent (dhAgentForwardLead_).
 * Gateway actions: agent_signup, agent_code, agent_verify, agent_google, agent_me, agent_signout, agent_listing.
 * Telegram review buttons arrive through action "telegram" with callback data A|agentId|key|op. */
var DH_AGENT_SHEET = 'DwellHunt_Agents';
var DH_AGENT_COLUMNS = ['Date', 'Agent ID', 'Status', 'Name', 'Agency', 'Email', 'Phone', 'Registration No', 'Review Key',
  'Decided At', 'Telegram Sent', 'Email Sent', 'Last Sign In', 'Notes'];
var DH_AGENT_AUTH_SHEET = 'DwellHunt_Agent_Auth';
var DH_AGENT_AUTH_COLUMNS = ['Created', 'Agent ID', 'Kind', 'Secret Hash', 'Expires At', 'Attempts', 'Used At'];
var DH_AGENT_CODE_MINUTES = 10, DH_AGENT_CODE_TRIES = 5, DH_AGENT_CODES_PER_HOUR = 5, DH_AGENT_SESSION_DAYS = 30;
/** A session not kept on the device ends after 12 hours. A password is set only within 15 minutes of an emailed code. */
var DH_AGENT_SHORT_SESSION_HOURS = 12, DH_AGENT_PASSWORD_WINDOW_MINUTES = 15, DH_AGENT_PASSWORD_TRIES = 5, DH_AGENT_PASSWORD_LOCK_MINUTES = 15;

function dhAgentSheet_() { return sheet(DH_AGENT_SHEET, DH_AGENT_COLUMNS); }
function dhAgentAuthSheet_() { return sheet(DH_AGENT_AUTH_SHEET, DH_AGENT_AUTH_COLUMNS); }
function dhAgentCol_(name) { return DH_AGENT_COLUMNS.indexOf(name); }
function dhAgentAuthCol_(name) { return DH_AGENT_AUTH_COLUMNS.indexOf(name); }
function dhAgentRows_(s, cols) {
  return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, cols.length).getDisplayValues().map(r => r.map(v => String(v).replace(/^'/, ''))) : [];
}
function dhAgentEmailOk_(email) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email); }
/** An agent without an agency is stored, and shown, under their own name. Covers the form's "I work independently" option and
 * agents who typed "No" or "None" because the form used to insist on an agency. */
function dhAgencyOrName_(agency, name) {
  const word = String(agency || '').toLowerCase().replace(/[^a-z]+/g, ' ').trim();
  return !/[\p{L}\p{N}]/u.test(String(agency || '')) || /^(no|non|none|nil|na|n a|no agency|no company|not applicable|independent|independent agent|individual|self|self employed|freelance|freelancer)$/.test(word) ? name : agency;
}
function dhAgencyText_(agent) { return agent.agency === agent.name ? 'Independent agent' : agent.agency; }
function dhAgentProfile_(r) {
  const c = dhAgentCol_;
  return { id: r[c('Agent ID')], name: r[c('Name')], agency: dhAgencyOrName_(r[c('Agency')], r[c('Name')]), email: r[c('Email')], phone: r[c('Phone')], status: r[c('Status')] };
}
function dhAgentFind_(field, value) {
  const s = dhAgentSheet_(), rows = dhAgentRows_(s, DH_AGENT_COLUMNS), i = rows.findIndex(r => r[dhAgentCol_(field)].toLowerCase() === String(value).toLowerCase());
  return i < 0 ? null : { s, row: i + 2, r: rows[i] };
}
/** Development may email only the verified test inbox; Production emails the agent. */
function dhAgentMail_(id, to, subject, text) {
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && to !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(id, 'DEV_AGENT_EMAIL_SKIPPED'); return 'skipped'; }
  try {
    const html = text.split('\n\n').map(part => '<p>' + esc(part).replace(/\n/g, '<br>') + '</p>').join('');
    MailApp.sendEmail({ to, subject, body: text, htmlBody: html, name: 'DwellHunt' });
    return now();
  } catch (e) { log(id, 'AGENT_EMAIL_FAILED'); return 'failed'; }
}
function dhAgentSite_() { return cfg('WEBSITE_URL').replace(/\/$/, ''); }

/** New agent application. Repeats are answered without a second alert so the form cannot be used to flood the team. */
function dhAgentSignup_(p) {
  const a = { name: clean(p.name, 120), agency: clean(p.agency, 120), email: clean(p.email, 254).toLowerCase(),
    phone: clean(p.phone, 20).replace(/[\s()-]/g, ''), registration: clean(p.registrationNo, 40) };
  a.agency = dhAgencyOrName_(a.agency, a.name);
  const invalid = [];
  if (a.name.length < 2) invalid.push('name');
  if (a.agency.length < 2) invalid.push('agency');
  if (!dhAgentEmailOk_(a.email)) invalid.push('email');
  if (!/^\+[1-9]\d{6,14}$/.test(a.phone)) invalid.push('phone');
  if (p.consent !== true) invalid.push('consent');
  if (invalid.length) fail('INVALID_REQUEST', 422, invalid);
  const s = dhAgentSheet_(), col = dhAgentCol_, rows = dhAgentRows_(s, DH_AGENT_COLUMNS);
  const existing = rows.find(r => r[col('Email')].toLowerCase() === a.email);
  if (existing) return { httpStatus: 200, status: existing[col('Status')] === 'approved' ? 'approved' : 'pending', duplicate: true };
  if (rows.filter(r => Date.parse(r[col('Date')]) > Date.now() - 86400000).length >= 30) fail('RATE_LIMITED', 429);
  const month = Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyMM');
  const id = 'AG-' + month + '-' + ('000' + (rows.filter(r => r[col('Agent ID')].indexOf('AG-' + month + '-') === 0).length + 1)).slice(-4);
  const key = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  const record = { 'Date': now(), 'Agent ID': id, 'Status': 'pending', 'Name': a.name, 'Agency': a.agency, 'Email': a.email,
    'Phone': "'" + a.phone, 'Registration No': a.registration, 'Review Key': key, 'Decided At': '', 'Telegram Sent': '', 'Email Sent': '',
    'Last Sign In': '', 'Notes': '' };
  s.appendRow(DH_AGENT_COLUMNS.map(k => safeCell(record[k])));
  const row = s.getLastRow();
  const mark = (column, value) => { try { s.getRange(row, col(column) + 1).setValue(value); } catch (e) { log(id, 'AGENT_MARK_FAILED'); } };
  // The application form says the number is shown to buyers; older copies of the form do not send this, so their number stays off.
  if (p.showPhone === true) { try { dhAgentProfileStart_(id); } catch (e) { log(id, 'AGENT_PROFILE_START_FAILED'); } }
  mark('Telegram Sent', dhAgentReviewAlert_(id, key, a));
  mark('Email Sent', dhAgentMail_(id, a.email, 'We received your DwellHunt agent application',
    'Hi ' + a.name + ',\n\nThank you for applying to list properties on DwellHunt as an ' + (a.agency === a.name ? 'independent agent' : 'agent with ' + a.agency) + '. Your agent ID is ' + id + '.\n\n' +
    'Our team will check your details, usually within 1 working day, and may call or WhatsApp you on ' + a.phone + '. We will email you as soon as your account is approved.\n\nWhile you wait, you can sign in and set up your profile. Nothing is shown publicly until you are approved:\n' + dhAgentSite_() + '/#agents=signin\n\nDwellHunt'));
  return { httpStatus: 200, status: 'pending', duplicate: false };
}

function dhAgentButtons_(id, key, status) {
  const b = (text, op) => ({ text, callback_data: 'A|' + id + '|' + key + '|' + op });
  if (status === 'pending') return { inline_keyboard: [[b('✅ Approve agent', 'a'), b('❌ Reject', 'r')]] };
  if (status === 'approved') return { inline_keyboard: [[b('✅ Approved', 's')], [b('⏸ Suspend', 'x')]] };
  if (status === 'suspended') return { inline_keyboard: [[b('⏸ Suspended', 's')], [b('▶️ Reinstate', 'a')]] };
  return { inline_keyboard: [[b('❌ Rejected', 's')]] };
}
function dhAgentReviewAlert_(id, key, a) {
  if (dhTelegramDisabled_()) { log(id, 'DEV_AGENT_TELEGRAM_SKIPPED'); return 'skipped'; }
  try {
    const h = dhLeadHtml_;
    const lines = ['🧑‍💼 <b>NEW AGENT APPLICATION</b> · ' + h(id), '', '<b>' + h(a.name) + '</b> · ' + h(dhAgencyText_(a)),
      '📱 ' + h(a.phone) + dhLeadWhatsApp_(a.phone), '✉️ ' + h(a.email), '🪪 Registration: ' + h(a.registration || 'not given'), '',
      '👉 Before approving, ' + (a.agency === a.name ? 'ask for one proof of their work as an agent' : 'check the agency') + ' and call or WhatsApp the agent. Approved agents can sign in and send listings for your review.'];
    tg('sendMessage', { chat_id: dhLeadChat_(), text: lines.join('\n'), parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: dhAgentButtons_(id, key, 'pending') });
    return now();
  } catch (e) { log(id, 'AGENT_TELEGRAM_FAILED'); return 'failed'; }
}

/** Review buttons: a approve/reinstate, r reject, x suspend, s status. Only the DwellHunt admin chat may use them. */
function dhAgentAction_(q) {
  const parts = String(q.data || '').split('|'), id = parts[1], key = parts[2], op = parts[3];
  const chat = String(dhLeadChat_()), fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  if (fromChat !== chat || (Number(chat) > 0 && String(q.from && q.from.id) !== chat)) fail('UNAUTHORIZED_AGENT', 403);
  const found = dhAgentFind_('Agent ID', id);
  if (!found || !found.r[dhAgentCol_('Review Key')] || !equal(key, found.r[dhAgentCol_('Review Key')])) fail('UNAUTHORIZED_AGENT', 403);
  const current = found.r[dhAgentCol_('Status')];
  if (op === 's') { ack(q, 'Status: ' + current); return { ignored: true }; }
  const next = { a: ['pending', 'suspended'], r: ['pending'], x: ['approved'] }[op];
  if (!next) fail('INVALID_AGENT_ACTION', 400);
  if (next.indexOf(current) < 0) { ack(q, 'Already ' + current + '.'); return { ignored: true }; }
  const status = op === 'a' ? 'approved' : op === 'r' ? 'rejected' : 'suspended', at = now();
  const set = (column, value) => found.s.getRange(found.row, dhAgentCol_(column) + 1).setValue(value);
  set('Status', status); set('Decided At', at);
  const agent = dhAgentProfile_(found.r);
  let mail = '';
  if (status === 'approved') mail = dhAgentMail_(id, agent.email, 'Your DwellHunt agent account is approved',
    'Hi ' + agent.name + ',\n\nGood news: your DwellHunt agent account (' + id + ') is approved.\n\nSign in here with this email address. Use "Continue with Google" if it is a Gmail or Google Workspace address, or ask for a 6-digit email code:\n' +
    dhAgentSite_() + '/#agents\n\nFrom your dashboard you can send listings for review and see when they go live. Buyer enquiries about your listings are emailed to you.' + (line => line ? '\n\n' + line : '')(typeof dhAgentTelegramEmailLine_ === 'function' ? dhAgentTelegramEmailLine_(id) : '') + '\n\nDwellHunt');
  else if (status === 'rejected') mail = dhAgentMail_(id, agent.email, 'About your DwellHunt agent application',
    'Hi ' + agent.name + ',\n\nThank you for applying to DwellHunt. Unfortunately we could not approve your agent account. If you think this is a mistake, reply to this email or message us on WhatsApp.\n\nDwellHunt');
  if (status === 'rejected') dhAgentRevokeSessions_(id);
  if (status === 'suspended') { dhAgentRevokeSessions_(id); dhAgentHideUnchecked_(id); }
  set('Notes', (found.r[dhAgentCol_('Notes')] ? found.r[dhAgentCol_('Notes')] + '\n' : '') + at + ' ' + status +
    (mail && mail !== 'skipped' && mail !== 'failed' ? ' (agent emailed)' : mail === 'failed' ? ' (agent email FAILED)' : ''));
  try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: dhAgentButtons_(id, key, status) }); }
  catch (e) { log(id, 'AGENT_BUTTON_UPDATE_FAILED'); }
  ack(q, 'Saved: ' + status);
  return { status: 'agent_' + status };
}

/** Emails a sign-in code to an approved agent. The reply never reveals whether an email address has an account. */
function dhAgentCode_(p) {
  const email = clean(p.email, 254).toLowerCase();
  if (!dhAgentEmailOk_(email)) fail('INVALID_REQUEST', 422, ['email']);
  const found = dhAgentFind_('Email', email);
  if (!found || !dhAgentMaySignIn_(found.r[dhAgentCol_('Status')])) return { httpStatus: 200, status: 'sent' };
  const agent = dhAgentProfile_(found.r), s = dhAgentAuthSheet_(), c = dhAgentAuthCol_, rows = dhAgentRows_(s, DH_AGENT_AUTH_COLUMNS);
  const recent = rows.filter(r => r[c('Agent ID')] === agent.id && r[c('Kind')] === 'code' && Date.parse(r[c('Created')]) > Date.now() - 3600000);
  if (recent.length >= DH_AGENT_CODES_PER_HOUR) { log(agent.id, 'AGENT_CODE_LIMIT'); return { httpStatus: 200, status: 'sent' }; }
  // Only the newest code works.
  rows.forEach((r, i) => { if (r[c('Agent ID')] === agent.id && r[c('Kind')] === 'code' && !r[c('Used At')]) s.getRange(i + 2, c('Used At') + 1).setValue('replaced'); });
  const code = ('00000' + (parseInt(hash(Utilities.getUuid() + Utilities.getUuid()).slice(0, 12), 16) % 1000000)).slice(-6);
  s.appendRow([now(), agent.id, 'code', hash(agent.id + '|code|' + code), new Date(Date.now() + DH_AGENT_CODE_MINUTES * 60000).toISOString(), 0, '']);
  dhAgentMail_(agent.id, agent.email, 'Your DwellHunt sign-in code: ' + code,
    'Hi ' + agent.name + ',\n\nYour DwellHunt sign-in code is:\n\n' + code + '\n\nIt works once and expires in ' + DH_AGENT_CODE_MINUTES + ' minutes. ' +
    'If you did not try to sign in, you can ignore this email; nobody can sign in without this code.\n\nDwellHunt');
  return { httpStatus: 200, status: 'sent' };
}

/** Who may sign in. A pending agent gets a session too, but only for the actions that ask for it (see dhAgentSession_). */
function dhAgentMaySignIn_(status) { return status === 'approved' || status === 'pending'; }

/** Checks a sign-in code and starts a 30-day session. Only a hash of the code and of the session token is stored. */
function dhAgentVerify_(p) {
  const email = clean(p.email, 254).toLowerCase(), code = clean(p.code, 10).replace(/\s/g, '');
  if (!dhAgentEmailOk_(email) || !/^\d{6}$/.test(code)) fail('INVALID_CODE', 401);
  const found = dhAgentFind_('Email', email);
  if (!found || !dhAgentMaySignIn_(found.r[dhAgentCol_('Status')])) fail('INVALID_CODE', 401);
  const agent = dhAgentProfile_(found.r), s = dhAgentAuthSheet_(), c = dhAgentAuthCol_, rows = dhAgentRows_(s, DH_AGENT_AUTH_COLUMNS);
  let index = -1;
  rows.forEach((r, i) => { if (r[c('Agent ID')] === agent.id && r[c('Kind')] === 'code' && !r[c('Used At')]) index = i; });
  if (index < 0 || Date.parse(rows[index][c('Expires At')]) <= Date.now()) fail('CODE_EXPIRED', 401);
  const attempts = Number(rows[index][c('Attempts')] || 0);
  if (attempts >= DH_AGENT_CODE_TRIES) fail('CODE_LOCKED', 429);
  if (!equal(hash(agent.id + '|code|' + code), rows[index][c('Secret Hash')])) {
    s.getRange(index + 2, c('Attempts') + 1).setValue(attempts + 1);
    fail(attempts + 1 >= DH_AGENT_CODE_TRIES ? 'CODE_LOCKED' : 'INVALID_CODE', attempts + 1 >= DH_AGENT_CODE_TRIES ? 429 : 401);
  }
  s.getRange(index + 2, c('Used At') + 1).setValue(now());
  return dhAgentStartSession_(found, agent, 'code', p.remember !== false);
}
/** Starts a session. The session row's Attempts cell says how it began ("code", "password" or "google"). */
function dhAgentStartSession_(found, agent, how, remember) {
  const ms = remember ? DH_AGENT_SESSION_DAYS * 86400000 : DH_AGENT_SHORT_SESSION_HOURS * 3600000;
  const session = token(), expires = new Date(Date.now() + ms).toISOString();
  dhAgentAuthSheet_().appendRow([now(), agent.id, 'session', hash('session|' + session), expires, how, '']);
  found.s.getRange(found.row, dhAgentCol_('Last Sign In') + 1).setValue(now());
  return { httpStatus: 200, status: 'signed_in', session, expires, passwordSet: !!dhAgentPassword_(agent.id),
    agent: { id: agent.id, name: agent.name, agency: agent.agency, email: agent.email, phone: agent.phone, status: agent.status } };
}

/** "Continue with Google". The Worker has already checked Google's signed token and sends only the proven email address,
 * so an agent is signed in without an emailed code. Google never approves anyone. Telling the caller that there is no
 * usable account is safe here, because they have shown the address is theirs. A Google session cannot set a
 * password (that still needs an emailed code). */
function dhAgentGoogle_(p) {
  const email = clean(p.email, 254).toLowerCase();
  if (!dhAgentEmailOk_(email)) fail('GOOGLE_FAILED', 401);
  const found = dhAgentFind_('Email', email);
  if (!found || !dhAgentMaySignIn_(found.r[dhAgentCol_('Status')])) fail('GOOGLE_NOT_APPROVED', 403);
  return dhAgentStartSession_(found, dhAgentProfile_(found.r), 'google', p.remember !== false);
}

/* Passwords. The browser stretches the password and the Worker keys it with a secret ("verifier"); Apps Script never sees the password and
 * stores only SHA-256(salt | verifier) in an auth row of kind "password". That row's Attempts cell counts wrong tries and
 * its Expires At cell holds the end of a lock. */
function dhAgentVerifierOk_(v) { return typeof v === 'string' && /^[a-f0-9]{64}$/.test(v); }
function dhAgentPasswordHash_(id, salt, verifier) { return salt + ':' + hash(id + '|password|' + salt + '|' + verifier); }
function dhAgentPassword_(id) {
  const c = dhAgentAuthCol_, s = dhAgentAuthSheet_(), rows = dhAgentRows_(s, DH_AGENT_AUTH_COLUMNS);
  for (let i = rows.length - 1; i >= 0; i--)
    if (rows[i][c('Agent ID')] === id && rows[i][c('Kind')] === 'password' && !rows[i][c('Used At')]) return { s, row: i + 2, r: rows[i] };
  return null;
}
/** Email and password sign-in. Unknown email, no password, wrong password and a locked password all get the same reply. */
function dhAgentLogin_(p) {
  const email = clean(p.email, 254).toLowerCase();
  if (!dhAgentEmailOk_(email) || !dhAgentVerifierOk_(p.verifier)) fail('INVALID_LOGIN', 401);
  const found = dhAgentFind_('Email', email);
  if (!found || !dhAgentMaySignIn_(found.r[dhAgentCol_('Status')])) fail('INVALID_LOGIN', 401);
  const agent = dhAgentProfile_(found.r), pw = dhAgentPassword_(agent.id), c = dhAgentAuthCol_;
  if (!pw) fail('INVALID_LOGIN', 401);
  if (Date.parse(pw.r[c('Expires At')]) > Date.now()) { log(agent.id, 'AGENT_PASSWORD_LOCKED'); fail('INVALID_LOGIN', 401); }
  const put = (name, v) => pw.s.getRange(pw.row, c(name) + 1).setValue(v);
  const stored = pw.r[c('Secret Hash')], salt = stored.split(':')[0];
  if (!equal(dhAgentPasswordHash_(agent.id, salt, p.verifier), stored)) {
    const tries = Number(pw.r[c('Attempts')] || 0) + 1;
    if (tries >= DH_AGENT_PASSWORD_TRIES) { put('Expires At', new Date(Date.now() + DH_AGENT_PASSWORD_LOCK_MINUTES * 60000).toISOString()); put('Attempts', 0); }
    else put('Attempts', tries);
    fail('INVALID_LOGIN', 401);
  }
  put('Attempts', 0); put('Expires At', '');
  return dhAgentStartSession_(found, agent, 'password', p.remember !== false);
}
/** Creates or replaces the password. Needs a session begun with an emailed code in the last 15 minutes; every other
 * device is signed out and the agent is emailed. */
function dhAgentPasswordSet_(p) {
  const me = dhAgentSession_(p.session, true), agent = me.agent, c = dhAgentAuthCol_;
  const rows = dhAgentRows_(me.auth, DH_AGENT_AUTH_COLUMNS), mine = rows[me.authRow - 2];
  const age = Date.now() - Date.parse(mine[c('Created')]);
  if (mine[c('Attempts')] !== 'code' || !(age >= -60000 && age <= DH_AGENT_PASSWORD_WINDOW_MINUTES * 60000)) fail('CODE_REQUIRED', 403);
  if (clean(p.email, 254).toLowerCase() !== agent.email.toLowerCase() || !dhAgentVerifierOk_(p.verifier)) fail('INVALID_REQUEST', 422, ['password']);
  let replaced = false;
  rows.forEach((r, i) => {
    if (r[c('Agent ID')] !== agent.id || r[c('Used At')]) return;
    if (r[c('Kind')] === 'password') { replaced = true; me.auth.getRange(i + 2, c('Used At') + 1).setValue('replaced'); }
    if (r[c('Kind')] === 'session' && i + 2 !== me.authRow) me.auth.getRange(i + 2, c('Used At') + 1).setValue('revoked');
  });
  const salt = token().slice(0, 32);
  me.auth.appendRow([now(), agent.id, 'password', dhAgentPasswordHash_(agent.id, salt, p.verifier), '', 0, '']);
  dhAgentMail_(agent.id, agent.email, replaced ? 'Your DwellHunt password was changed' : 'A password was added to your DwellHunt account',
    'Hi ' + agent.name + ',\n\nThe password for your DwellHunt agent account was just ' + (replaced ? 'changed' : 'created') + ', and any other devices were signed out.\n\n' +
    'If this was not you, reply to this email straight away.\n\nDwellHunt');
  return { httpStatus: 200, status: 'password_saved', passwordSet: true };
}

/** Resolves a session token to an approved agent, or fails with SIGNED_OUT. */
function dhAgentSession_(session, allowPending) {
  if (typeof session !== 'string' || !/^[a-f0-9]{64}$/.test(session)) fail('SIGNED_OUT', 401);
  const s = dhAgentAuthSheet_(), c = dhAgentAuthCol_, rows = dhAgentRows_(s, DH_AGENT_AUTH_COLUMNS), digest = hash('session|' + session);
  const index = rows.findIndex(r => r[c('Kind')] === 'session' && equal(r[c('Secret Hash')], digest));
  if (index < 0 || rows[index][c('Used At')] || Date.parse(rows[index][c('Expires At')]) <= Date.now()) fail('SIGNED_OUT', 401);
  const found = dhAgentFind_('Agent ID', rows[index][c('Agent ID')]);
  // Approved only, unless the caller says a waiting applicant may too. New actions are therefore closed to them by default.
  const status = found ? found.r[dhAgentCol_('Status')] : '';
  if (status !== 'approved' && !(allowPending === true && status === 'pending')) fail('SIGNED_OUT', 401);
  return { agent: dhAgentProfile_(found.r), authRow: index + 2, auth: s };
}
function dhAgentRevokeSessions_(id) {
  const s = dhAgentAuthSheet_(), c = dhAgentAuthCol_;
  dhAgentRows_(s, DH_AGENT_AUTH_COLUMNS).forEach((r, i) => { if (r[c('Agent ID')] === id && r[c('Kind')] === 'session' && !r[c('Used At')]) s.getRange(i + 2, c('Used At') + 1).setValue('revoked'); });
}

/** The signed-in agent's profile and listings (newest first). */
function dhAgentMe_(p) {
  const agent = dhAgentSession_(p.session, true).agent, oc = dhOwnerCol_, changes = dhListingChanges_(agent.id);
  const listings = dhOwnerRows_(dhOwnerSheet_()).filter(r => r[oc('Agent ID')] === agent.id).reverse().slice(0, 100).map(r => ({
    reference: r[oc('Reference')], title: r[oc('Title')], status: r[oc('Status')], purpose: r[oc('Purpose')], category: r[oc('Category')],
    price: r[oc('Price')], currency: r[oc('Currency')], pricePeriod: r[oc('Price Period')], city: r[oc('City')], sentAt: r[oc('Date')],
    publishedAt: r[oc('Published At')], expiresAt: r[oc('Expires At')],
    check: r[oc('Status')] !== 'published' ? '' : !r[oc('Self Published')] ? 'checked' : r[oc('Self Published')] === 'check requested' ? 'requested' : 'not checked',
    ...dhAgentListingEditable_(r, changes) }));
  const extra = typeof dhProfileOf_ === 'function' ? { profile: dhProfileOf_(agent.id), posts: dhAgentMyPosts_(agent.id) } : {};
  if (typeof dhAgentTelegramState_ === 'function') extra.telegram = dhAgentTelegramState_(agent.id);
  return { httpStatus: 200, status: 'signed_in', agent: { id: agent.id, name: agent.name, agency: agent.agency, email: agent.email, phone: agent.phone, status: agent.status }, listings,
    passwordSet: !!dhAgentPassword_(agent.id), ...extra };
}
function dhAgentSignOut_(p) {
  try { const found = dhAgentSession_(p.session, true); found.auth.getRange(found.authRow, dhAgentAuthCol_('Used At') + 1).setValue('signed out'); } catch (e) { /* already signed out */ }
  return { httpStatus: 200, status: 'signed_out' };
}

/** A listing from a signed-in agent: the verified agent identity replaces any contact details in the form. */
function dhAgentListing_(p) {
  const agent = dhAgentSession_(p.session).agent;
  const payload = { ...p, owner: { name: agent.name, email: agent.email, phone: agent.phone, preferredContact: 'whatsapp' } };
  payload.publicListing = { ...(p.publicListing || {}), contact: { displayName: agent.agency } };
  return dhOwnerListing_(payload, agent);
}

/** A suspended agent's live listings that DwellHunt never checked are hidden (the admin can restore them). */
function dhAgentHideUnchecked_(id) {
  if (typeof dhOwnerSheet_ !== 'function') return 0;
  const s = dhOwnerSheet_(), col = dhOwnerCol_, at = now();
  let n = 0;
  dhOwnerRows_(s).forEach((r, i) => {
    if (r[col('Agent ID')] !== id || r[col('Status')] !== 'published' || !r[col('Self Published')]) return;
    s.getRange(i + 2, col('Status') + 1).setValue('hidden');
    s.getRange(i + 2, col('Notes') + 1).setValue((r[col('Notes')] ? r[col('Notes')] + '\n' : '') + at + ' hidden (agent suspended)');
    n++;
  });
  if (n) log(id, 'AGENT_LISTINGS_HIDDEN');
  return n;
}
/** "Request verification" on a listing the agent published straight away: the admin gets the review buttons. */
function dhAgentListingCheck_(p) {
  const agent = dhAgentSession_(p.session).agent, s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s);
  const ref = clean(p.reference, 20), i = rows.findIndex(r => r[col('Reference')] === ref && r[col('Agent ID')] === agent.id);
  if (i < 0) fail('NOT_FOUND', 404);
  const r = rows[i], self = r[col('Self Published')];
  if (r[col('Status')] !== 'published' || !self) fail('INVALID_REQUEST', 422, ['reference']);
  if (self === 'check requested') return { httpStatus: 200, status: 'check_requested', duplicate: true };
  s.getRange(i + 2, col('Self Published') + 1).setValue('check requested');
  const h = dhLeadHtml_;
  dhOwnerAdminNote_(ref, r[col('Review Key')], ['🔎 <b>VERIFICATION REQUESTED</b> · ' + h(ref), h(agent.agency) + ' · agent ' + h(agent.id), '',
    '<b>' + h(r[col('Title')]) + '</b>', '📍 ' + h([r[col('City')], r[col('District')]].filter(Boolean).join(', ')) +
    (r[col('Street')] || r[col('Building')] ? '\n🔒 Private address: ' + h([r[col('Street')], r[col('Building')], r[col('Unit')]].filter(Boolean).join(', ')) : ''),
    '👤 ' + h(agent.name) + ' · 📱 ' + h(agent.phone) + ' · ✉️ ' + h(agent.email), '',
    '👉 Live now. Confirm the agent is authorised to advertise it, then press Verified property.'].join('\n'), 'published');
  return { httpStatus: 200, status: 'check_requested' };
}

/* Edit my listings (dashboard): an agent changes their own live or ended listing. Only the status, the "Under offer" label,
 * the price and the description can change; type, sale or rent, location, sizes and photos stay as they were checked.
 * Every change is a row in DwellHunt_Listing_Changes. Rented / sold and Renew use dhOwnerApply_, as the bot's buttons do. */
var DH_LISTING_CHANGE_SHEET = 'DwellHunt_Listing_Changes';
var DH_LISTING_CHANGE_COLUMNS = ['Date', 'Reference', 'Agent ID', 'Field', 'Old', 'New'];
var DH_LISTING_PRICE_CHECK = 0.3;          // a Verified property whose price goes up by more than this is checked again
var DH_LISTING_RENEW_DAYS = 7;             // Renew shows in the last days of a listing, or after it ends
var DH_LISTING_HISTORY_SHOWN = 5;
function dhListingChangeSheet_() { return sheet(DH_LISTING_CHANGE_SHEET, DH_LISTING_CHANGE_COLUMNS); }
/** This agent's changes, newest first, grouped by listing. */
function dhListingChanges_(agentId) {
  const out = {};
  try {
    const s = dhListingChangeSheet_(), n = s.getLastRow() - 1;
    if (n > 0) s.getRange(2, 1, n, DH_LISTING_CHANGE_COLUMNS.length).getDisplayValues().reverse().forEach(r => {
      if (r[2] !== agentId) return;
      (out[r[1]] = out[r[1]] || []).length < DH_LISTING_HISTORY_SHOWN && out[r[1]].push({ at: r[0], field: r[3], old: r[4], now: r[5] });
    });
  } catch (e) { log(agentId, 'LISTING_HISTORY_FAILED'); }
  return out;
}
/** What the Edit panel needs for one listing row. */
function dhAgentListingEditable_(r, changes) {
  const oc = dhOwnerCol_, status = r[oc('Status')], expires = Date.parse(r[oc('Expires At')]);
  if (['published', 'expired'].indexOf(status) < 0) return { editable: false };
  let pub = {}; try { pub = JSON.parse(r[oc('Public Listing')]) || {}; } catch (e) { /* shown without the text */ }
  return { editable: true, description: pub.description || '', underOffer: pub.underOffer === true, verified: !r[oc('Self Published')],
    canRenew: status === 'expired' || !(expires > Date.now() + DH_LISTING_RENEW_DAYS * 86400000), history: (changes || {})[r[oc('Reference')]] || [] };
}
function dhAgentListingEdit_(p) {
  const agent = dhAgentSession_(p.session).agent, s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s);
  const ref = clean(p.reference, 20), i = rows.findIndex(r => r[col('Reference')] === ref && r[col('Agent ID')] === agent.id);
  if (i < 0) fail('NOT_FOUND', 404);
  const r = rows[i], row = i + 2, status = r[col('Status')], op = clean(p.op, 20);
  if (['published', 'expired'].indexOf(status) < 0) fail('LISTING_NOT_EDITABLE', 409);
  let pub; try { pub = JSON.parse(r[col('Public Listing')]); } catch (e) { pub = null; }
  if (!pub || typeof pub !== 'object') fail('LISTING_NOT_EDITABLE', 409);
  const record = (field, from, to) => dhListingChangeSheet_().appendRow([now(), ref, agent.id, field, String(from == null ? '' : from).slice(0, 300), String(to == null ? '' : to).slice(0, 300)]);
  const savePub = () => s.getRange(row, col('Public Listing') + 1).setValue(JSON.stringify(pub));
  const done = extra => ({ httpStatus: 200, status: 'listing_saved', ...extra });
  if (op === 'sold') {
    const res = dhOwnerApply_(ref, 'x', 'dashboard');
    if (!res.ignored) record('Status', status, 'rented / sold');
    return done({ listing: res.status });
  }
  if (op === 'renew') {
    const ticks = p.confirm || {};
    if (ticks.available !== true || ticks.price !== true || ticks.photos !== true) fail('INVALID_REQUEST', 422, ['confirm']);
    if (!dhAgentListingEditable_(r).canRenew) fail('RENEW_NOT_YET', 409);
    const res = dhOwnerApply_(ref, 'n', 'dashboard');
    record('Renewed', dhOwnerDateText_(r[col('Expires At')]), dhOwnerDateText_(res.expires));
    return done({ listing: res.status, expiresAt: res.expires });
  }
  if (op === 'offer') {
    if (status !== 'published') fail('LISTING_NOT_EDITABLE', 409);
    const on = p.value === true;
    if (on === (pub.underOffer === true)) return done({ duplicate: true });
    if (on) pub.underOffer = true; else delete pub.underOffer;
    savePub(); record('Under offer', on ? 'no' : 'yes', on ? 'yes' : 'no');
    return done({ underOffer: on });
  }
  if (op !== 'details') fail('INVALID_REQUEST', 422, ['op']);
  const fields = [];
  if (p.price !== undefined) {
    const price = Number(p.price);
    if (!Number.isFinite(price) || price <= 0 || price > 1e11) fail('INVALID_REQUEST', 422, ['price']);
    const old = Number(pub.price);
    if (price !== old) {
      pub.price = Math.round(price); s.getRange(row, col('Price') + 1).setValue(pub.price);
      record('Price', old || '', pub.price); fields.push('price');
      // A big rise after DwellHunt checked it could be a different home: the team looks again. The listing stays live.
      if (!r[col('Self Published')] && old > 0 && pub.price > old * (1 + DH_LISTING_PRICE_CHECK)) {
        const h = dhLeadHtml_, money = v => (pub.currency || 'LKR') + ' ' + Number(v).toLocaleString('en-US');
        dhOwnerAdminNote_(ref, r[col('Review Key')], ['💰 <b>PRICE UP ' + Math.round((pub.price / old - 1) * 100) + '%</b> · ' + h(ref),
          '<b>' + h(pub.title || r[col('Title')]) + '</b>', h(money(old)) + ' → ' + h(money(pub.price)), h(agent.agency) + ' · agent ' + h(agent.id) + ' · 📱 ' + h(agent.phone), '',
          '👉 A Verified property. Still live. Check that it is the same home, then do nothing, or Hide it.'].join('\n'), status);
      }
    }
  }
  if (p.description !== undefined) {
    const hidden = [agent.phone, String(agent.phone || '').replace(/^\+94/, '0'), agent.email].map(v => String(v || '').trim()).filter(v => v.length >= 3);
    let text = clean(String(p.description), 4000).replace(/[<>]/g, '');
    hidden.forEach(x => { text = text.split(x).join('[private detail omitted]'); });
    if (text.length < 20) fail('INVALID_REQUEST', 422, ['description']);
    if (text !== (pub.description || '')) { record('Description', (pub.description || '').slice(0, 120), text.slice(0, 120)); pub.description = text; fields.push('description'); }
  }
  if (fields.length) savePub();
  return done({ changed: fields });
}

/** Emails a saved, non-spam buyer enquiry to the agent whose listing it is about. Failures are logged, never lost. */
function dhAgentForwardLead_(lead, scored, id, key) {
  try {
    // A lead names either an agent listing (OL-…) or, from a public profile's Contact form, the agent (AG-…).
    const profileLead = /^AG-\d{4}-\d{4}$/.test(lead.propertyId || '');
    if (!profileLead && !/^OL-\d{4}-\d{4}$/.test(lead.propertyId || '')) return '';
    const oc = dhOwnerCol_, listing = profileLead ? null : dhOwnerRows_(dhOwnerSheet_()).find(r => r[oc('Reference')] === lead.propertyId);
    if (!profileLead && (!listing || !listing[oc('Agent ID')])) return '';
    const found = dhAgentFind_('Agent ID', profileLead ? lead.propertyId : listing[oc('Agent ID')]);
    if (!found || found.r[dhAgentCol_('Status')] !== 'approved') return '';
    const agent = dhAgentProfile_(found.r);
    const about = profileLead ? 'your DwellHunt profile' : 'your DwellHunt listing ' + lead.propertyId + ' “' + listing[oc('Title')] + '”';
    // The Agents bot gets it too, with buttons to record what happened (AgentTelegram.gs).
    if (typeof dhAgentLeadTelegram_ === 'function') {
      try { dhAgentLeadTelegram_(agent, lead, scored, id, key, profileLead ? 'Your profile' : (listing[oc('Title')] || lead.propertyId) + ' (' + lead.propertyId + ')'); }
      catch (e) { log(id, 'AGENT_LEAD_TELEGRAM_FAILED'); }
    }
    return dhAgentMail_(id, agent.email, profileLead ? 'New enquiry from your DwellHunt profile' : 'New enquiry: ' + (listing[oc('Title')] || lead.propertyId) + ' (' + lead.propertyId + ')',
      'Hi ' + agent.name + ',\n\nA buyer has contacted you through ' + about + '.\n\n' +
      'Name: ' + lead.name + '\nEmail: ' + (lead.email || '-') + '\nPhone / WhatsApp: ' + (lead.phone || '-') + '\nPriority: ' + (scored.priority === 'COLD' ? 'Later' : scored.priority) + (scored.labels && scored.labels.length ? ' (' + scored.labels.join(', ') + ')' : '') +
      (lead.preferredDate ? '\nPreferred ' + (lead.preferredTime ? 'time' : 'date') + ': ' + dhLeadWhenBoth_(lead.preferredDate, lead.preferredTime, lead.zone) : '') +
      (lead.enquiryType === 'video_viewing' ? '\n\nThis buyer wants a video viewing. ' + DH_AGENT_VIDEO_TIP : '') + '\n\nMessage:\n' + (lead.message || '-') +
      '\n\nThe buyer agreed that DwellHunt and the listing agent may use these details to reply. Please contact them soon.' +
      (line => line ? '\n\n' + line : '')(typeof dhAgentTelegramEmailLine_ === 'function' ? dhAgentTelegramEmailLine_(agent.id) : '') + '\n\nDwellHunt');
  } catch (e) { log(id, 'AGENT_LEAD_FORWARD_FAILED'); return 'failed'; }
}
