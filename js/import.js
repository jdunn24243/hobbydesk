// The Import screen: choose a file, check the preview, save, or undo.

import { fetchAllCards, importCards, deleteBatch, CARD_COLUMNS } from './cards.js';
import { parseCsv, readImport, cellsFor, templateCsv, skippedCsv } from './import-rows.js';
import { FIELDS, guessMapping, guessHeaderRow, isOwnLayout, columnLetter } from './import-columns.js';
import { saveFile, csvFile } from './save-file.js';
import { showToast } from './toast.js';
import { todayLocal } from './util.js';

// Generous: Excel's padding can make a small sheet many megabytes.
const MAX_BYTES = 25_000_000;
const HEADER_CHOICES = 15;
const SHOWN_PROBLEMS = 20;

// Undo is only offered for imports made on this screen (and remembered on this
// device), so it can never remove cards that arrived any other way.
const LAST_KEY = 'hobbydesk:last-import';

const $ = (id) => document.getElementById(id);
let file = null; // the chosen file: { table, existing, headerRow, mapping }
let preview = null; // its cards, waiting to be confirmed
let userId = null;
let busy = false;
let armedTimer = null;

const plural = (n, word) => `${n.toLocaleString('en-US')} ${word}${n === 1 ? '' : 's'}`;

function lastImport() {
  try {
    const last = JSON.parse(localStorage.getItem(LAST_KEY));
    return last?.userId === userId ? last : null;
  } catch {
    return null;
  }
}

const remember = (value) => {
  try {
    if (value) localStorage.setItem(LAST_KEY, JSON.stringify(value));
    else localStorage.removeItem(LAST_KEY);
  } catch {
    // Private browsing: the import still works, there's just no undo.
  }
};

function line(text, className = 'import-line') {
  const el = document.createElement('p');
  el.className = className;
  el.textContent = text;
  return el;
}

function renderUndo() {
  clearTimeout(armedTimer);
  const last = lastImport();
  $('import-undo').hidden = !last;
  delete $('import-undo').dataset.armed;
  if (last) $('import-undo').textContent = `Undo last import (${plural(last.count, 'card')})`;
}

// What will be saved, given the duplicates checkbox.
const chosen = () =>
  $('import-dupes').checked ? [...preview.ready, ...preview.duplicates] : preview.ready;

function renderConfirm() {
  const count = preview ? chosen().length : 0;
  $('import-confirm').hidden = count === 0;
  $('import-confirm').textContent = `Import ${plural(count, 'card')}`;
}

// ---------- matching columns ----------

const shorten = (text) => (text.length > 40 ? text.slice(0, 39) + '…' : text);

function select(options, value, onChange, label) {
  const el = document.createElement('select');
  el.className = 'import-select';
  el.setAttribute('aria-label', label);
  for (const [optionValue, text] of options) el.add(new Option(text, optionValue));
  el.value = value;
  el.addEventListener('change', () => onChange(el.value));
  return el;
}

// The first value in the chosen column(s), to show the choice is right.
function sample(columns) {
  if (!columns.length) return '';
  const row = file.table.slice(file.headerRow + 1).find((cells) => cellsFor(cells, columns));
  return row ? `e.g. ${shorten(cellsFor(row, columns))}` : 'No values in this column';
}

function columnOptions() {
  const header = file.table[file.headerRow] ?? [];
  const width = file.table.reduce((w, row) => Math.max(w, row.length), 0);
  const options = [['', 'Not in my file']];
  for (let i = 0; i < width; i++) {
    options.push([String(i), `${columnLetter(i)} · ${shorten(header[i]?.trim() || '(no name)')}`]);
  }
  return options;
}

