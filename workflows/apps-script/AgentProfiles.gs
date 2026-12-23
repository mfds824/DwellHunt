/* DwellHunt public agent profiles, posts and 24-hour stories (built on Agents.gs).
 * Signed-in agents edit one profile (bio, areas, logo) and publish posts or stories, which go live at once; the
 * DwellHunt admin gets a Telegram note with a Remove button (callback P|postId|key|x). Buyers see public profiles
 * and the stories strip; agent email and phone are never public, and "Contact" goes through the DwellHunt lead form.
 * Gateway actions: agent_profile_save, agent_post, agent_post_delete (session), agents_public, agent_public (read-only). */
var DH_PROFILE_SHEET = 'DwellHunt_Agent_Profiles';
var DH_PROFILE_COLUMNS = ['Agent ID', 'Bio', 'Areas', 'Logo URL', 'Updated At', 'Video Viewings', 'Languages', 'Show WhatsApp', 'Call Phone'];
var DH_PROFILE_OLD_COLUMNS = 5;
/** Languages an agent can tick on the profile form; anything else is dropped. */
var DH_AGENT_LANGUAGES = ['English', 'Sinhala', 'Tamil', 'Hindi', 'Mandarin', 'Arabic', 'Russian', 'German', 'French', 'Japanese'];
/** Agencies DwellHunt has registered itself (filled in by the DwellHunt team). An agent shows "Registered agency"
 * only when their agency name matches a row here whose Status is "registered". */
var DH_AGENCY_SHEET = 'DwellHunt_Agencies';
var DH_AGENCY_COLUMNS = ['Agency', 'Registration No', 'Status', 'Added At', 'Notes'];
var DH_POST_SHEET = 'DwellHunt_Agent_Posts';
var DH_POST_COLUMNS = ['Date', 'Post ID', 'Agent ID', 'Kind', 'Caption', 'Photo URL', 'Listing Ref', 'Status', 'Expires At', 'Review Key', 'Telegram Sent', 'Removed At', 'Topic'];
/** What a post is about. The four property topics show details from one of the agent's own listings (never typed in). */
var DH_POST_TOPICS = { listed: 'Just listed', price: 'Price reduced', viewing: 'Viewing slots open', closed: 'Rented / sold', tip: 'Market tip' };
var DH_POSTS_PER_DAY = 20, DH_STORY_HOURS = 24;

/** Profiles sheet. A sheet made before Video Viewings and Languages existed fails the schema check once; its two new
 * headings are then added (only when the old headings match and the new cells are empty) and the check runs again. */
function dhProfileSheet_() {
  try { return sheet(DH_PROFILE_SHEET, DH_PROFILE_COLUMNS); } catch (e) {
    if (String(e && e.message) !== 'SCHEMA_' + DH_PROFILE_SHEET) throw e;
    const s = SpreadsheetApp.openById(cfg('SPREADSHEET_ID')).getSheetByName(DH_PROFILE_SHEET);
    const head = s.getRange(1, 1, 1, DH_PROFILE_COLUMNS.length).getDisplayValues()[0];
    // Any earlier layout (5, 7 or 8 columns): its headings match and everything after them is still empty.
    const had = [8, 7, DH_PROFILE_OLD_COLUMNS].find(n => DH_PROFILE_COLUMNS.slice(0, n).every((c, k) => head[k] === c) && head.slice(n).every(v => v === ''));
    if (!had) throw e;
    s.getRange(1, had + 1, 1, DH_PROFILE_COLUMNS.length - had).setValues([DH_PROFILE_COLUMNS.slice(had)]);
    return sheet(DH_PROFILE_SHEET, DH_PROFILE_COLUMNS);
  }
}
const dhAgencyKey_ = name => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Names of the agencies DwellHunt has registered, as match keys. */
function dhRegisteredAgencies_() {
  // A missing or re-headed agencies sheet only hides the badge; it must never break the public agent pages.
  try {
    return dhAgentRows_(sheet(DH_AGENCY_SHEET, DH_AGENCY_COLUMNS), DH_AGENCY_COLUMNS)
      .filter(r => String(r[2]).trim().toLowerCase() === 'registered').map(r => dhAgencyKey_(r[0])).filter(Boolean);
  } catch (e) { log('', 'AGENCIES_SHEET_UNREADABLE'); return []; }
}
function dhPostSheet_() { dhAddNewColumns_(DH_POST_SHEET, DH_POST_COLUMNS, DH_POST_COLUMNS.length - 1); return sheet(DH_POST_SHEET, DH_POST_COLUMNS); }
function dhPostCol_(name) { return DH_POST_COLUMNS.indexOf(name); }
/** Plain text only: no tags, no web links (links in posts are a spam magnet). */
function dhPublicText_(value, max) {
  return clean(String(value == null ? '' : value).replace(/\r\n/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' '), max)
    .replace(/[<>]/g, '').replace(/\b(https?:\/\/|www\.)\S+/gi, '').replace(/[ \t]+/g, ' ').trim();
}
function dhProfileOf_(agentId) {
  return dhProfileFrom_(dhAgentRows_(dhProfileSheet_(), DH_PROFILE_COLUMNS).find(x => x[0] === agentId));
}
function dhProfileFrom_(r) {
  return r ? { bio: r[1], areas: r[2] ? r[2].split('|').filter(Boolean) : [], logo: dhOwnerSafeUrl_(r[3]) ? r[3] : '',
    videoViewings: String(r[5]) === 'yes', languages: r[6] ? String(r[6]).split('|').filter(x => DH_AGENT_LANGUAGES.indexOf(x) >= 0) : [],
    showWhatsApp: String(r[7]) === 'yes', callPhone: String(r[8] || '').replace(/\D/g, '') }
    : { bio: '', areas: [], logo: '', videoViewings: false, languages: [], showWhatsApp: false, callPhone: '' };
}

