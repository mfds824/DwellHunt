/* The location line buyers read: "project or street, area". Colombo's district is left out because the area says it
 * ("Colombo 05", "Nugegoda"); elsewhere it stays ("Peradeniya, Kandy"). full = the listing page, which shows both the
 * project and the street. */
export function placeLine(location, full = false) {
  const { building = '', address = '', city = '', district = '' } = location || {};
  const showDistrict = district && (!city || (district !== 'Colombo' && !String(city).toLowerCase().includes(String(district).toLowerCase())));
  return [...(full ? [building, address] : [building || address]), city, showDistrict ? district : ''].filter(Boolean).join(', ');
}
