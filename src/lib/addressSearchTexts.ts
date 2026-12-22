interface StreetWord {
  full: string;
  short: string[];
}

const STREET_TYPES: StreetWord[] = [
  { full: 'Street', short: ['St'] },
  { full: 'Avenue', short: ['Ave', 'Av'] },
  { full: 'Road', short: ['Rd'] },
  { full: 'Drive', short: ['Dr'] },
  { full: 'Boulevard', short: ['Blvd'] },
  { full: 'Crescent', short: ['Cres', 'Cr'] },
  { full: 'Court', short: ['Crt', 'Ct'] },
  { full: 'Circle', short: ['Crcl', 'Cir'] },
  { full: 'Trail', short: ['Trl'] },
  { full: 'Square', short: ['Sq'] },
  { full: 'Place', short: ['Pl'] },
  { full: 'Lane', short: ['Ln'] },
  { full: 'Terrace', short: ['Ter', 'Terr'] },
  { full: 'Gardens', short: ['Gdns'] },
  { full: 'Grove', short: ['Grv'] },
  { full: 'Gate', short: ['Gt'] },
  { full: 'Heights', short: ['Hts'] },
  { full: 'Park', short: ['Pk'] },
  { full: 'Parkway', short: ['Pkwy'] },
  { full: 'Highway', short: ['Hwy'] },
];

const DIRECTIONS: StreetWord[] = [
  { full: 'North', short: ['N'] },
  { full: 'South', short: ['S'] },
  { full: 'East', short: ['E'] },
  { full: 'West', short: ['W'] },
];

const LEADING_SUITE = /^(?:(?:suite|ste|unit|apt|apartment|floor|room)\.?\s*#?\s*|#\s*)[\w-]+[\s,-]+(?=\d)/i;
// canada post writes unit 200 at 220 Yonge St as 200-220 Yonge St
const LEADING_UNIT_NUMBER = /^\w+\s*-\s*(?=\d)/;

function spellings(words: StreetWord[], typed: string): string[] {
  const word = words.find(({ full, short }) =>
    [full, ...short].some((spelling) => spelling.toLowerCase() === typed.toLowerCase()),
  );
  return word ? [...word.short, word.full] : [];
}

function streetSpellings(address: string): string[] {
  const words = address.split(',')[0].replaceAll('.', '').trim().split(/\s+/);
  const firstTypeIndex = /^\d/.test(words[0]) ? 2 : 1;
  const typeIndex = words
    .map((word, index) => index >= firstTypeIndex && spellings(STREET_TYPES, word).length > 0)
    .lastIndexOf(true);
  if (typeIndex < 0) return [];
  const name = words.slice(0, typeIndex).join(' ');
  const types = spellings(STREET_TYPES, words[typeIndex]);
  const directions = spellings(DIRECTIONS, words[typeIndex + 1] ?? '');
  if (directions.length === 0) return types.map((type) => `${name} ${type}`);
  return directions.flatMap((direction) => types.map((type) => `${name} ${type} ${direction}`));
}

export function withoutLeadingSuite(address: string): string {
  return address.trim().replace(LEADING_SUITE, '');
}

export function addressSearchTexts(typed: string): string[] {
  const address = typed.trim();
  const withoutSuite = withoutLeadingSuite(address);
  const withoutUnit = withoutSuite.replace(LEADING_UNIT_NUMBER, '');
  return [
    ...new Set([
      address,
      withoutSuite,
      ...streetSpellings(withoutSuite),
      withoutUnit,
      ...streetSpellings(withoutUnit),
    ]),
  ];
}