/** A new agent's empty profile with Call and WhatsApp on, as agreed on the application form. Public only after approval. */
function dhAgentProfileStart_(agentId) {
  const s = dhProfileSheet_();
  if (dhAgentRows_(s, DH_PROFILE_COLUMNS).some(r => r[0] === agentId)) return;
  s.appendRow([agentId, '', '', '', now(), 'no', '', 'yes', ''].map(safeCell));
}
function dhAgentProfileSave_(p) {
  // A waiting applicant may prepare a profile; the public pages list approved agents only.
  const agent = dhAgentSession_(p.session, true).agent;
  const bio = dhPublicText_(p.bio, 600);
  const areas = (Array.isArray(p.areas) ? p.areas : []).map(a => dhPublicText_(a, 40)).filter(Boolean).slice(0, 8);
  const logo = p.logo === '' || p.logo == null ? '' : String(p.logo);
  if (logo && !dhOwnerSafeUrl_(logo)) fail('INVALID_REQUEST', 422, ['logo']);
  const s = dhProfileSheet_(), rows = dhAgentRows_(s, DH_PROFILE_COLUMNS), i = rows.findIndex(r => r[0] === agent.id);
  const video = p.videoViewings === true ? 'yes' : 'no';
  const languages = DH_AGENT_LANGUAGES.filter(x => Array.isArray(p.languages) && p.languages.indexOf(x) >= 0);
  // Buyers can WhatsApp the application number; calls go to the same number unless the agent gives another one.
  let call = p.showWhatsApp === true ? String(p.callPhone || '').replace(/\D/g, '') : '';
  if (/^0\d{9}$/.test(call)) call = '94' + call.slice(1);
  if (call && !/^\d{9,15}$/.test(call)) fail('INVALID_REQUEST', 422, ['callPhone']);
  const values = [agent.id, bio, areas.join('|'), logo, now(), video, languages.join('|'), p.showWhatsApp === true ? 'yes' : 'no', call ? '+' + call : ''].map(safeCell);
  if (i < 0) s.appendRow(values); else s.getRange(i + 2, 1, 1, values.length).setValues([values]);
  return { httpStatus: 200, status: 'saved' };
}