function renderMapping() {
  preview = null;
  $('import-summary').replaceChildren();
  $('import-error').textContent = '';
  $('import-dupes-row').hidden = true;
  $('import-skipped').hidden = true;
  $('import-change').hidden = true;
  renderConfirm();

  const rows = file.table.slice(0, HEADER_CHOICES)
    .map((row, i) => [String(i), `Row ${i + 1}: ${shorten(row.filter((c) => c.trim()).join(', ') || '(empty)')}`]);
  const nodes = [
    line('Match your columns', 'import-headline'),
    line('Which row has the column names?'),
    select(rows, String(file.headerRow), (value) => {
      file.headerRow = Number(value);
      file.mapping = guessMapping(file.table[file.headerRow]);
      renderMapping();
    }, 'Row with column names'),
  ];

  const options = columnOptions();
  for (const field of FIELDS) {
    const columns = file.mapping[field.key];
    const group = document.createElement('div');
    group.className = 'import-field';
    group.append(line(field.required ? `${field.label} (required)` : field.label, 'field-label'));

    // Card name may be built from several columns; the rest take one.
    const slots = columns.length ? columns : [''];
    slots.forEach((column, slot) => {
      group.append(select(options, String(column), (value) => {
        if (value === '') columns.splice(slot, 1);
        else columns[slot] = Number(value);
        renderMapping();
      }, field.label));
    });
    if (field.key === 'name' && columns.length) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'link-btn';
      more.textContent = '+ Add another column';
      more.addEventListener('click', () => {
        const extra = select(options, '', (value) => {
          if (value !== '') columns.push(Number(value));
          renderMapping();
        }, 'Another card name column');
        more.replaceWith(extra);
      });
      group.append(more);
    }
    const example = sample(columns);
    if (example) group.append(line(example, 'import-sample'));
    nodes.push(group);
  }

  const next = document.createElement('button');
  next.type = 'button';
  next.id = 'import-next';
  next.className = 'btn-primary';
  next.textContent = 'Preview import';
  next.addEventListener('click', () => {
    const missing = FIELDS.filter((f) => f.required && !file.mapping[f.key].length);
    if (missing.length) {
      $('import-error').textContent = `Choose a column for ${missing.map((f) => f.label.toLowerCase()).join(' and ')}.`;
      $('import-error').scrollIntoView({ block: 'center' });
      return;
    }
    showPreview();
  });
  nodes.push(next);
  $('import-map').replaceChildren(...nodes);
}

function showPreview() {
  $('import-map').replaceChildren();
  $('import-error').textContent = '';
  preview = readImport(file.table, file.headerRow, file.mapping, file.existing, todayLocal());
  $('import-change').hidden = false;
  renderPreview();
  $('import-summary').scrollIntoView({ block: 'nearest' });
}

// ---------- preview ----------

function renderPreview() {
  const { ready, duplicates, skipped } = preview;
  const all = [...ready, ...duplicates];
  const undated = all.filter((c) => !c.purchase_date || (c.sale !== null && !c.sell_date)).length;

  const summary = [line(`${plural(ready.length, 'card')} ready to import`, 'import-headline')];
  if (undated) summary.push(line(`${plural(undated, 'card')} with missing dates. They import, but don't count toward hold time.`));
  if (duplicates.length) {
    const match = duplicates.length === 1 ? 'row matches a card' : 'rows match cards';
    summary.push(line(`${duplicates.length} ${match} you already have.`));
  }
  if (skipped.length) {
    summary.push(line(`${plural(skipped.length, 'row')} can't be imported:`));
    for (const s of skipped.slice(0, SHOWN_PROBLEMS)) {
      summary.push(line(`Row ${s.line}${s.name ? ` (${s.name})` : ''}: ${s.problems.join('; ')}`, 'import-problem'));
    }
    if (skipped.length > SHOWN_PROBLEMS) summary.push(line(`…and ${skipped.length - SHOWN_PROBLEMS} more`, 'import-problem'));
  }
  $('import-summary').replaceChildren(...summary);
  $('import-dupes-row').hidden = duplicates.length === 0;
  $('import-skipped').hidden = skipped.length === 0;
  renderConfirm();
}

function reset() {
  file = null;
  preview = null;
  $('import-file').value = '';
  $('import-map').replaceChildren();
  $('import-change').hidden = true;
  $('import-summary').replaceChildren();
  $('import-error').textContent = '';
  $('import-dupes').checked = false;
  $('import-dupes-row').hidden = true;
  $('import-skipped').hidden = true;
  renderConfirm();
  renderUndo();
}

