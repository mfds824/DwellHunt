/* DwellHunt owner listings (Phase A): a private owner sends ONE property for review; the DwellHunt team verifies it
 * by phone/WhatsApp plus one proof of ownership, then publishes it for one calendar month. DwellHunt stays in the
 * middle: the owner's contact details are never part of the public listing.
 * Gateway actions: "owner_listing" (new submission, after the Worker's Turnstile/honeypot checks) and
 * "owner_listings_public" (published listings for the website). Review buttons arrive through action "telegram"
 * with callback data O|reference|key|op. Expiry and reminders run from dhLeadMaintenance_ via dhOwnerMaintenance_. */
var DH_OWNER_SHEET = 'DwellHunt_Owner_Listings';
var DH_OWNER_COLUMNS = ['Date', 'Reference', 'Status', 'Owner Name', 'Email', 'Phone', 'Preferred Contact', 'Purpose', 'Category',
  'Title', 'Price', 'Currency', 'Price Period', 'District', 'City', 'Street', 'Building', 'Unit', 'Photo Count', 'Public Listing',
  'Draft ID', 'Review Key', 'Telegram Sent', 'Owner Email Sent', 'Decided At', 'Published At', 'Expires At', 'Reminders Sent', 'Notes',
  'Listed By', 'Agent ID', 'Self Published'];
/* Self Published: '' = DwellHunt verified it (a Verified property) (every owner listing, and agent listings sent for review), 'yes' = a verified agent
 * published it straight away without a check, 'check requested' = that agent has since asked DwellHunt to verify it. */
var DH_OWNER_CATEGORIES = ['house', 'annex', 'room', 'apartment', 'villa', 'commercial', 'land'];
var DH_OWNER_CATEGORY_LABELS = { house: 'House', annex: 'Annex', room: 'Room / boarding', apartment: 'Apartment', villa: 'Villa', commercial: 'Commercial space', land: 'Land' };