function dhAgentPost_(p) {
  const agent = dhAgentSession_(p.session).agent;
  const kind = p.kind === 'story' ? 'story' : 'post';
  const caption = dhPublicText_(p.caption, 500), photo = p.photo ? String(p.photo) : '';
  const topic = DH_POST_TOPICS[p.topic] ? p.topic : 'tip', property = topic !== 'tip';
  const invalid = [];
  if (!property && !caption && !photo) invalid.push('caption');
  if (photo && !dhOwnerSafeUrl_(photo)) invalid.push('photo');
  if (kind === 'story' && !photo) invalid.push('photo');
  let listingRef = clean(p.listingRef, 20);
  if (listingRef) {
    const oc = dhOwnerCol_, own = dhOwnerRows_(dhOwnerSheet_()).find(r => r[oc('Reference')] === listingRef && r[oc('Agent ID')] === agent.id);
    // A property post needs one of the agent's own listings: live, or (for "Rented / sold") one that has ended.
    const ok = own && (own[oc('Status')] === 'published' || (topic === 'closed' && ['withdrawn', 'expired'].indexOf(own[oc('Status')]) >= 0));
    if (!ok) listingRef = '';
  }
  if (property && !listingRef) invalid.push('listingRef');
  if (invalid.length) fail('INVALID_REQUEST', 422, invalid);
  const s = dhPostSheet_(), col = dhPostCol_, rows = dhAgentRows_(s, DH_POST_COLUMNS);
  if (rows.filter(r => r[col('Agent ID')] === agent.id && Date.parse(r[col('Date')]) > Date.now() - 86400000).length >= DH_POSTS_PER_DAY) fail('RATE_LIMITED', 429);
  const id = 'PS-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10), key = Utilities.getUuid().replace(/-/g, '').slice(0, 12), at = now();
  const expires = kind === 'story' ? new Date(Date.now() + DH_STORY_HOURS * 3600000).toISOString() : '';
  s.appendRow([at, id, agent.id, kind, caption, photo, listingRef, 'live', expires, key, '', '', topic].map(safeCell));
  const row = s.getLastRow();
  let sent = 'skipped';
  if (!dhTelegramDisabled_()) {
    try {
      const h = dhLeadHtml_;
      tg('sendMessage', { chat_id: dhLeadChat_(), parse_mode: 'HTML', disable_web_page_preview: true,
        text: ['📣 <b>NEW AGENT ' + (kind === 'story' ? 'STORY' : 'POST') + '</b> · ' + h(agent.agency) + ' (' + h(agent.id) + ')', '',
          'Topic: ' + h(DH_POST_TOPICS[topic]), h(caption || '(no message)'), photo ? '📷 <a href="' + h(photo) + '">photo</a>' : '', listingRef ? '🏠 ' + h(listingRef) : '', '',
          'It is live now. Remove it if it breaks the rules.'].filter(x => x !== '').join('\n'),
        reply_markup: { inline_keyboard: [[{ text: '🗑 Remove', callback_data: 'P|' + id + '|' + key + '|x' }]] } });
      sent = now();
    } catch (e) { log(id, 'POST_TELEGRAM_FAILED'); sent = 'failed'; }
  }
  try { s.getRange(row, col('Telegram Sent') + 1).setValue(sent); } catch (e) { log(id, 'POST_MARK_FAILED'); }
  return { httpStatus: 200, status: 'posted', reference: id };
}

function dhPostRemove_(s, index, by) {
  const col = dhPostCol_;
  s.getRange(index + 2, col('Status') + 1).setValue('removed');
  s.getRange(index + 2, col('Removed At') + 1).setValue(now() + ' (' + by + ')');
}
function dhAgentPostDelete_(p) {
  const agent = dhAgentSession_(p.session).agent;
  const s = dhPostSheet_(), col = dhPostCol_, rows = dhAgentRows_(s, DH_POST_COLUMNS);
  const i = rows.findIndex(r => r[col('Post ID')] === clean(p.postId, 20) && r[col('Agent ID')] === agent.id);
  if (i < 0) fail('NOT_FOUND', 404);
  if (rows[i][col('Status')] === 'live') dhPostRemove_(s, i, 'agent');
  return { httpStatus: 200, status: 'removed' };
}
/** Admin Remove button. Only the DwellHunt admin chat with the right key may use it. */
function dhPostAction_(q) {
  const parts = String(q.data || '').split('|'), id = parts[1], key = parts[2];
  const chat = String(dhLeadChat_()), fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  if (fromChat !== chat || (Number(chat) > 0 && String(q.from && q.from.id) !== chat)) fail('UNAUTHORIZED_AGENT', 403);
  const s = dhPostSheet_(), col = dhPostCol_, rows = dhAgentRows_(s, DH_POST_COLUMNS);
  const i = rows.findIndex(r => r[col('Post ID')] === id);
  if (i < 0 || !equal(key, rows[i][col('Review Key')])) fail('UNAUTHORIZED_AGENT', 403);
  if (rows[i][col('Status')] === 'live') dhPostRemove_(s, i, 'admin');
  try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '🗑 Removed', callback_data: 'P|' + id + '|' + key + '|s' }]] } }); }
  catch (e) { log(id, 'POST_BUTTON_UPDATE_FAILED'); }
  ack(q, 'Removed');
  return { status: 'post_removed' };
}

/** Live posts and unexpired stories, newest first, with the agent's public details only. A post about a listing carries that
 * listing's public summary; posts about listings DwellHunt hid or rejected are left out. */
