/** The "City / area" box: type freely, or open the list and pick a place in the chosen district. */
import { COLOMBO_AREAS } from './homepage-search.js?v=20261126-q1';

/** Other neighbourhood names people use for a Colombo zone, shown beside its main town name. */
const COLOMBO_NEARBY = { 'Colombo 02': 'Union Place', 'Colombo 05': 'Narahenpita, Kirulapone', 'Colombo 06': 'Pamankada', 'Colombo 15': 'Modara, Mutwal' };
/** Main towns and well-known areas in each district. Any other name can still be typed. */
export const TOWNS = {
  Ampara: 'Akkaraipattu, Ampara, Arugam Bay, Kalmunai, Pottuvil, Sainthamaruthu, Uhana',
  Anuradhapura: 'Anuradhapura, Eppawala, Galenbindunuwewa, Kekirawa, Medawachchiya, Mihintale, Thambuttegama',
  Badulla: 'Badulla, Bandarawela, Diyatalawa, Ella, Hali Ela, Haputale, Mahiyanganaya, Passara, Welimada',
  Batticaloa: 'Batticaloa, Eravur, Kaluwanchikudy, Kattankudy, Passikudah, Valaichchenai',
  Colombo: 'Athurugiriya, Avissawella, Battaramulla, Boralesgamuwa, Dehiwala, Hanwella, Homagama, Kaduwela, Kesbewa, Kolonnawa, Kottawa, Maharagama, Malabe, Moratuwa, Mount Lavinia, Nawala, Nugegoda, Padukka, Pannipitiya, Pelawatta, Piliyandala, Rajagiriya, Ratmalana, Sri Jayawardenepura Kotte, Thalawathugoda, Wellampitiya',
  Galle: 'Ahangama, Ambalangoda, Baddegama, Bentota, Elpitiya, Galle, Habaraduwa, Hikkaduwa, Karapitiya, Koggala, Unawatuna',
  Gampaha: 'Delgoda, Divulapitiya, Gampaha, Ganemulla, Ja-Ela, Kadawatha, Kandana, Katunayake, Kelaniya, Kiribathgoda, Minuwangoda, Negombo, Nittambuwa, Ragama, Seeduwa, Veyangoda, Wattala, Yakkala',
  Hambantota: 'Ambalantota, Beliatta, Hambantota, Kataragama, Tangalle, Tissamaharama, Weeraketiya',
  Jaffna: 'Chavakachcheri, Chunnakam, Jaffna, Kopay, Manipay, Nallur, Point Pedro',
  Kalutara: 'Aluthgama, Bandaragama, Beruwala, Horana, Kalutara, Matugama, Panadura, Wadduwa',
  Kandy: 'Akurana, Digana, Gampola, Kandy, Katugastota, Kundasale, Nawalapitiya, Peradeniya, Pilimathalawa',
  Kegalle: 'Kegalle, Mawanella, Rambukkana, Ruwanwella, Warakapola, Yatiyanthota',
  Kilinochchi: 'Kilinochchi, Pallai, Paranthan',
  Kurunegala: 'Alawwa, Ibbagamuwa, Kuliyapitiya, Kurunegala, Mawathagama, Narammala, Nikaweratiya, Pannala, Polgahawela, Wariyapola',
  Mannar: 'Mannar, Murunkan, Talaimannar',
  Matale: 'Dambulla, Galewela, Matale, Rattota, Sigiriya, Ukuwela',
  Matara: 'Akuressa, Deniyaya, Dikwella, Hakmana, Kamburupitiya, Matara, Mirissa, Weligama',
  Monaragala: 'Bibile, Buttala, Monaragala, Wellawaya',
  Mullaitivu: 'Mullaitivu, Oddusuddan, Puthukkudiyiruppu',
  'Nuwara Eliya': 'Ginigathhena, Hatton, Nanu Oya, Nuwara Eliya, Talawakele',
  Polonnaruwa: 'Hingurakgoda, Kaduruwela, Medirigiriya, Polonnaruwa',
  Puttalam: 'Chilaw, Kalpitiya, Marawila, Nattandiya, Puttalam, Wennappuwa',
  Ratnapura: 'Balangoda, Eheliyagoda, Embilipitiya, Kuruwita, Pelmadulla, Ratnapura',
  Trincomalee: 'Kantale, Kinniya, Mutur, Nilaveli, Trincomalee, Uppuveli',
  Vavuniya: 'Cheddikulam, Nedunkeni, Vavuniya',
};
/** Places for a district as [name kept in the box, other names shown beside it]. */
export function placesFor(district) {
  const towns = (TOWNS[district] || '').split(', ').filter(Boolean).map(name => [name, '']);
  return district === 'Colombo' ? [...COLOMBO_AREAS.map(a => [a.zone, [a.area, COLOMBO_NEARBY[a.zone]].filter(Boolean).join(', ')]), ...towns] : towns;
}
const plain = text => String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\b0+(\d)/g, '$1');
/** The whole list for an empty box or a chosen place; otherwise the places that match, best first. */
export function matchPlaces(places, text) {
  const q = plain(text);
  if (!q || places.some(([name]) => name.toLowerCase() === String(text).trim().toLowerCase())) return places;
  const words = p => plain(p.join(' '));
  return places.filter(p => words(p).includes(q)).sort((a, b) => words(b).startsWith(q) - words(a).startsWith(q));
}

