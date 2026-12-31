// Everything about one project lives here.
// Our own mixed project, drawn by us from the ground up. Prices, dates and the number of homes left are made up.
export const project = {
  name: 'Kumbuk', place: 'Colombo', map: 'Colombo, Sri Lanka', developer: 'Sample Developer', logo: 'assets/sample-developer-logo.svg',
  // skip: open garden floors with no homes. at(floor): metres above the ground
  floors: { total: 30, first: 5, last: 30, start: 18, height: 3.3, skip: [14, 24], at: f => Math.round(23.2 + (f - 5) * 3.3) },
  finish: 'December 2029', updated: '31 December 2026',
  layouts: {
    A: { beds: 3, baths: 3, sqft: 1399, from: 5, to: 30, price: 98000000, left: 14 },
    B: { beds: 2, baths: 2, sqft: 1023, from: 5, to: 30, price: 71000000, left: 9 },
    C: { beds: 2, baths: 2, sqft: 861, from: 5, to: 30, price: 59000000, left: 11 },
  },
  payments: [['When you book', 10], ['When you sign the agreement', 20], ['During construction', 50], ['When you get your keys', 20]],
  mixed: [{ name: 'Shopping mall', from: 0, to: 3, opens: 2029 }, { name: 'Food court', from: 3, to: 3, opens: 2029 }, { name: 'Cinema', from: 3, to: 3, opens: 2029 }],
  shared: [['Swimming pool', 'waves'], ['Children\u2019s play area', 'swing'], ['Gym', 'dumbbell'], ['Party hall', 'people'], ['A parking space for each home', 'car'], ['Lifts only for the homes', 'lift']],
  special: [['Quiet garden on floor 4', 'leaf'], ['Street of water', 'waves'], ['Open garden floors at 14 and 24', 'tree'], ['Homes made for a wheelchair', 'wheelchair']],
  nearby: [['Station Road Market', 'Market', .5, 'cart'], ['Palm Grove School', 'School', 1.1, 'cap'], ['City Side Hospital', 'Hospital', 1.8, 'hospital'], ['Sea Front Walk', 'Beach', 2.4, 'waves']],
};
