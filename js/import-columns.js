// Working out which column of someone's spreadsheet is which.
// Pure functions: no page, no database.

export const FIELDS = [
  { key: 'name', label: 'Card name', required: true,
    aliases: ['card name', 'card', 'name', 'card description', 'description', 'item', 'title', 'player'] },
  { key: 'cost', label: 'Cost', required: true,
    aliases: ['cost', 'total cost', 'price paid', 'paid', 'amount paid', 'purchase price', 'buy price', 'cost basis', 'bought for'] },
  { key: 'purchaseDate', label: 'Purchase date',
    aliases: ['purchase date', 'date purchased', 'date bought', 'buy date', 'date acquired', 'acquired', 'date'] },
  { key: 'purchaseLocation', label: 'Purchase location',
    aliases: ['purchase location', 'bought from', 'purchased from', 'where bought', 'buy location', 'source'] },
  { key: 'sale', label: 'Sale price',
    aliases: ['sale price', 'sale', 'sold price', 'sold for', 'sell price', 'net sale', 'net', 'revenue'] },
  { key: 'sellDate', label: 'Sell date',
    aliases: ['sell date', 'sale date', 'date sold', 'sold date'] },
  { key: 'saleLocation', label: 'Sale location',
    aliases: ['sale location', 'sell location', 'sold on', 'where sold', 'sold to'] },
  { key: 'notes', label: 'Notes', aliases: ['notes', 'note', 'comments'] },
  { key: 'lot', label: 'Lot (yes/no)', aliases: ['lot'] },
];

// Columns found in HobbyDesk's own files (template, export, skipped rows).
const OWN_COLUMNS = [
  'card name', 'cost', 'purchase date', 'purchase location', 'sale price', 'sell date',
  'sale location', 'notes', 'lot', 'profit', 'roi %', 'days held', 'problem',
];

const HEADER_SEARCH_ROWS = 15;
const clean = (text) => String(text ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Guess the columns from a header row.
 * @returns {Object<string, number[]>} field key -> column numbers (empty if not found)
 */
export function guessMapping(header) {
  const names = header.map(clean);
  const used = new Set();
  const mapping = {};
  for (const field of FIELDS) {
    const alias = field.aliases.find((a) => names.some((n, i) => n === a && !used.has(i)));
    const column = names.findIndex((n, i) => n === alias && !used.has(i));
    mapping[field.key] = alias ? [column] : [];
    if (alias) used.add(column);
  }
  return mapping;
}

/** The row that looks most like column names (sheets often start with a title). */
export function guessHeaderRow(table) {
  const score = (row) => Object.values(guessMapping(row)).filter((c) => c.length).length;
  let best = Math.max(0, table.findIndex((row) => row.length));
  table.slice(0, HEADER_SEARCH_ROWS).forEach((row, i) => {
    if (score(row) > score(table[best] ?? [])) best = i;
  });
  return best;
}

/** True if the file is already in HobbyDesk's layout, so there's nothing to ask. */
export function isOwnLayout(header) {
  const names = header.map(clean).filter(Boolean);
  return names.includes('card name') && names.includes('cost') && names.every((n) => OWN_COLUMNS.includes(n));
}

/** Spreadsheet-style column letter: 0 -> A, 26 -> AA. */
export function columnLetter(index) {
  let letters = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    letters = String.fromCharCode(65 + ((n - 1) % 26)) + letters;
  }
  return letters;
}
