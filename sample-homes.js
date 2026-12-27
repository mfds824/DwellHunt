/* Sample homes: made-up homes in the same shape as a real listing, so they use the same card, page and search.
 * Each one carries sample: true. A sample is never called verified, has no agent or owner, and has no enquiry form.
 * Real homes always come first. Take a sample out of this list when it is no longer needed. Photos: Unsplash. */
const home = (n, title, purpose, category, price, city, district, facts, photos, description, features) => ({
  reference: 'SAMPLE-' + String(n).padStart(2, '0'), sample: true, title, purpose, category, price, currency: 'LKR', billingPeriod: purpose === 'rent' ? 'month' : '', floorUnit: 'sqft', landUnit: 'perches',
  location: { city, district }, ...facts, photos: photos.map(id => ({ url: 'https://images.unsplash.com/photo-' + id })), description, features });

export const SAMPLE_HOMES = [
  home(10, '2-Bedroom Annex with Separate Entrance for Rent in Nugegoda', 'rent', 'annex', 85000, 'Nugegoda', 'Colombo', { bedrooms: 2, bathrooms: 1, floorArea: 850, parking: 1, parkingType: 'covered', furnishing: 'fully-furnished',
    rentalType: 'long-term', minimumLeaseMonths: 12, advanceMonths: 3, firstRent: 'extra', securityDeposit: 85000, noticePeriodMonths: 1, tenantTypes: ['family', 'professionals'], petsAllowed: 'ask', separateMeters: 'yes', includedUtilities: ['Internet'],
    annexPosition: 'upstairs', separateEntrance: 'yes', kitchenType: 'own', ownerOnPremises: 'yes' },
    ['1493663284031-b7e3aefcae8e', '1522771739844-6a9f6d5f14af', '1484154218962-a197022b5858', '1552321554-5fefe8c9ef14'],
    'A bright annex on the upper floor of a family home. It has its own entrance, kitchen and bathroom. The owner lives in the main house.', ['Hot water', 'Internet connection']),
  home(11, '3-Bedroom Villa with Pool for Short Stays in Unawatuna', 'rent', 'villa', 65000, 'Unawatuna', 'Galle', { billingPeriod: 'night', bedrooms: 3, bathrooms: 3, floorArea: 2600, landArea: 20, floors: 2, parking: 2, parkingType: 'open', furnishing: 'fully-furnished',
    rentalType: 'short-stay', maxGuests: 6, checkInTime: '14:00', checkOutTime: '11:00', petsAllowed: 'no', includedUtilities: ['Electricity', 'Internet', 'Cleaning'], pool: true, garden: true },
    ['1570213489059-0aac6626cade', '1582719478250-c89cae4dc85b', '1611892440504-42a792e24d32'],
    'A villa with a pool and tall coconut trees, for holidays by the night. The bedrooms have wooden floors and open to the garden.', ['Swimming pool', 'Air conditioning', 'Garden']),
  home(12, 'House with Annex for Sale in Nugegoda', 'buy', 'annex', 65000000, 'Nugegoda', 'Colombo', { bedrooms: 5, bathrooms: 3, floorArea: 2800, landArea: 12, parking: 2, parkingType: 'covered', furnishing: 'fully-furnished', negotiable: true,
    saleScope: 'with-house', annexPosition: 'ground', separateEntrance: 'yes', kitchenType: 'own', roadWidth: 20, yearBuilt: 2018 },
    ['1600047509807-ba8f99d2cdde', '1600566753086-00f18fb6b3ea', '1600607687644-c7171b42498f', '1502005097973-6a7082348e28'],
    'A modern house with a separate annex on the ground floor, sold together. The annex has its own entrance and kitchen, so family can live there or it can be rented out.', ['Garden', 'Hot water', 'CCTV']),
  home(13, '4-Bedroom Villa with Pool for Sale in Talpe', 'buy', 'villa', 185000000, 'Talpe', 'Galle', { bedrooms: 4, bathrooms: 4, floorArea: 4200, landArea: 25, floors: 2, parking: 3, parkingType: 'covered', furnishing: 'fully-furnished', pool: true, negotiable: true,
    roadWidth: 20, yearBuilt: 2021 },
    ['1613490493576-7fde63acd811', '1600585152915-d208bec867a1', '1584622650111-993a426fbf0a'],
    'A white, modern villa facing its own pool. Wide glass doors join the living room to the terrace.', ['Swimming pool', 'Air conditioning', 'Solar power']),
  home(1, '3-Bedroom Apartment with Sea View for Sale in Colombo 03', 'buy', 'apartment', 185000000, 'Colombo 03', 'Colombo', { bedrooms: 3, bathrooms: 4, floorArea: 3450, floorNumber: 42, parking: 2, furnishing: 'fully-furnished', view: 'sea' },
    ['1545324418-cc1a3fa10c00', '1502672260266-1c1ef2d93688', '1512918728675-ed5a9ecdebfd', '1560448204-e02f11c3d0e2'],
    'A large apartment on a high floor, with wide windows facing the sea. The living and dining areas are one open space.', ['Sea view', 'Private lift', 'Rooftop pool', 'Gym']),
  home(2, '5-Bedroom Villa with Pool for Sale in Colombo 07', 'buy', 'villa', 420000000, 'Colombo 07', 'Colombo', { bedrooms: 5, bathrooms: 6, floorArea: 6800, landArea: 28.5, parking: 4, furnishing: 'fully-furnished', pool: true, negotiable: true },
    ['1600585154340-be6161a56a0c', '1600596542815-ffad4c1539a9', '1600607687939-ce8a6c25118c'],
    'A modern villa built around a quiet courtyard. It has high ceilings, a long pool and separate rooms for staff.', ['Swimming pool', 'Solar power', 'CCTV', 'Backup generator']),
  home(3, '3-Bedroom Apartment for Rent in Rajagiriya', 'rent', 'apartment', 450000, 'Rajagiriya', 'Colombo', { bedrooms: 3, bathrooms: 3, floorArea: 1850, parking: 2, furnishing: 'fully-furnished', view: 'lake', negotiable: true },
    ['1522708323590-d24dbb6b0267', '1493809842364-78817add7ffb'],
    'A furnished apartment near the lake. It is ready to move in, with a pool and a gym in the building.', ['Swimming pool', 'Gym', '24-hour security', 'EV charging']),
  home(4, '4-Bedroom Villa for Sale in Galle', 'buy', 'villa', 280000000, 'Galle', 'Galle', { bedrooms: 4, bathrooms: 5, floorArea: 5200, landArea: 22, parking: 2, furnishing: 'fully-furnished', pool: true, negotiable: true },
    ['1580587771525-78b9dba3b914', '1512917774080-9991f1c4c750', '1600607687920-4e2a09cf159d'],
    'A family villa with a pool and a garden. The main rooms open to the outside.', ['Swimming pool', 'Garden', 'Solar water heating']),
  home(5, '4-Bedroom House with Mountain View for Sale in Kandy', 'buy', 'house', 95000000, 'Kandy', 'Kandy', { bedrooms: 4, bathrooms: 4, floorArea: 4100, landArea: 45, parking: 3, furnishing: 'semi-furnished', view: 'mountain', garden: true, negotiable: true },
    ['1600585154526-990dced4db0d', '1513694203232-719a280e022f'],
    'A house in the cool hills above Kandy, with a large garden and mountain views.', ['Fireplace', 'Garden', 'Solar water heating']),
  home(6, '5-Bedroom Villa for Sale in Nuwara Eliya', 'buy', 'villa', 140000000, 'Nuwara Eliya', 'Nuwara Eliya', { bedrooms: 5, bathrooms: 5, floorArea: 4500, landArea: 60, parking: 4, furnishing: 'fully-furnished', garden: true, negotiable: true },
    ['1564013799919-ab600027ffc6', '1600566753376-12c8ab7fb75b'],
    'A hill-country villa on a large garden plot. There is space for a big family and for staff.', ['Fireplace', 'Garden', 'Staff rooms']),
  home(7, 'Beach Land for Sale in Mirissa', 'buy', 'land', 310000000, 'Mirissa', 'Matara', { landArea: 85, negotiable: true },
    ['1507525428034-b723cf961d3e', '1510414842594-a61c69b5ae57'],
    'A large plot beside the beach. It would suit a private home or a small hotel, subject to approvals.', ['Beach front', 'Electricity', 'Mains water']),
  home(8, 'Office Floor for Rent in Colombo 01', 'rent', 'commercial', 1200000, 'Colombo 01', 'Colombo', { bathrooms: 4, floorArea: 4800, parking: 6, furnishing: 'semi-furnished', negotiable: true },
    ['1497366216548-37526070297c', '1497215728101-856f4ea42174', '1486406146926-c627a92ad1ab'],
    'A full office floor in the business district, with meeting rooms and open desk space.', ['Air conditioning', 'Backup power', 'Lift', 'Meeting rooms']),
  home(9, 'Warehouse for Sale in Biyagama', 'buy', 'commercial', 165000000, 'Biyagama', 'Gampaha', { bathrooms: 6, floorArea: 24000, landArea: 120, parking: 12, negotiable: true },
    ['1586528116311-ad8dd3c8310d', '1553413077-190dd305871c'],
    'A large warehouse with loading bays and room for trucks to turn. An office is attached.', ['Loading bays', 'Office', 'Fire sprinklers']),
];
/** A sample photo at the size it is shown. Any other address is returned as it is. */
export const isSampleHomePhoto = url => /^https:\/\/images\.unsplash\.com\/photo-[\w-]+$/.test(String(url || ''));
export const samplePhoto = (url, width) => isSampleHomePhoto(url) ? `${url}?auto=format&fit=crop&q=75&w=${width}` : url;