/** Adds headings that were added to a sheet's column list later (only when the old headings match and nothing is beyond them). */
function dhAddNewColumns_(name, cols, oldest) {
  try {
    const existing = SpreadsheetApp.openById(cfg('SPREADSHEET_ID')).getSheetByName(name);
    if (!existing) return;
    const n = existing.getLastColumn();
    if (n >= oldest && n < cols.length && JSON.stringify(existing.getRange(1, 1, 1, n).getDisplayValues()[0]) === JSON.stringify(cols.slice(0, n)))
      existing.getRange(1, n + 1, 1, cols.length - n).setValues([cols.slice(n)]);
  } catch (e) { /* the header check in sheet() still reports a real mismatch */ }
}
/** Opens DwellHunt_Owner_Listings, adding the agent and self-publish columns to an older sheet. */
function dhOwnerSheet_() {
  dhAddNewColumns_(DH_OWNER_SHEET, DH_OWNER_COLUMNS, DH_OWNER_COLUMNS.length - 3);
  return sheet(DH_OWNER_SHEET, DH_OWNER_COLUMNS);
}
function dhOwnerCol_(name) { return DH_OWNER_COLUMNS.indexOf(name); }
function dhOwnerRows_(s) {
  return s.getLastRow() > 1 ? s.getRange(2, 1, s.getLastRow() - 1, DH_OWNER_COLUMNS.length).getDisplayValues().map(r => r.map(v => String(v).replace(/^'/, ''))) : [];
}
function dhOwnerSafeUrl_(value) { return typeof value === 'string' && /^https:\/\/res\.cloudinary\.com\/[^\s"'<>]+$/.test(value) && value.length <= 400; }
function dhOwnerPricePeriod_(pub) { return pub.purpose === 'buy' ? '' : pub.billingPeriod === 'night' ? 'night' : pub.billingPeriod === 'year' ? 'year' : pub.billingPeriod === 'quarter' ? 'quarter' : 'month'; }
function dhOwnerPriceText_(pub) {
  const period = dhOwnerPricePeriod_(pub);
  return pub.currency + ' ' + Number(pub.price).toLocaleString('en-US') + (period ? ' / ' + period : '');
}

/** Rebuilds the public listing from known fields only and removes the owner's private details from free text. */
function dhOwnerPublicListing_(input, owner, privateLocation) {
  const p = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const hidden = [owner.name, owner.email, owner.phone, owner.phone.replace(/^\+94/, '0'), privateLocation.unit,
    p.location && p.location.address ? '' : privateLocation.street, p.location && p.location.building ? '' : privateLocation.building]
    .map(v => String(v || '').trim()).filter(v => v.length >= 3);
  const words = [owner.name, privateLocation.unit].map(v => String(v || '').trim().toLowerCase());
  const scrub = (value, max) => {
    let t = clean(String(value == null ? '' : value).replace(/\r\n/g, '\n'), max).replace(/[<>]/g, '');
    hidden.forEach(h => {
      const pattern = h.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // Names and units match as whole words, so an owner called Ann does not hide part of "Annex".
      t = t.replace(words.indexOf(h.toLowerCase()) >= 0 ? new RegExp('(?<![\\p{L}\\p{N}])' + pattern + '(?![\\p{L}\\p{N}])', 'giu') : new RegExp(pattern, 'gi'), '[private detail omitted]');
    });
    return t;
  };
  const multiline = (value, max) => scrub(String(value == null ? '' : value).replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' '), max);
  const n = value => value === null || value === '' || value === undefined ? null : (Number.isFinite(Number(value)) ? Number(value) : null);
  const list = (value, max) => Array.isArray(value) ? value.slice(0, max).map(v => scrub(v, 60)).filter(Boolean) : [];
  const bool = value => value === true;
  const out = {
    title: scrub(p.title, 120), purpose: p.purpose === 'buy' ? 'buy' : 'rent',
    category: DH_OWNER_CATEGORIES.indexOf(p.category) >= 0 ? p.category : '',
    location: { district: scrub(p.location && p.location.district, 40) },
    price: n(p.price), currency: ['LKR', 'USD', 'GBP', 'AED'].indexOf(p.currency) >= 0 ? p.currency : 'LKR',
    description: multiline(p.description, 4000), features: list(p.features, 20),
    photos: (Array.isArray(p.photos) ? p.photos : []).filter(x => x && dhOwnerSafeUrl_(x.url)).slice(0, 8).map((x, i) => ({ url: x.url, alt: 'Property photo ' + (i + 1) })),
    floorPlan: dhOwnerSafeUrl_(p.floorPlan) ? p.floorPlan : null,
    contact: { via: 'DwellHunt', displayName: scrub(p.contact && p.contact.displayName, 40) || 'Private owner' },
  };
  if (p.location && p.location.city) out.location.city = scrub(p.location.city, 60);
  if (p.location && p.location.address) out.location.address = scrub(p.location.address, 120);
  if (p.location && p.location.building) out.location.building = scrub(p.location.building, 80);
  ['bedrooms', 'bathrooms', 'floorArea', 'landArea', 'floors', 'parking', 'floorNumber', 'maintenance', 'minimumNights', 'minimumLeaseMonths',
    'advanceMonths', 'securityDeposit', 'noticePeriodMonths'].forEach(k => { if (p[k] !== undefined) out[k] = n(p[k]); });
  ['floorUnit', 'landUnit', 'furnishing', 'condition', 'parkingType', 'apartmentType', 'commercialType', 'landType', 'bathroomType',
    'availability', 'rentalType', 'billingPeriod', 'checkInTime', 'availableFrom', 'petsAllowed', 'separateMeters', 'maintenancePeriod',
    'annexPosition', 'separateEntrance', 'kitchenType', 'ownerOnPremises', 'saleScope']
    .forEach(k => { if (p[k] !== undefined) out[k] = scrub(p[k], 40); });
  ['negotiable', 'balcony', 'garden', 'pool', 'maintenanceIncluded'].forEach(k => { if (p[k] !== undefined) out[k] = bool(p[k]); });
  if (['sea', 'lake', 'city', 'golf', 'garden', 'pool', 'mountain', 'paddy'].indexOf(p.view) >= 0) out.view = p.view;
  // Every private owner's listing is viewed by video first (the owner hosts the call); an agent's listing drops this below.
  out.videoViewing = true;
  ['sharedFacilities', 'tenantTypes', 'includedUtilities'].forEach(k => { if (p[k] !== undefined) out[k] = list(p[k], 12); });
  if (p.additionalCharges !== undefined) out.additionalCharges = multiline(p.additionalCharges, 500);
  if (p.availabilityNote !== undefined) out.availabilityNote = multiline(p.availabilityNote, 500);
  return out;
}

/** Next free number for this month. Counts up from the highest number used, not from the number of rows, so numbers of
 * permanently deleted listings are never given out again (the log still names recently deleted ones). */
function dhOwnerNextNumber_(prefix, references) {
  let seen = references;
  try {
    const l = sheet('DH_Viewing_Log', ['timestamp', 'booking_id', 'code']);
    if (l.getLastRow() > 1) seen = seen.concat(l.getRange(2, 2, l.getLastRow() - 1, 1).getDisplayValues().map(r => String(r[0])));
  } catch (e) { /* the listing rows alone are enough */ }
  return seen.reduce((max, r) => r.indexOf(prefix) === 0 && /^\d{4}$/.test(r.slice(prefix.length)) ? Math.max(max, Number(r.slice(prefix.length))) : max, 0) + 1;
}
/** agent (optional) is a verified, signed-in agent from Agents.gs; their listings join the same review queue. */
function dhOwnerListing_(p, agent) {
  const owner = p.owner || {}, sel = p.selection || {}, conf = p.confirmations || {}, loc = p.privateLocation || {};
  const o = { name: clean(owner.name, 120), email: clean(owner.email, 254).toLowerCase(), phone: clean(owner.phone, 20).replace(/[\s()-]/g, ''),
    preferredContact: ['whatsapp', 'phone', 'email'].indexOf(owner.preferredContact) >= 0 ? owner.preferredContact : 'whatsapp' };
  const priv = { district: clean(loc.district, 40), city: clean(loc.city, 60), street: clean(loc.street, 160), building: clean(loc.building, 80), unit: clean(loc.unit, 20) };
  const invalid = [];
  if (!o.name) invalid.push('owner.name');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(o.email)) invalid.push('owner.email');
  if (!/^\+[1-9]\d{6,14}$/.test(o.phone)) invalid.push('owner.phone');
  if (['owner', 'agent'].indexOf(sel.listingRole) < 0 || (sel.listingRole === 'agent' && !agent) || ['buy', 'rent'].indexOf(sel.listingPurpose) < 0 || DH_OWNER_CATEGORIES.indexOf(sel.propertyCategory) < 0) invalid.push('selection');
  if (sel.propertyCategory === 'room' && sel.listingPurpose === 'buy') invalid.push('selection');
  if (conf.authorized !== true || conf.accurate !== true || conf.photoPermission !== true || p.consent !== true) invalid.push('confirmations');
  if (!priv.district || !priv.city) invalid.push('privateLocation');
  const pub = dhOwnerPublicListing_(p.publicListing, o, priv);
  if (agent) { pub.listedBy = 'agent'; pub.contact = { via: 'DwellHunt', displayName: clean(agent.agency, 80) || 'DwellHunt agent' }; delete pub.videoViewing; }
  if (!pub.title) invalid.push('publicListing.title');
  if (!(pub.price > 0)) invalid.push('publicListing.price');
  if (!pub.photos.length) invalid.push('publicListing.photos');
  if (pub.purpose !== sel.listingPurpose || pub.category !== sel.propertyCategory) invalid.push('publicListing.selection');
  if (invalid.length) fail('INVALID_REQUEST', 422, invalid);
  // A verified agent may publish straight away; it is shown as a plain listing, without the Verified property mark.
  const live = !!agent && p.publishNow === true;

  const s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s);
  const draftId = clean(p.draftId, 60);
  const mine = rows.filter(r => r[col('Email')].toLowerCase() === o.email);
  // A retried send of the same draft returns the existing reference instead of creating a second listing.
  const same = draftId && mine.find(r => r[col('Draft ID')] === draftId);
  if (same) return { httpStatus: 200, status: 'received', duplicate: true, reference: same[col('Reference')] };
  if (mine.filter(r => Date.parse(r[col('Date')]) > Date.now() - 86400000).length >= (agent ? 20 : 3)) fail('RATE_LIMITED', 429);

  const at = now(), month = Utilities.formatDate(new Date(), 'Asia/Colombo', 'yyMM');
  const sequence = dhOwnerNextNumber_('OL-' + month + '-', rows.map(r => r[col('Reference')]));
  const reference = 'OL-' + month + '-' + ('000' + sequence).slice(-4);
  const key = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
  const expires = live ? dhOwnerAddMonth_(Date.now()).toISOString() : '';
  const record = {
    'Date': at, 'Reference': reference, 'Status': live ? 'published' : 'pending review', 'Owner Name': o.name, 'Email': o.email, 'Phone': "'" + o.phone,
    'Preferred Contact': o.preferredContact, 'Purpose': pub.purpose, 'Category': pub.category, 'Title': pub.title, 'Price': pub.price,
    'Currency': pub.currency, 'Price Period': dhOwnerPricePeriod_(pub), 'District': priv.district, 'City': priv.city, 'Street': priv.street,
    'Building': priv.building, 'Unit': priv.unit ? "'" + priv.unit : '', 'Photo Count': pub.photos.length, 'Public Listing': JSON.stringify(pub),
    'Draft ID': draftId, 'Review Key': key, 'Telegram Sent': '', 'Owner Email Sent': '', 'Decided At': live ? at : '', 'Published At': live ? at : '',
    'Expires At': expires, 'Reminders Sent': '', 'Notes': live ? at + ' published by the agent (not checked)' : '', 'Listed By': agent ? 'agent' : 'owner', 'Agent ID': agent ? agent.id : '',
    'Self Published': live ? 'yes' : '',
  };
  s.appendRow(DH_OWNER_COLUMNS.map(k => safeCell(record[k])));
  const row = s.getLastRow();
  const mark = (column, value) => { try { s.getRange(row, col(column) + 1).setValue(value); } catch (e) { log(reference, 'OWNER_MARK_FAILED'); } };
  mark('Telegram Sent', dhOwnerReviewAlert_(reference, key, o, priv, pub, agent, live));
  mark('Owner Email Sent', dhOwnerEmail_(o, reference, live ? 'agent_live' : agent ? 'agent_received' : 'received', pub, live ? dhOwnerDateText_(expires) : undefined));
  return live ? { httpStatus: 200, status: 'published', duplicate: false, reference } : { httpStatus: 200, status: 'received', duplicate: false, reference };
}

/** self: the listing's Self Published value; looked up when not given. */
function dhOwnerButtons_(reference, key, status, self) {
  const b = (text, op) => ({ text, callback_data: 'O|' + reference + '|' + key + '|' + op });
  if (status === 'pending review' || status === 'changes requested')
    return { inline_keyboard: [[b('✅ Verified – publish', 'p')], [b('✏️ Ask for changes', 'c'), b('❌ Reject', 'r')]] };
  if (status === 'published' && self === undefined) {
    const r = dhOwnerRows_(dhOwnerSheet_()).find(x => x[dhOwnerCol_('Reference')] === reference);
    self = r ? r[dhOwnerCol_('Self Published')] : '';
  }
  if (status === 'published' && self)
    return { inline_keyboard: [[b(self === 'check requested' ? '🔎 Live · verification requested' : '🟡 Live · published by the agent', 's')], [b('✅ Verified property – mark it', 'v')],
      [b('🚫 Hide', 'h'), b('🏁 Mark rented / sold', 'x')]] };
  const label = { published: '✅ Published', rejected: '❌ Rejected', expired: '⌛ Expired', withdrawn: '🏁 Closed', hidden: '🚫 Hidden by DwellHunt' }[status] || status;
  const rows = [[b(label, 's')]];
  if (status === 'published') rows.push([b('🔁 Renew 1 month', 'n'), b('🏁 Mark rented / sold', 'x')]);
  if (status === 'expired') rows.push([b('🔁 Renew 1 month', 'n')]);
  if (status === 'hidden') rows.push([b('♻️ Restore listing', 'u')]);
  return { inline_keyboard: rows };
}

function dhOwnerReviewAlert_(reference, key, o, priv, pub, agent, live) {
  if (dhTelegramDisabled_()) { log(reference, 'DEV_OWNER_TELEGRAM_SKIPPED'); return 'skipped'; }
  try {
    const h = dhLeadHtml_;
    const where = [pub.location.city, pub.location.district].filter(Boolean).join(', ');
    const privateWhere = [priv.street, priv.building, priv.unit].filter(Boolean).join(', ');
    const lines = [
      (agent ? '🧑‍💼 <b>NEW AGENT LISTING' + (live ? ' · LIVE, NOT CHECKED' : '') + '</b> · ' + h(reference) + '\n' + h(agent.agency) + ' · agent ' + h(agent.id) : '🏠 <b>NEW OWNER LISTING</b> · ' + h(reference)), '',
      (pub.purpose === 'buy' ? 'Sale' : pub.rentalType === 'short-stay' ? 'Short stay' : 'Rent') + ' · ' + h(DH_OWNER_CATEGORY_LABELS[pub.category]) + ' · <b>' + h(dhOwnerPriceText_(pub)) + '</b>',
      '<b>' + h(pub.title) + '</b>',
      '📍 ' + h(where) + (privateWhere ? '\n🔒 Private address: ' + h(privateWhere) : ''), '',
      '👤 ' + h(o.name), '📱 ' + h(o.phone) + dhLeadWhatsApp_(o.phone), '✉️ ' + h(o.email),
      'Prefers: ' + ({ whatsapp: 'WhatsApp', phone: 'Phone call', email: 'Email' })[o.preferredContact], '',
      '📷 ' + pub.photos.length + ' photo' + (pub.photos.length === 1 ? '' : 's') + ' · <a href="' + h(pub.photos[0].url) + '">cover photo</a>',
      pub.videoViewing ? '🎥 Video viewings first (the owner hosts the call)' : '', '',
      live ? '👉 Published straight away by a verified agent, without the Verified property mark. Hide it if it breaks the rules; once you have confirmed it, press Verified property.'
        : agent ? '👉 Verified agent. Before publishing, confirm they are authorised to advertise this property (owner’s consent or listing agreement).'
        : '👉 Verify before publishing: call or WhatsApp the owner, and ask for one proof of ownership (utility bill, deed page or rates notice) by WhatsApp.',
    ];
    tg('sendMessage', { chat_id: dhLeadChat_(), text: lines.join('\n').slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: dhOwnerButtons_(reference, key, live ? 'published' : 'pending review', live ? 'yes' : '') });
    return now();
  } catch (e) { log(reference, 'OWNER_TELEGRAM_FAILED'); return 'failed'; }
}

function dhOwnerEmail_(o, reference, kind, pub, extra, link) {
  if (DH_VIEWING_CONTEXT_ !== 'production' && dhIsDevelopment_() && o.email !== cfg('DEV_TEST_EMAIL', '').toLowerCase()) { log(reference, 'DEV_OWNER_EMAIL_SKIPPED'); return 'skipped'; }
  const site = cfg('WEBSITE_URL').replace(/\/$/, '');
  const copy = {
    received: ['We received your listing ' + reference, 'Thank you for listing “' + pub.title + '” with DwellHunt. Your reference number is ' + reference + '.\n\nWhat happens next:\n1. Within 1 working day our team will call or WhatsApp you to verify the listing.\n2. We will ask you to share one proof of ownership, such as a utility bill, a deed page or a rates notice, by WhatsApp.\n3. Once verified, your listing goes live for 1 month. We will remind you before it ends.\n\nYour phone number and email are never shown on the website. Enquiries come to DwellHunt first, and we pass genuine ones to you.'],
    agent_received: ['We received your listing ' + reference, 'Thank you for sending “' + pub.title + '” to DwellHunt. Your reference number is ' + reference + '.\n\nOur team will review it, usually within 1 working day, and may contact you to confirm you are authorised to advertise it. You can follow its status on your agent dashboard: ' + site + '/#agents\n\nOnce approved, it goes live for 1 month. Buyer enquiries are emailed to you.'],
    agent_published: ['Your listing ' + reference + ' is now live', 'Good news: “' + pub.title + '” is approved and now live on DwellHunt until ' + (extra || '') + '.\n\nView it here: ' + site + '/#owner-listing=' + encodeURIComponent(reference) + '\n\nBuyers can send an enquiry from the listing. Each one is checked by DwellHunt and emailed to you. You can follow all your listings on your agent dashboard: ' + site + '/#agents'],
    agent_live: ['Your listing ' + reference + ' is now live', 'Your listing “' + pub.title + '” is now live on DwellHunt until ' + (extra || '') + '.\n\nView it here: ' + site + '/#owner-listing=' + encodeURIComponent(reference) +
      '\n\nIt shows your DwellHunt Verified agent badge. To make it a “Verified property”, press “Request verification” in your dashboard: ' + site + '/#agents' +
      '\n\nBuyer enquiries are emailed to you. DwellHunt may hide a listing that breaks the rules.'],
    agent_checked: ['Your listing ' + reference + ' is now a Verified property', 'Good news: DwellHunt verified “' + pub.title + '”, and it now shows the “Verified property” mark.\n\nView it here: ' + site + '/#owner-listing=' + encodeURIComponent(reference)],
    published: ['Your listing ' + reference + ' is now live', 'Good news: “' + pub.title + '” is verified and now live on DwellHunt until ' + (extra || '') + '.\n\nView it here: ' + site + '/#owner-listing=' + encodeURIComponent(reference) + '\n\nEnquiries and viewing requests come to DwellHunt first. We check them and pass genuine ones to you.'],
    changes: ['Your listing ' + reference + ' needs a few changes', 'Thank you for listing “' + pub.title + '”. Before it can go live, a few details need updating. Our team will contact you shortly to explain what is needed.'],
    rejected: ['About your listing ' + reference, 'Thank you for listing “' + pub.title + '” with DwellHunt. Unfortunately we are unable to publish this listing. If you think this is a mistake, please reply to this email or message us on WhatsApp.'],
    reminder: ['Your listing ' + reference + ' ends on ' + (extra || ''), 'Your DwellHunt listing “' + pub.title + '” ends on ' + (extra || '') + '. To keep it live for another month, simply reply to this email or message us on WhatsApp. If it is already rented or sold, let us know and we will close it.'],
    expired: ['Your listing ' + reference + ' has ended', 'Your DwellHunt listing “' + pub.title + '” has ended and is no longer shown. To list it again, reply to this email or message us on WhatsApp.'],
  }[kind];
  // Every email about a live (or just ended) listing says how to get updates on Telegram (OwnerTelegram.gs).
  const telegram = ['published', 'agent_published', 'agent_live', 'reminder', 'expired', 'changes', 'rejected'].indexOf(kind) >= 0 && typeof dhListingTelegramLine_ === 'function'
    ? dhListingTelegramLine_(reference, link) : '';
  if (telegram) copy[1] += '\n\n' + telegram;
  try {
    const body = 'Hi ' + o.name + ',\n\n' + copy[1] + '\n\nDwellHunt';
    const html = '<p>Hi ' + esc(o.name) + ',</p>' + copy[1].split('\n\n').map(part => '<p>' + esc(part).replace(/\n/g, '<br>') + '</p>').join('') + '<p>DwellHunt</p>';
    MailApp.sendEmail({ to: o.email, subject: copy[0], body, htmlBody: html, name: 'DwellHunt' });
    return now();
  } catch (e) { log(reference, 'OWNER_EMAIL_FAILED'); return 'failed'; }
}

function dhOwnerAddMonth_(fromMs) {
  const start = new Date(fromMs), end = new Date(fromMs);
  end.setMonth(end.getMonth() + 1);
  if (end.getDate() !== start.getDate()) end.setDate(0); // month-end clamp, e.g. 31 Jan -> 28/29 Feb
  return end;
}
function dhOwnerDateText_(iso) { try { return Utilities.formatDate(new Date(iso), 'Asia/Colombo', 'd MMM yyyy'); } catch (e) { return iso; } }

/** Review buttons on the admin alert: p publish, c ask for changes, r reject, n renew, x close (rented/sold), s status,
 * h hide after a report, u restore a hidden listing, k keep a reported listing live (no change). */
function dhOwnerAction_(q) {
  const parts = String(q.data || '').split('|'), key = parts[2], op = parts[3];
  const asked = parts[1];
  const chat = String(dhLeadChat_()), fromChat = q.message && q.message.chat ? String(q.message.chat.id) : '';
  if (fromChat !== chat || (Number(chat) > 0 && String(q.from && q.from.id) !== chat)) fail('UNAUTHORIZED_AGENT', 403);
  const s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s);
  const index = rows.findIndex(r => r[col('Reference')] === asked);
  if (index < 0 || !rows[index][col('Review Key')] || !equal(key, rows[index][col('Review Key')])) {
    // A listing that was given a number already in use (after a permanent deletion) sits below the older one. Its own
    // review key proves which row the button belongs to; it gets a fresh number, then the button works as usual.
    const dup = index < 0 ? -1 : rows.findIndex((r, i) => i > index && r[col('Reference')] === asked && r[col('Review Key')] &&
      equal(key, r[col('Review Key')]) && ['pending review', 'changes requested'].indexOf(r[col('Status')]) >= 0);
    if (dup < 0) fail('UNAUTHORIZED_AGENT', 403);
    const prefix = asked.slice(0, 8), fresh = prefix + ('000' + dhOwnerNextNumber_(prefix, rows.map(r => r[col('Reference')]))).slice(-4);
    s.getRange(dup + 2, col('Reference') + 1).setValue(fresh);
    s.getRange(dup + 2, col('Notes') + 1).setValue((rows[dup][col('Notes')] ? rows[dup][col('Notes')] + '\n' : '') + now() + ' renumbered from ' + asked);
    log(fresh, 'LISTING_RENUMBERED');
    dhAdminSend_('🔢 The listing <b>' + dhLeadHtml_(rows[dup][col('Title')]) + '</b> shared the number ' + dhLeadHtml_(asked) + ' with an older one. Its number is now <b>' + dhLeadHtml_(fresh) + '</b>.');
    return dhOwnerActionRun_(q, fresh, key, op, fromChat, rows[dup][col('Status')]);
  }
  return dhOwnerActionRun_(q, asked, key, op, fromChat, rows[index][col('Status')]);
}
function dhOwnerActionRun_(q, reference, key, op, fromChat, current) {
  if (op === 's') { ack(q, 'Status: ' + current); return { ignored: true }; }
  if (op === 'd') { // decline an owner's renewal request: nothing changes, the listing ends on its date
    try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '❌ Renewal declined', callback_data: 'O|' + reference + '|' + key + '|s' }]] } }); }
    catch (e) { log(reference, 'OWNER_BUTTON_UPDATE_FAILED'); }
    dhOwnerNote_(reference, 'renewal declined');
    const row = dhOwnerRows_(dhOwnerSheet_()).find(r => r[dhOwnerCol_('Reference')] === reference);
    const title = row ? row[dhOwnerCol_('Title')] : reference;
    dhOwnerNotify_(reference, 'DwellHunt could not renew your listing <b>' + dhLeadHtml_(title || reference) + '</b> this time. It ends on its current date. We will contact you if we need anything.');
    ack(q, 'Renewal declined.'); return { status: 'owner_renewal_declined' };
  }
  if (op === 'k') {
    try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [[{ text: '👍 Kept live', callback_data: 'O|' + reference + '|' + key + '|s' }]] } }); }
    catch (e) { log(reference, 'OWNER_BUTTON_UPDATE_FAILED'); }
    ack(q, 'Kept live.'); return { ignored: true };
  }
  const result = dhOwnerApply_(reference, op, 'admin');
  if (result.ignored) { ack(q, 'Already ' + result.status + '.'); return { ignored: true }; }
  try { tg('editMessageReplyMarkup', { chat_id: fromChat, message_id: q.message.message_id, reply_markup: dhOwnerButtons_(reference, key, result.status, result.self) }); }
  catch (e) { log(reference, 'OWNER_BUTTON_UPDATE_FAILED'); }
  ack(q, op === 'v' ? 'Marked as a Verified property' : 'Saved: ' + result.status);
  return { status: 'owner_' + result.status.replace(/ /g, '_') };
}

