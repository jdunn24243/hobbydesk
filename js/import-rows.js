// Reading an import file. Pure functions: no page, no database.
//
// Which column is which comes from a mapping (see import-columns.js). Anything
// not mapped, such as profit or ROI columns, is ignored.

import { parseDollars } from './util.js';

export const TEMPLATE_COLUMNS = [
  'Card Name', 'Cost', 'Purchase Date', 'Purchase Location',
  'Sale Price', 'Sell Date', 'Sale Location', 'Notes', 'Lot',
];
const UNKNOWN = 'Unknown'; // stands in for a missing location
const BOM = '\uFEFF';

/** Split CSV text into rows of cells (handles quotes and line breaks in cells). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.startsWith(BOM) ? text.slice(1) : text;
  // Excel can pad every row with thousands of empty columns; drop them.
  const endRow = () => {
    row.push(cell);
    while (row.length && !row[row.length - 1].trim()) row.pop();
    rows.push(row);
    row = [];
    cell = '';
  };

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (source[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      endRow();
    } else cell += ch;
  }
  if (cell !== '' || row.length) endRow();
  return rows;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const monthNumber = (name) => MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;

/**
 * Accepts 2026-03-05, 3/5/2026, 3/5/26 (month first), 5-Mar-26 and Mar 5, 2026.
 * @returns {string|null|undefined} ISO date; null if blank; undefined if unreadable
 */
export function parseDate(text) {
  const value = text.trim().replace(/\s+\d{1,2}:\d{2}(:\d{2})?(\s*[AP]M)?$/i, '');
  if (!value) return null;

  let y, m, d, match;
  if ((match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) {
    [, y, m, d] = match.map(Number);
  } else if ((match = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/))) {
    [, m, d, y] = match.map(Number);
  } else if ((match = value.match(/^(\d{1,2})[- ]([a-z]{3,9})[- ,]+(\d{2}|\d{4})$/i))) {
    [d, m, y] = [Number(match[1]), monthNumber(match[2]), Number(match[3])];
  } else if ((match = value.match(/^([a-z]{3,9})\.? (\d{1,2}),? (\d{4})$/i))) {
    [m, d, y] = [monthNumber(match[1]), Number(match[2]), Number(match[3])];
  } else return undefined;

  if (y < 100) y += 2000;
  const date = new Date(Date.UTC(y, m - 1, d));
  const isReal = y >= 1900 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return isReal ? date.toISOString().slice(0, 10) : undefined;
}

