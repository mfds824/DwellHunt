/* DwellHunt "Report this listing" (website listing page -> Worker human check -> gateway action listing_report).
 * Reports are anonymous: no reporter name, email or phone is collected. Each report is stored in its own sheet and the
 * DwellHunt admin gets a Telegram alert with Hide / Keep buttons (O|reference|reviewKey|h and O|...|k in OwnerListings.gs).
 * Limits: 5 reports per listing per day reach Telegram; more are stored but not alerted, so one person cannot flood the chat. */
var DH_REPORT_SHEET = 'DwellHunt_Listing_Reports';
var DH_REPORT_COLUMNS = ['Date', 'Report ID', 'Reference', 'Reason', 'Note', 'Listing Status', 'Telegram Sent'];
var DH_REPORT_REASONS = {
  unavailable: 'Already rented or sold', price: 'Wrong price', photos: 'Photos are not of this property',
  fake: 'Looks fake or a scam', details: 'Wrong details or location', other: 'Something else',
};
var DH_REPORT_ALERTS_PER_DAY = 5;

function dhReportSheet_() { return sheet(DH_REPORT_SHEET, DH_REPORT_COLUMNS); }

function dhListingReport_(p) {
  const reference = clean(p.reference, 20), reason = clean(p.reason, 20);
  const invalid = [];
  if (!/^OL-\d{4}-\d{4}$/.test(reference)) invalid.push('reference');
  if (!Object.prototype.hasOwnProperty.call(DH_REPORT_REASONS, reason)) invalid.push('reason');
  const note = clean(String(p.note == null ? '' : p.note).replace(/[\u0000-\u001f\u007f<>]/g, ' '), 500);
  if (reason === 'other' && !note) invalid.push('note');
  if (invalid.length) fail('INVALID_REQUEST', 422, invalid);

  const s = dhOwnerSheet_(), col = dhOwnerCol_, rows = dhOwnerRows_(s);
  const listing = rows.find(r => r[col('Reference')] === reference);
  // Only live listings can be reported; anything else looks the same to the caller so references cannot be probed.
  if (!listing || listing[col('Status')] !== 'published') fail('NOT_FOUND', 404);

  const reports = dhReportSheet_();
  const dayAgo = Date.now() - 86400000;
  const recent = reports.getLastRow() > 1 ? reports.getRange(2, 1, reports.getLastRow() - 1, DH_REPORT_COLUMNS.length).getDisplayValues()
    .filter(r => r[2] === reference && Date.parse(r[0]) > dayAgo).length : 0;
  const id = 'RP-' + Utilities.getUuid().replace(/-/g, '').slice(0, 10);
  const at = now();
  reports.appendRow([at, id, reference, DH_REPORT_REASONS[reason], note, 'published', ''].map(safeCell));
  const row = reports.getLastRow();
  let sent = 'limit';
  if (recent < DH_REPORT_ALERTS_PER_DAY) sent = dhReportAlert_(reference, listing[col('Review Key')], listing, reason, note, recent + 1);
  try { reports.getRange(row, DH_REPORT_COLUMNS.indexOf('Telegram Sent') + 1).setValue(sent); } catch (e) { log(reference, 'REPORT_MARK_FAILED'); }
  return { httpStatus: 200, status: 'received' };
}

function dhReportAlert_(reference, key, listing, reason, note, count) {
  if (dhTelegramDisabled_()) { log(reference, 'DEV_REPORT_TELEGRAM_SKIPPED'); return 'skipped'; }
  try {
    const h = dhLeadHtml_, col = dhOwnerCol_;
    const site = cfg('WEBSITE_URL', '').replace(/\/$/, '');
    const lines = [
      '🚩 <b>LISTING REPORTED</b> · ' + h(reference) + (count > 1 ? ' · report ' + count + ' today' : ''), '',
      '<b>' + h(listing[col('Title')]) + '</b>',
      'Listed by: ' + h(listing[col('Listed By')] === 'agent' ? 'agent ' + listing[col('Agent ID')] : listing[col('Owner Name')]), '',
      'Reason: <b>' + h(DH_REPORT_REASONS[reason]) + '</b>',
      note ? 'Note: ' + h(note) : '',
      site ? '\n<a href="' + h(site + '/#owner-listing=' + encodeURIComponent(reference)) + '">Open the listing</a>' : '', '',
      '👉 Check with the lister. Hide takes it off the website straight away; you can restore it later.',
    ].filter(line => line !== '');
    const b = (text, op) => ({ text, callback_data: 'O|' + reference + '|' + key + '|' + op });
    tg('sendMessage', { chat_id: dhLeadChat_(), text: lines.join('\n').slice(0, 4000), parse_mode: 'HTML', disable_web_page_preview: true,
      reply_markup: { inline_keyboard: [[b('🚫 Hide listing', 'h'), b('👍 Keep live', 'k')]] } });
    return now();
  } catch (e) { log(reference, 'REPORT_TELEGRAM_FAILED'); return 'failed'; }
}