/** Adds a dated line to the listing's Notes column. */
function dhOwnerNote_(reference, text) {
  const s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s);
  const index = rows.findIndex(r => r[col('Reference')] === reference);
  if (index < 0) return;
  const old = rows[index][col('Notes')];
  s.getRange(index + 2, col('Notes') + 1).setValue((old ? old + '\n' : '') + now() + ' ' + text);
}
/** Applies one status change. by = 'admin' (review buttons) or 'owner' (the owner's own Telegram buttons: renew, close). */
function dhOwnerApply_(reference, op, by) {
  const s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s);
  const index = rows.findIndex(r => r[col('Reference')] === reference);
  if (index < 0) fail('NOT_FOUND', 404);
  const r = rows[index], row = index + 2, current = r[col('Status')];
  const o = { name: r[col('Owner Name')], email: r[col('Email')] };
  let pub = {};
  try { pub = JSON.parse(r[col('Public Listing')]); } catch (e) { pub = { title: r[col('Title')] }; }
  const allowed = (by === 'owner' || by === 'dashboard' ? { n: ['published', 'expired'], x: ['published', 'expired'] }
    : { p: ['pending review', 'changes requested'], c: ['pending review'], r: ['pending review', 'changes requested'], n: ['published', 'expired'], x: ['published'],
        h: ['published'], u: ['hidden'], v: ['published'] })[op];
  if (!allowed) fail('INVALID_AGENT_ACTION', 400);
  if (allowed.indexOf(current) < 0) return { ignored: true, status: current, pub };
  let self = r[col('Self Published')] || '';
  if (op === 'v' && !self) return { ignored: true, status: 'a Verified property', pub };
  const set = (column, value) => s.getRange(row, col(column) + 1).setValue(value);
  const at = now();
  let status = current, email = '', expires = '', link = '';
  if (op === 'p' || op === 'n') {
    const base = op === 'n' && current === 'published' && Date.parse(r[col('Expires At')]) > Date.now() ? Date.parse(r[col('Expires At')]) : Date.now();
    expires = dhOwnerAddMonth_(base).toISOString();
    status = 'published'; set('Status', status); set('Expires At', expires); set('Reminders Sent', '');
    const agentListing = r[col('Listed By')] === 'agent';
    if (op === 'p') { set('Published At', at); set('Decided At', at); if (!agentListing) { try { link = dhOwnerConnectLink_(reference); } catch (e) { log(reference, 'OWNER_LINK_FAILED'); } } }
    if (by === 'admin') email = dhOwnerEmail_(o, reference, agentListing ? 'agent_published' : 'published', pub, dhOwnerDateText_(expires), link);
  } else if (op === 'c') { status = 'changes requested'; set('Status', status); set('Decided At', at); email = dhOwnerEmail_(o, reference, 'changes', pub); }
  else if (op === 'r') { status = 'rejected'; set('Status', status); set('Decided At', at); email = dhOwnerEmail_(o, reference, 'rejected', pub); }
  else if (op === 'x') { status = 'withdrawn'; set('Status', status); set('Decided At', at); }
  else if (op === 'h') { status = 'hidden'; set('Status', status); set('Decided At', at); }
  else if (op === 'u') { status = 'published'; set('Status', status); set('Decided At', at); }
  else if (op === 'v') { self = ''; set('Self Published', ''); set('Decided At', at); email = dhOwnerEmail_(o, reference, 'agent_checked', pub); }
  set('Notes', (r[col('Notes')] ? r[col('Notes')] + '\n' : '') + at + ' ' + (op === 'v' ? 'verified property' : status) + (by === 'owner' ? ' (by owner on Telegram)' : by === 'dashboard' ? ' (by the agent on the dashboard)' : '') +
    (email && email !== 'skipped' && email !== 'failed' ? ' (owner emailed)' : email === 'failed' ? ' (owner email FAILED)' : ''));
  // Keep a connected owner informed of the team's decisions; owner-initiated changes are confirmed by the caller.
  if (by === 'admin' && op === 'n') dhOwnerNotify_(reference, '🔁 Your listing <b>' + dhLeadHtml_(pub.title || reference) + '</b> was renewed. It stays live until ' + dhLeadHtml_(dhOwnerDateText_(expires)) + '.');
  if (by === 'admin' && op === 'x') dhOwnerNotify_(reference, '🏁 Your listing <b>' + dhLeadHtml_(pub.title || reference) + '</b> is now closed and no longer shown. Thank you for using DwellHunt.');
  // Agents connected to the Agents bot also hear the review decision there (owners get the email and connect link).
  if (by === 'admin' && r[col('Listed By')] === 'agent' && (op === 'p' || op === 'c' || op === 'r')) {
    const t = '<b>' + dhLeadHtml_(pub.title || reference) + '</b> (' + dhLeadHtml_(reference) + ')';
    dhOwnerNotify_(reference, op === 'p' ? '✅ Your listing ' + t + ' is approved and live until ' + dhLeadHtml_(dhOwnerDateText_(expires)) + '.'
      : op === 'c' ? '✏️ DwellHunt asked for changes to ' + t + '. The email we sent explains what to change; then send it again from your dashboard.'
      : '❌ Your listing ' + t + ' was not approved. The email we sent explains why.');
  }
  if (link) dhOwnerAdminNote_(reference, r[col('Review Key')], '🔗 <b>Owner Telegram link</b> · ' + dhLeadHtml_(reference) +
    '\nEmailed to the owner. You can also send it by WhatsApp:\n' + dhLeadHtml_(link) + '\nIt works once and expires in 7 days. /link ' + dhLeadHtml_(reference) + ' makes a new one.', status);
  return { status, pub, expires, self };
}