// Undo the apostrophe the export adds to keep spreadsheets from running formulas.
const typed = (text) => text.trim().replace(/^'(?=[=+\-@])/, '');

// What spreadsheets put in a cell that means "nothing here".
const isEmptyMark = (text) => /^(\$?\s*-+|n\/?a|#(div\/0!|n\/a|ref!|value!|name\?|num!|null!))?$/i.test(text.trim());

/** Turn one row into a database record, or say what's wrong with it. */
function readRow(get, today) {
  const problems = [];
  const name = typed(get('Card Name'));
  if (!name) problems.push('No card name');
  if (/^(grand )?totals?:?$/i.test(name)) problems.push('Looks like a totals row');

  const cost = parseDollars(get('Cost'));
  if (!get('Cost').trim()) problems.push('No cost');
  else if (cost === null) problems.push(`Can't read cost "${get('Cost').trim()}"`);

  const date = (column) => {
    const parsed = isEmptyMark(get(column)) ? null : parseDate(get(column));
    if (parsed === undefined) problems.push(`Can't read ${column.toLowerCase()} "${get(column).trim()}"`);
    else if (parsed > today) problems.push(`${column} is in the future`);
    return parsed ?? null;
  };
  const purchaseDate = date('Purchase Date');
  const sellDate = date('Sell Date');

  let saleText = get('Sale Price').trim();
  if (isEmptyMark(saleText)) saleText = '';
  // Some sheets put $0 on unsold cards. With no sell date, read it as unsold.
  if (saleText && parseDollars(saleText) === 0 && !sellDate) saleText = '';
  const sale = saleText ? parseDollars(saleText) : null;
  if (saleText && sale === null) problems.push(`Can't read sale price "${saleText}"`);
  if (!saleText && sellDate) problems.push('Has a sell date but no sale price');
  if (purchaseDate && sellDate && sellDate < purchaseDate) {
    problems.push('Sell date is before purchase date');
  }

  if (problems.length) return { problems };
  return {
    record: {
      card_name: name,
      cost,
      purchase_date: purchaseDate,
      purchase_location: typed(get('Purchase Location')) || UNKNOWN,
      sale,
      sell_date: sellDate,
      sale_location: sale === null ? null : typed(get('Sale Location')) || UNKNOWN,
      notes: typed(get('Notes')) || null,
      is_lot: /^(yes|y|true|1)$/i.test(get('Lot').trim()),
    },
  };
}

const keyOf = (c) =>
  [c.card_name.trim().toLowerCase(), Math.round(Number(c.cost) * 100), c.purchase_date ?? ''].join('|');

// The field names readRow asks for, and the mapping keys that supply them.
const SOURCE = {
  'Card Name': 'name', Cost: 'cost', 'Purchase Date': 'purchaseDate',
  'Purchase Location': 'purchaseLocation', 'Sale Price': 'sale', 'Sell Date': 'sellDate',
  'Sale Location': 'saleLocation', Notes: 'notes', Lot: 'lot',
};

/** A field's text in one row. Several columns (year, set, player) are joined. */
export const cellsFor = (cells, columns = []) =>
  columns.map((i) => (cells[i] ?? '').trim()).filter(Boolean).join(' ');

/**
 * Sort a file into cards to import, likely duplicates and problem rows.
 * @param {string[][]} table the whole file, from parseCsv
 * @param {number} headerRow which row holds the column names
 * @param {Object<string, number[]>} mapping field key -> column numbers
 * @param {Array} existing cards already in the account
 * @param {string} today YYYY-MM-DD
 */
export function readImport(table, headerRow, mapping, existing, today) {
  const header = table[headerRow] ?? [];

  // How many of each card are already saved. Each one can absorb one row, so
  // two identical copies in a file are only flagged if two are already saved.
  const saved = new Map();
  for (const c of existing) saved.set(keyOf(c), (saved.get(keyOf(c)) ?? 0) + 1);

  const ready = [];
  const duplicates = [];
  const skipped = [];
  table.forEach((cells, index) => {
    if (index <= headerRow) return;
    const get = (column) => cellsFor(cells, mapping[SOURCE[column]]);
    // Ignore rows with nothing in any matched column (spacing, stray formulas).
    if (Object.keys(SOURCE).every((column) => isEmptyMark(get(column)))) return;

    const { record, problems } = readRow(get, today);
    if (problems) {
      // +1: spreadsheets count rows from 1.
      skipped.push({ line: index + 1, name: get('Card Name'), problems, cells });
      return;
    }
    const left = saved.get(keyOf(record)) ?? 0;
    if (left > 0) {
      saved.set(keyOf(record), left - 1);
      duplicates.push(record);
    } else ready.push(record);
  });
  return { header, ready, duplicates, skipped };
}

const quote = (v) => (/[",\r\n]/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
const toLines = (rows) => BOM + rows.map((r) => r.map(quote).join(',')).join('\r\n') + '\r\n';

export const templateCsv = () => toLines([TEMPLATE_COLUMNS]);

/** The skipped rows as their own file, with why, ready to fix and re-import. */
export function skippedCsv(header, skipped) {
  // A row can be wider than the header if a column has no name.
  const width = skipped.reduce((w, s) => Math.max(w, s.cells.length), header.length);
  const columns = Array.from({ length: width }, (_, i) => i);
  return toLines([
    [...columns.map((i) => header[i] ?? ''), 'Problem'],
    ...skipped.map((s) => [...columns.map((i) => s.cells[i] ?? ''), s.problems.join('; ')]),
  ]);
}
