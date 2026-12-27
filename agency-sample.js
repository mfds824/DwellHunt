/* The sample agency page, opened at "#agency=sample": what DwellHunt shows an agency before it joins.
 * Everything here is made up and stays in this file. It is never sent to DwellHunt, never in the search and never beside real homes.
 * Agents have initials, not faces, so no real person is shown as an agent. Each photo is used once. Photos: Unsplash. */
const hours = n => new Date(Date.now() + n * 3600000).toISOString();
const pic = id => 'https://images.unsplash.com/photo-' + id;

export function sampleAgency() {
  const name = 'Your Agency Name';
  const home = (n, agent, title, city, category, purpose, price, bedrooms, bathrooms, floorArea, photo) => ({ reference: 'sample-' + n, title, purpose, price, currency: 'LKR', billingPeriod: 'month', category, bedrooms, bathrooms, floorArea, floorUnit: 'sqft',
    location: { city, district: 'Colombo' }, photos: [{ url: pic(photo) }], agentId: 'sample-' + agent, publishedAt: hours(-30 * n) });
  const listings = [
    home(1, 1, 'Garden View Apartment', 'Colombo 07', 'apartment', 'buy', 95000000, 3, 2, 1650, '1757924461488-ef9ad0670978'),
    home(2, 3, 'House with a Pool', 'Battaramulla', 'house', 'buy', 180000000, 4, 3, 3200, '1707190205530-ca42118cb43f'),
    home(3, 2, 'Quiet City Apartment', 'Rajagiriya', 'apartment', 'rent', 220000, 2, 2, 1100, '1768144092684-c1a5dd6c7aad'),
    home(4, 1, 'Family Apartment', 'Colombo 05', 'apartment', 'rent', 350000, 3, 3, 1900, '1758448755952-42b404bc6f39'),
    home(5, 2, 'Bright Apartment near the Park', 'Colombo 05', 'apartment', 'rent', 280000, 2, 2, 1250, '1713832139688-79676097edde'),
    home(6, 3, 'White House with a Terrace', 'Nugegoda', 'house', 'buy', 145000000, 4, 3, 2900, '1580587771525-78b9dba3b914')];
  const item = (id, agent, topic, n, ago, photo, caption) => { const l = listings[n - 1]; return { id, agentId: 'sample-' + agent, topic, photo: pic(photo), caption, at: hours(-ago), expiresAt: hours(24 - ago),
    listing: { reference: l.reference, title: l.title, purpose: l.purpose, price: l.price, currency: 'LKR', pricePeriod: l.purpose === 'rent' ? 'month' : '', place: l.location.city, live: true } }; };
  const agent = (n, title, areas, languages, videoViewings, bio, stories) => ({ id: 'sample-' + n, name: title, agency: name, verified: true, areas, languages, videoViewings, logo: '', bio, whatsapp: '94000000000', stories });
  return { id: 'sample', sample: true, credit: 'Sample photos from Unsplash.', name, logo: '', phone: '94000000000', whatsapp: '94000000000',
    covers: ['1791530431445-26ae351a150b', '1747258818911-dfde27ecabba', '1580387128798-a5abad264ac4'].map(pic), aboutPhoto: pic('1600585154340-be6161a56a0c'),
    social: ['#social-facebook', '#social-instagram', '#social-tiktok'],
    about: 'Your own words go here. Tell buyers who you are, where you work and how you help them.',
    offices: [{ name: 'Main office', address: 'Your street and town' }, { name: 'Second office', address: 'Your street and town' }],
    listings,
    agents: [
      agent(1, 'First Agent', ['Colombo 07', 'Colombo 05'], ['English', 'Sinhala'], true, 'Each agent can write a short introduction. It shows here with their name.', [
        item('s2', 1, 'listed', 1, 2, '1600607687939-ce8a6c25118c', 'New today. The living room opens to the garden.'),
        item('s1', 1, 'viewing', 4, 5, '1741764014072-68953e93cd48', 'I am free to show this home on Friday.')]),
      agent(2, 'Second Agent', ['Rajagiriya'], ['Sinhala', 'Tamil'], true, 'Buyers like to know who they will talk to. Two or three sentences are enough.', [
        item('s3', 2, 'viewing', 3, 4, '1680416124510-5eae1beca412', 'Want to see it in the evening? Ask me for a video call.')]),
      agent(3, 'Third Agent', ['Battaramulla'], ['English'], false, '', [])],
    posts: [
      item('p1', 1, 'listed', 1, 30, '1758448511322-8bfc73daf606', 'Your agents can post about a new home. It shows here.'),
      item('p2', 2, 'viewing', 5, 50, '1600210492486-724fe5c67fb0', 'They can tell buyers when they are free to show a home.'),
      item('p3', 3, 'price', 2, 70, '1707189855423-83548a34cd59', 'A lower price can show here too.')] };
}

/** What a tap would do on a real page. The sample never leaves itself, so it can never call or message a stranger. */
export function sampleNote(link) {
  const to = String(link || '');
  if (/^tel:/.test(to)) return 'On your real page, this calls your agency.';
  if (/wa\.me/.test(to)) return 'On your real page, this opens a WhatsApp chat with you.';
  if (/\/maps\//.test(to)) return 'On your real page, this opens your office on the map.';
  if (/^#social-/.test(to)) return 'On your real page, this opens your own social media page.';
  if (/#?agent=/.test(to)) return 'On your real page, this opens the agent and their homes.';
  return 'On your real page, this opens the home with all its photos.';
}