function dhPublicPosts_(agentId) {
  const col = dhPostCol_, nowMs = Date.now(), oc = dhOwnerCol_, byRef = {};
  dhOwnerRows_(dhOwnerSheet_()).forEach(r => { byRef[r[oc('Reference')]] = r; });
  return dhAgentRows_(dhPostSheet_(), DH_POST_COLUMNS).filter(r => r[col('Status')] === 'live' && (!agentId || r[col('Agent ID')] === agentId) &&
      (r[col('Kind')] !== 'story' || Date.parse(r[col('Expires At')]) > nowMs))
    .reverse().map(r => {
      const ref = r[col('Listing Ref')], l = ref && byRef[ref] && byRef[ref][oc('Agent ID')] === r[col('Agent ID')] ? byRef[ref] : null;
      if (l && ['published', 'withdrawn', 'expired'].indexOf(l[oc('Status')]) < 0) return null;
      let listing;
      if (l) {
        let pub = {};
        try { pub = JSON.parse(l[oc('Public Listing')]) || {}; } catch (e) { pub = {}; }
        const loc = pub.location || {}, first = (pub.photos || [])[0];
        listing = { reference: ref, title: pub.title || l[oc('Title')], purpose: pub.purpose, price: pub.price, currency: pub.currency,
          pricePeriod: dhOwnerPricePeriod_(pub), bedrooms: pub.bedrooms, bathrooms: pub.bathrooms, floorArea: pub.floorArea, floorUnit: pub.floorUnit,
          place: [loc.building, loc.city || loc.district].filter(Boolean).join(', '), photo: first && dhOwnerSafeUrl_(first.url) ? first.url : '',
          live: l[oc('Status')] === 'published' && Date.parse(l[oc('Expires At')]) > nowMs, checked: !l[oc('Self Published')] };
      }
      return { id: r[col('Post ID')], agentId: r[col('Agent ID')], kind: r[col('Kind')], topic: DH_POST_TOPICS[r[col('Topic')]] ? r[col('Topic')] : '',
        caption: r[col('Caption')], photo: dhOwnerSafeUrl_(r[col('Photo URL')]) ? r[col('Photo URL')] : '', listingRef: l ? ref : '',
        listing, at: r[col('Date')], expiresAt: r[col('Expires At')] };
    }).filter(Boolean);
}
function dhPublicAgent_(r, profile, registered) {
  const c = dhAgentCol_;
  return { id: r[c('Agent ID')], name: r[c('Name')], agency: dhAgencyOrName_(r[c('Agency')], r[c('Name')]), bio: profile.bio, areas: profile.areas, logo: profile.logo, verified: true,
    videoViewings: profile.videoViewings === true, languages: profile.languages || [],
    registeredAgency: (registered || []).indexOf(dhAgencyKey_(r[c('Agency')])) >= 0 };
}
/** Directory and stories strip: approved agents with their latest stories. */
function dhAgentsPublic_() {
  const agents = dhAgentRows_(dhAgentSheet_(), DH_AGENT_COLUMNS).filter(r => r[dhAgentCol_('Status')] === 'approved');
  const ids = agents.map(r => r[dhAgentCol_('Agent ID')]);
  const posts = dhPublicPosts_('').filter(x => ids.indexOf(x.agentId) >= 0);
  const live = dhOwnerListingsPublic_(true).listings;
  const registered = dhRegisteredAgencies_();
  return { httpStatus: 200, agents: agents.map(r => {
    const a = dhPublicAgent_(r, dhProfileOf_(r[dhAgentCol_('Agent ID')]), registered);
    a.listingCount = live.filter(l => l.agentId === a.id).length;
    a.stories = posts.filter(x => x.agentId === a.id && x.kind === 'story').slice(0, 10);
    return a;
  }) };
}
/** One public profile: details, stories, posts and live listings. */
function dhAgentPublic_(p) {
  const id = clean(p.id, 20);
  const r = dhAgentRows_(dhAgentSheet_(), DH_AGENT_COLUMNS).find(x => x[dhAgentCol_('Agent ID')] === id && x[dhAgentCol_('Status')] === 'approved');
  if (!r) fail('NOT_FOUND', 404);
  const profile = dhProfileOf_(id), a = dhPublicAgent_(r, profile, dhRegisteredAgencies_()), posts = dhPublicPosts_(id);
  // The agent's number is public only if they switched it on, and only on their own profile request (not the directory).
  if (profile.showWhatsApp) { a.whatsapp = String(r[dhAgentCol_('Phone')]).replace(/\D/g, ''); a.phone = profile.callPhone || a.whatsapp; }
  a.stories = posts.filter(x => x.kind === 'story').slice(0, 10);
  a.posts = posts.filter(x => x.kind === 'post').slice(0, 30);
  a.listings = dhOwnerListingsPublic_(true).listings.filter(l => l.agentId === id);
  return { httpStatus: 200, agent: a };
}
/** The signed-in agent's own profile and posts, for the dashboard. */
function dhAgentMyPosts_(agentId) {
  const col = dhPostCol_, nowMs = Date.now();
  return dhAgentRows_(dhPostSheet_(), DH_POST_COLUMNS).filter(r => r[col('Agent ID')] === agentId && r[col('Status')] === 'live')
    .reverse().slice(0, 50).map(r => ({ id: r[col('Post ID')], kind: r[col('Kind')], topic: r[col('Topic')], caption: r[col('Caption')], photo: r[col('Photo URL')],
      at: r[col('Date')], expired: r[col('Kind')] === 'story' && Date.parse(r[col('Expires At')]) <= nowMs }));
}
