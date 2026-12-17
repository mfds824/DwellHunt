/* The location line buyers read: "project or street, area". Colombo's district is left out because the area says it
 * ("Colombo 05", "Nugegoda"); elsewhere it stays ("Peradeniya, Kandy"). full = the listing page, which shows both the
 * project and the street. */
/** Project names are typed by the lister: give each all-lower-case word a capital ("rex residencies" → "Rex Residencies").
 * Words that already have a capital are left as typed, and short joining words stay small. */
export function projectName(name) {
  return String(name || '').trim().replace(/\S+/g, (word, at) => word !== word.toLowerCase() || (at > 0 && /^(of|at|the|and|on|in|by)$/.test(word))
    ? word : word.replace(/\p{L}/u, letter => letter.toUpperCase()));
}
export function placeLine(location, full = false) {
  const { address = '', city = '', district = '' } = location || {};
  const building = projectName(location && location.building);
  const showDistrict = district && (!city || (district !== 'Colombo' && !String(city).toLowerCase().includes(String(district).toLowerCase())));
  return [...(full ? [building, address] : [building || address]), city, showDistrict ? district : ''].filter(Boolean).join(', ');
}