/** props: the input's own props, plus `district` and `onPick(value)`. */
export function createPlaceBox(React) {
  const h = React.createElement;
  return function PlaceBox({ district, onPick, ...props }) {
    const [open, setOpen] = React.useState(false), [active, setActive] = React.useState(-1);
    const input = React.useRef(null), list = React.useRef(null);
    const listId = props.id + '-list', found = matchPlaces(placesFor(district), props.value);
    const shown = open && (!district || found.length > 0);
    const show = () => { setOpen(true); setActive(-1); };
    const pick = name => { onPick(name); setOpen(false); setActive(-1); };
    React.useEffect(() => { if (shown && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' }); }, [shown, active]);
    const onKeyDown = e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!shown) return show();
        if (district) setActive(i => e.key === 'ArrowDown' ? (i + 1) % found.length : (i <= 0 ? found.length : i) - 1);
      } else if (e.key === 'Enter' && shown && active >= 0 && found[active]) { e.preventDefault(); pick(found[active][0]); }
      else if (e.key === 'Escape' && shown) { e.preventDefault(); setOpen(false); }
    };
    return h('div', { className: 'dh-place' },
      h('input', { ...props, ref: input, type: 'text', autoComplete: 'off', role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': shown, 'aria-controls': listId,
        'aria-activedescendant': shown && active >= 0 ? `${listId}-${active}` : undefined,
        onChange: e => { props.onChange(e); show(); }, onClick: () => { if (!open) show(); }, onFocus: show, onBlur: () => setOpen(false), onKeyDown }),
      // The arrow keeps the cursor in the box, so the list does not close as it opens.
      h('button', { type: 'button', className: 'dh-place-arrow', tabIndex: -1, 'aria-label': shown ? 'Close the list of places' : 'Show the list of places', onMouseDown: e => e.preventDefault(),
        onClick: () => { if (shown) setOpen(false); else { input.current?.focus(); show(); } } },
        h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' }, h('path', { d: 'M6 9l6 6 6-6' }))),
      shown && (district
        ? h('ul', { id: listId, role: 'listbox', 'aria-label': 'Places in ' + district, className: 'dh-place-list', ref: list, onMouseDown: e => e.preventDefault() },
          found.map(([name, also], i) => h('li', { key: name, id: `${listId}-${i}`, role: 'option', 'aria-selected': name === props.value, className: i === active ? 'is-active' : undefined, onClick: () => pick(name) },
            h('span', null, name), also && h('small', null, also))))
        : h('p', { id: listId, className: 'dh-place-list dh-place-empty' }, 'Choose the district first to see its places, or type the name.')));
  };
}
