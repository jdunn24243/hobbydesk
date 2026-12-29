// The Import screen: choose a file, check the preview, save, or undo.

import { fetchAllCards, importCards, deleteBatch, CARD_COLUMNS } from './cards.js';
import { readImport, templateCsv, skippedCsv } from './import-rows.js';
import { saveFile, csvFile } from './save-file.js';
import { showToast } from './toast.js';
import { todayLocal } from './util.js';

const MAX_BYTES = 2_000_000;
const SHOWN_PROBLEMS = 20;

// Undo is only offered for imports made on this screen (and remembered on this
// device), so it can never remove cards that arrived any other way.
const LAST_KEY = 'hobbydesk:last-import';

const $ = (id) => document.getElementById(id);
let preview = null; // the file waiting to be confirmed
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
  preview = null;
  $('import-file').value = '';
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

async function choose(file) {
  reset();
  const fail = (text) => { $('import-error').textContent = text; };
  if (!/\.csv$/i.test(file.name)) return fail('Choose a .csv file. In Excel or Google Sheets, save or download as CSV.');
  if (file.size > MAX_BYTES) return fail('That file is too large. Split it into smaller files.');

  $('import-summary').replaceChildren(line('Reading…'));
  const { cards, error } = await fetchAllCards(CARD_COLUMNS); // to spot duplicates
  $('import-summary').replaceChildren();
  if (error) return fail(error);

  const result = readImport(await readText(file), cards, todayLocal());
  if (result.error) return fail(result.error);
  preview = result;
  renderPreview();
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