async function readText(file) {
  const bytes = await file.arrayBuffer();
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes); // older Excel "CSV"
  }
}

async function choose(picked) {
  reset();
  const fail = (text) => { $('import-error').textContent = text; };
  if (!/\.csv$/i.test(picked.name)) return fail('Choose a .csv file. In Excel or Google Sheets, save or download as CSV.');
  if (picked.size > MAX_BYTES) return fail('That file is too large. Split it into smaller files.');

  $('import-summary').replaceChildren(line('Reading…'));
  const { cards, error } = await fetchAllCards(CARD_COLUMNS); // to spot duplicates
  $('import-summary').replaceChildren();
  if (error) return fail(error);

  const table = parseCsv(await readText(picked));
  if (!table.some((row) => row.length)) return fail('That file is empty.');
  const headerRow = guessHeaderRow(table);
  file = { table, existing: cards, headerRow, mapping: guessMapping(table[headerRow]) };
  // HobbyDesk's own layout needs no questions; "Change columns" is still there.
  if (isOwnLayout(table[headerRow])) showPreview();
  else renderMapping();
}

async function confirm() {
  if (busy || !preview) return;
  const records = chosen();
  $('import-error').textContent = '';
  busy = true;
  $('import-confirm').disabled = true;
  $('import-confirm').textContent = 'Importing…';

  const batchId = crypto.randomUUID();
  // Remembered before saving, so a half-finished import can still be undone.
  const previous = lastImport();
  remember({ userId, batchId, count: records.length });
  const { error } = await importCards(records, batchId);

  busy = false;
  $('import-confirm').disabled = false;
  if (error) {
    if (!error.includes('partway')) remember(previous);
    $('import-error').textContent = error;
    renderConfirm();
    renderUndo();
  } else {
    // Keep the skipped-rows download available after saving.
    $('import-summary').replaceChildren(line(`Imported ${plural(records.length, 'card')}.`, 'import-headline'));
    $('import-confirm').hidden = true;
    $('import-dupes-row').hidden = true;
    $('import-change').hidden = true;
    renderUndo();
    showToast('Import saved');
  }
  document.dispatchEvent(new CustomEvent('cards:changed'));
}

// Undoing needs two taps so it can't happen by accident.
async function undo() {
  const button = $('import-undo');
  const last = lastImport();
  if (busy || !last) return;
  if (!button.dataset.armed) {
    button.dataset.armed = 'true';
    button.textContent = 'Tap again: removes those cards and any edits to them';
    armedTimer = setTimeout(renderUndo, 5000);
    return;
  }
  clearTimeout(armedTimer);
  busy = true;
  button.disabled = true;
  const { error } = await deleteBatch(last.batchId);
  busy = false;
  button.disabled = false;
  if (!error) {
    remember(null);
    reset();
    showToast('Import undone');
    document.dispatchEvent(new CustomEvent('cards:changed'));
  } else {
    $('import-error').textContent = error;
    renderUndo();
  }
}

export function setImportUser(id) {
  userId = id;
}

export function initImport() {
  $('import-file').addEventListener('change', (event) => {
    const [file] = event.target.files;
    if (file && !busy) choose(file);
  });
  $('import-dupes').addEventListener('change', renderConfirm);
  $('import-confirm').addEventListener('click', confirm);
  $('import-undo').addEventListener('click', undo);
  $('import-change').addEventListener('click', () => {
    if (!busy) renderMapping();
  });
  $('import-template').addEventListener('click', () => {
    saveFile(csvFile(templateCsv(), 'hobbydesk-template.csv'), { isRetry: true });
  });
  $('import-skipped').addEventListener('click', () => {
    saveFile(csvFile(skippedCsv(preview.header, preview.skipped), 'hobbydesk-skipped-rows.csv'), { isRetry: true });
  });
  document.addEventListener('screen:push', (event) => {
    if (event.detail === 'screen-import' && !busy) reset();
  });
}
