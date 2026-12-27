// Everything about one project lives here. This one is made up. Only the page's look and 3D tower are real work.
export const project = {
  name: 'Sample Residences', place: 'Rajagiriya', map: 'Rajagiriya, Sri Lanka', // a real project uses its exact pin: 'latitude,longitude'
  developer: 'Sample Developer', logo: 'assets/sample-developer-logo.svg', // no logo: the building shows the buyer's first letter
  floors: { total: 40, first: 6, last: 38, start: 24, height: 3.2 },
  finish: 'December 2027', built: 22, updated: '12 December 2026',
  // from/to: the floors that have this home. price: lowest price in LKR. left: homes still for sale.
  layouts: {
    A: { beds: 3, baths: 2, sqft: 2240, from: 6, to: 38, price: 92000000, left: 6 },
    B: { beds: 3, baths: 2, sqft: 1980, from: 6, to: 24, price: 74000000, left: 3 },
    C: { beds: 4, baths: 3, sqft: 2240, from: 25, to: 38, price: 118000000, left: 2 },
    D: { beds: 3, baths: 3, sqft: 1980, from: 6, to: 38, price: 76000000, left: 0 },
  },
  progress: [['December 2026', 'Floor 22 is finished'], ['October 2026', 'Floor 18 is finished'], ['June 2026', 'Floor 9 is finished'], ['November 2025', 'Work on the ground is finished']],
  payments: [['When you book', 10], ['When you sign the agreement', 20], ['During construction', 50], ['When you get your keys', 20]],
  // places that are not only for the people who live here. other: in another building. opens: 'now' or a year
  mixed: [{ name: 'Shopping mall', from: 1, to: 2, opens: 2028 }, { name: 'Food court', from: 3, to: 3, opens: 2028 }, { name: 'Medical centre', from: 4, to: 4, opens: 2029 }, { name: 'Offices', other: true, opens: 'now' }],
  shared: [['Swimming pool', 'waves'], ['Children’s pool', 'ring'], ['Gym', 'dumbbell'], ['Function hall', 'people'], ['Two parking spaces for each home', 'car'], ['24-hour security', 'shield'], ['Backup power', 'battery'], ['Garden', 'tree']],
  special: [['Mini golf'], ['Cinema room'], ['Lakeside walking path']], // the developer's own words; the symbol is found from them
  nearby: [['Lake Road Supermarket', 'Supermarket', .6, 'cart'], ['Lakeside School', 'School', 1.4, 'cap'], ['Hill View Hospital', 'Hospital', 2.1, 'hospital'], ['Market Square', 'Town centre', 2.8, 'building']],
};
export const homeOn = (id, floor) => { const l = project.layouts[id]; return l.left < 1 ? 'Sold out' : floor < l.from || floor > l.to ? `Only on floors ${l.from}\u00a0to\u00a0${l.to}` : ''; };
export const homesOn = floor => Object.keys(project.layouts).filter(id => !homeOn(id, floor));