/** A listing saved while its agent's agency read "No" is shown under the agent's own name; the saved listing is not changed. */
function dhAgentListingContact_(pub, agentId) {
  try {
    const name = (pub.contact || {}).displayName;
    if (dhAgencyOrName_(name, '') !== '') return {};
    const agent = dhAgentRows_(dhAgentSheet_(), DH_AGENT_COLUMNS).find(x => x[dhAgentCol_('Agent ID')] === agentId);
    return { contact: { via: 'DwellHunt', displayName: (agent && agent[dhAgentCol_('Name')]) || 'DwellHunt agent' } };
  } catch (e) { return {}; }
}
/** What a buyer needs to reach each approved agent, by agent ID: sent with the listings so Call and WhatsApp show at once.
 * The numbers are there only when the agent shows them. Each sheet is read once; a problem here never hides listings. */
function dhAgentContacts_(ids) {
  const out = {};
  if (!ids.length) return out;
  try {
    const profiles = {};
    dhAgentRows_(dhProfileSheet_(), DH_PROFILE_COLUMNS).forEach(r => { profiles[r[0]] = dhProfileFrom_(r); });
    dhAgentRows_(dhAgentSheet_(), DH_AGENT_COLUMNS).forEach(r => {
      const id = r[dhAgentCol_('Agent ID')];
      if (ids.indexOf(id) < 0 || r[dhAgentCol_('Status')] !== 'approved') return;
      const a = dhAgentProfile_(r), p = profiles[id] || {}, whatsapp = p.showWhatsApp ? String(a.phone).replace(/\D/g, '') : '';
      out[id] = { id, name: a.name, agency: a.agency, logo: p.logo || '', videoViewings: p.videoViewings === true, ...(whatsapp ? { whatsapp, phone: p.callPhone || whatsapp } : {}) };
    });
  } catch (e) { log('', 'AGENT_CONTACTS_FAILED'); }
  return out;
}
/** Published, unexpired listings for the website. Only the sanitised public JSON leaves this function. */
function dhOwnerListingsPublic_(plain) { // plain: without the agents' contact details, for the agent pages
  const rows = dhOwnerRows_(dhOwnerSheet_()), col = dhOwnerCol_, nowMs = Date.now();
  const listings = rows.filter(r => r[col('Status')] === 'published' && Date.parse(r[col('Expires At')]) > nowMs).map(r => {
    let pub = null;
    try { pub = JSON.parse(r[col('Public Listing')]); } catch (e) { pub = null; }
    // agentId links an agent's listing to their public profile (it is an opaque ID, not contact details).
    return pub && { ...pub, ...(r[col('Agent ID')] ? dhAgentListingContact_(pub, r[col('Agent ID')]) : {}), reference: r[col('Reference')], publishedAt: r[col('Published At')], expiresAt: r[col('Expires At')],
      // checked: DwellHunt verified this listing itself (a Verified property). An agent's self-published listing is shown as a plain listing.
      checked: !r[col('Self Published')], verified: !r[col('Self Published')],
      // Every private owner's listing, including ones published before video viewings were for all, is viewed by video first.
      ...(r[col('Agent ID')] ? { agentId: r[col('Agent ID')] } : { videoViewing: true }) };
  }).filter(Boolean);
  if (!plain) {
    const contacts = dhAgentContacts_(listings.map(l => l.agentId).filter(Boolean));
    listings.forEach(l => { if (contacts[l.agentId]) l.agentContact = contacts[l.agentId]; });
  }
  // The running split test, if any (Experiments.gs). Without it every visitor sees the normal form.
  const experiment = !plain && typeof dhExperimentNow_ === 'function' ? dhExperimentNow_() : null;
  return { httpStatus: 200, listings, ...(experiment ? { experiment } : {}) };
}

