// Reading an import file. Pure functions: no page, no database.
//
// The layout is the export's (see csv.js). Columns are matched by name, in any
// order. Calculated columns (Profit, ROI %, Days Held) are ignored.

import { parseDollars } from './util.js';

export const TEMPLATE_COLUMNS = [
  'Card Name', 'Cost', 'Purchase Date', 'Purchase Location',
  'Sale Price', 'Sell Date', 'Sale Location', 'Notes', 'Lot',
];
const REQUIRED = ['Card Name', 'Cost'];
const UNKNOWN = 'Unknown'; // stands in for a missing location
const BOM = '\uFEFF';

/** Split CSV text into rows of cells (handles quotes and line breaks in cells). */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.startsWith(BOM) ? text.slice(1) : text;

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
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/**
 * Accepts 2026-03-05, 3/5/2026 and 3/5/26 (month first).
 * @returns {string|null|undefined} ISO date; null if blank; undefined if unreadable
 */
export function parseDate(text) {
  const value = text.trim();
  if (!value) return null;

  let y, m, d;
  let match = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (match) [, y, m, d] = match.map(Number);
  else {
    match = value.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2}|\d{4})$/);
    if (!match) return undefined;
    [, m, d, y] = match.map(Number);
    if (y < 100) y += 2000;
  }
  const date = new Date(Date.UTC(y, m - 1, d));
  const isReal = y >= 1900 && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return isReal ? date.toISOString().slice(0, 10) : undefined;
}

// Undo the apostrophe the export adds to keep spreadsheets from running formulas.
const typed = (text) => text.trim().replace(/^'(?=[=+\-@])/, '');

/** Turn one row into a database record, or say what's wrong with it. */
function readRow(get, today) {
  const problems = [];
  const name = typed(get('Card Name'));
  if (!name) problems.push('No card name');

  const cost = parseDollars(get('Cost'));
  if (!get('Cost').trim()) problems.push('No cost');
  else if (cost === null) problems.push(`Can't read cost "${get('Cost').trim()}"`);

  const date = (column) => {
    const parsed = parseDate(get(column));
    if (parsed === undefined) problems.push(`Can't read ${column.toLowerCase()} "${get(column).trim()}"`);
    else if (parsed > today) problems.push(`${column} is in the future`);
    return parsed ?? null;
  };
  const purchaseDate = date('Purchase Date');
  const sellDate = date('Sell Date');

  const saleText = get('Sale Price').trim();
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

/**
 * Sort a file into cards to import, likely duplicates and problem rows.
 * @param {string} text the file's contents
 * @param {Array} existing cards already in the account
 * @param {string} today YYYY-MM-DD
 */
export function readImport(text, existing, today) {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((h) => h.trim().toLowerCase());
  const missing = REQUIRED.filter((c) => !names.includes(c.toLowerCase()));
  if (missing.length) {
    return { error: `The first row needs columns named "${missing.join('" and "')}". The template shows the layout.` };
  }

  // How many of each card are already saved. Each one can absorb one row, so
  // two identical copies in a file are only flagged if two are already saved.
  const saved = new Map();
  for (const c of existing) saved.set(keyOf(c), (saved.get(keyOf(c)) ?? 0) + 1);

  const ready = [];
  const duplicates = [];
  const skipped = [];
  rows.forEach((cells, index) => {
    if (cells.every((c) => !c.trim())) return; // blank line
    const get = (column) => cells[names.indexOf(column.toLowerCase())] ?? '';
    const { record, problems } = readRow(get, today);
    if (problems) {
      // +2: spreadsheets count from 1, and row 1 is the header.
      skipped.push({ line: index + 2, name: get('Card Name').trim(), problems, cells });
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
  return toLines([
    [...header, 'Problem'],
    ...skipped.map((s) => [...header.map((_, i) => s.cells[i] ?? ''), s.problems.join('; ')]),
  ]);
}
