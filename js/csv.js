// The export file's layout. Pure functions: no page, no database.
//
// These column names are also the template a future import will read, so
// change them with care.

import { daysBetween, profitOf } from './util.js';

const COLUMNS = [
  ['Card Name', (c) => c.card_name],
  ['Cost', (c) => amount(c.cost)],
  ['Purchase Date', (c) => c.purchase_date],
  ['Purchase Location', (c) => c.purchase_location],
  ['Sale Price', (c) => amount(c.sale)],
  ['Sell Date', (c) => c.sell_date],
  ['Sale Location', (c) => c.sale_location],
  ['Notes', (c) => c.notes],
  ['Lot', (c) => (c.is_lot ? 'Yes' : 'No')],
  ['Profit', (c) => (isSold(c) ? amount(result(c).profit) : '')],
  ['ROI %', (c) => (isSold(c) && result(c).roi !== null ? (result(c).roi * 100).toFixed(1) : '')],
  ['Days Held', (c) => (isSold(c) ? daysBetween(c.purchase_date, c.sell_date) : '')],
];

const isSold = (c) => c.sale !== null && c.sale !== undefined;
const result = (c) => profitOf(Number(c.cost), Number(c.sale));
const amount = (n) => (n === null || n === undefined ? '' : Number(n).toFixed(2));

// Text a person typed. A spreadsheet would run "=..." as a formula, so a
// leading apostrophe keeps it as plain text.
const TYPED = new Set(['Card Name', 'Purchase Location', 'Sale Location', 'Notes']);

function cell(value, isTyped) {
  let text = String(value ?? '');
  if (isTyped && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** @returns {string} CSV text for the cards, undated then oldest purchase first. */
export function toCsv(cards) {
  const sorted = [...cards].sort((a, b) => (a.purchase_date ?? '').localeCompare(b.purchase_date ?? ''));
  const rows = [
    COLUMNS.map(([name]) => name),
    ...sorted.map((c) => COLUMNS.map(([name, get]) => cell(get(c), TYPED.has(name)))),
  ];
  // The leading byte-order mark makes Excel read accents (Pokémon) correctly.
  return '\uFEFF' + rows.map((row) => row.join(',')).join('\r\n') + '\r\n';
}
