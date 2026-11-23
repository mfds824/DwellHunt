/* Admin bot: /deletelisting OL-2611-0001 [confirm] permanently deletes a listing.
 * Without "confirm" it only shows what would be deleted. With it, it deletes the listing's row (so it leaves the website
 * at the next feed refresh), its Owners-bot connection and its weekly video viewing times. Past enquiries stay in the
 * leads sheet as history; uploaded photos stay in Cloudinary but nothing links to them any more. */
function dhDeleteListingCommand_(text) {
  const h = dhLeadHtml_, m = /^\/deletelisting(?:@\w+)?\s+(OL-\d{4}-\d{4})(\s+confirm)?\s*$/i.exec(text);
  if (!m) { dhAdminSend_('⚠️ Use /deletelisting OL-2611-0001 to check, then /deletelisting OL-2611-0001 confirm to delete it permanently.'); return { status: 'admin_missing_text' }; }
  const reference = m[1].toUpperCase(), s = dhOwnerSheet_(), col = dhOwnerCol_;
  const rows = dhOwnerRows_(s), index = rows.findIndex(r => r[col('Reference')] === reference);
  if (index < 0) { dhAdminSend_('⚠️ ' + h(reference) + ' was not found.'); return { status: 'admin_not_found' }; }
  const r = rows[index], title = r[col('Title')] || reference, by = r[col('Agent ID')] ? 'agent ' + r[col('Agent ID')] : 'owner';
  if (!m[2]) {
    dhAdminSend_(['🗑 <b>Delete ' + h(reference) + ' permanently?</b>', h(title) + ' · ' + h(r[col('Status')]) + ' · listed by ' + h(by), '',
      'This takes it off the website and deletes its record, its Owners-bot connection and its video viewing times. It cannot be undone.', '',
      'To go ahead, send: /deletelisting ' + h(reference) + ' confirm'].join('\n'));
    return { status: 'admin_delete_asked' };
  }
  s.deleteRow(index + 2);
  // Rows are removed from the bottom up so the row numbers above stay valid.
  const removeFrom = (sh, refIndex, readRows) => {
    const list = readRows(sh); let n = 0;
    for (let i = list.length - 1; i >= 0; i--) if (list[i][refIndex] === reference) { sh.deleteRow(i + 2); n++; }
    return n;
  };
  let connections = 0, weeks = 0;
  try { connections = removeFrom(dhOwnerTgSheet_(), dhOwnerTgCol_('Reference'), dhOwnerTgRows_); } catch (e) { log(reference, 'DELETE_TELEGRAM_FAILED'); }
  try { if (typeof dhAvailSheet_ === 'function') weeks = removeFrom(dhAvailSheet_(), dhAvailCol_('Reference'), dhAvailRows_); } catch (e) { log(reference, 'DELETE_TIMES_FAILED'); }
  log(reference, 'LISTING_DELETED');
  dhAdminSend_('🗑 <b>Deleted ' + h(reference) + '</b> · ' + h(title) + '\nIt leaves the website within about 2 minutes. Also removed: ' + connections +
    ' Telegram connection' + (connections === 1 ? '' : 's') + ' and ' + weeks + ' week' + (weeks === 1 ? '' : 's') + ' of viewing times. Past enquiries stay in the leads sheet.');
  return { status: 'admin_listing_deleted' };
}