/** Daily: reminders 7 and 2 days before expiry (owner email + admin Telegram with Renew), then expiry. */
function dhOwnerMaintenance_() {
  const s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s), nowMs = Date.now();
  let processed = 0;
  rows.forEach((r, i) => {
    if (r[col('Status')] !== 'published') return;
    const expires = Date.parse(r[col('Expires At')]);
    if (!Number.isFinite(expires)) return;
    const row = i + 2, reference = r[col('Reference')], o = { name: r[col('Owner Name')], email: r[col('Email')] };
    let pub = {}; try { pub = JSON.parse(r[col('Public Listing')]); } catch (e) { pub = { title: r[col('Title')] }; }
    const sent = String(r[col('Reminders Sent')] || '');
    if (expires <= nowMs) {
      s.getRange(row, col('Status') + 1).setValue('expired');
      dhOwnerEmail_(o, reference, 'expired', pub);
      dhOwnerNotify_(reference, '⌛ Your listing <b>' + dhLeadHtml_(pub.title || reference) + '</b> has ended and is no longer shown. Tap Renew to put it back for another month.', dhOwnerOwnerButtons_(reference, 'expired'));
      dhOwnerAdminNote_(reference, r[col('Review Key')], '⌛ <b>Listing ended</b> · ' + dhLeadHtml_(reference) + '\n' + dhLeadHtml_(pub.title || ''), 'expired');
      processed++; return;
    }
    const days = (expires - nowMs) / 86400000;
    const due = days <= 2 ? '2d' : days <= 7 ? '7d' : '';
    if (due && sent.indexOf(due) < 0) {
      dhOwnerEmail_(o, reference, 'reminder', pub, dhOwnerDateText_(r[col('Expires At')]));
      dhOwnerNotify_(reference, '⏰ Your listing <b>' + dhLeadHtml_(pub.title || reference) + '</b> ends on ' + dhLeadHtml_(dhOwnerDateText_(r[col('Expires At')])) + '. Still available? Tap Renew to keep it live for another month.', dhOwnerOwnerButtons_(reference, 'published'));
      dhOwnerAdminNote_(reference, r[col('Review Key')], '⏰ <b>Listing ends ' + dhLeadHtml_(dhOwnerDateText_(r[col('Expires At')])) + '</b> · ' + dhLeadHtml_(reference) + '\n' + dhLeadHtml_(pub.title || '') + '\nThe owner has been emailed. Renew if they want another month.', 'published');
      s.getRange(row, col('Reminders Sent') + 1).setValue(sent ? sent + ',' + due : due);
      processed++;
    }
  });
  return processed;
}
function dhOwnerAdminNote_(reference, key, text, status) {
  if (dhTelegramDisabled_()) return;
  try { tg('sendMessage', { chat_id: dhLeadChat_(), text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: dhOwnerButtons_(reference, key, status) }); }
  catch (e) { log(reference, 'OWNER_TELEGRAM_FAILED'); }
}
