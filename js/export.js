// The "Export" link: download every card as a CSV file.

import { fetchAllCards, CARD_COLUMNS } from './cards.js';
import { toCsv } from './csv.js';
import { saveFile, csvFile } from './save-file.js';
import { showToast } from './toast.js';
import { todayLocal } from './util.js';

export function initExport() {
  const button = document.getElementById('export-btn');
  // Set when the browser wants a second tap before it will open the share sheet.
  let ready = null;

  button.addEventListener('click', async () => {
    if (ready) {
      const file = ready;
      ready = null;
      button.textContent = 'Export';
      await saveFile(file, { isRetry: true });
      return;
    }

    button.disabled = true;
    button.textContent = 'Exporting…';
    const { cards, error } = await fetchAllCards(CARD_COLUMNS);
    button.disabled = false;
    button.textContent = 'Export';

    if (error) return showToast("Couldn't export. Try again.");
    if (cards.length === 0) return showToast('No cards to export yet');

    const file = csvFile(toCsv(cards), `hobbydesk-cards-${todayLocal()}.csv`);
    if (!(await saveFile(file))) {
      ready = file;
      button.textContent = 'Tap to save';
    }
  });
}
