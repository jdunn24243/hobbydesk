// The "Export" link: download every card as a CSV file.

import { fetchAllCards, CARD_COLUMNS } from './cards.js';
import { toCsv } from './csv.js';
import { showToast } from './toast.js';
import { todayLocal } from './util.js';

function download(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// Phones get the share sheet (Save to Files, Mail...), which works from a home
// screen app where a plain download is awkward. Computers just download.
const canShare = (file) =>
  window.matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [file] }));

export function initExport() {
  const button = document.getElementById('export-btn');
  // Set when the browser wants a second tap before it will open the share sheet.
  let ready = null;

  async function share(file) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err.name === 'AbortError') return; // closed the share sheet
      if (err.name === 'NotAllowedError' && !ready) {
        ready = file;
        button.textContent = 'Tap to save';
        return;
      }
      download(file);
    }
  }

  button.addEventListener('click', async () => {
    if (ready) {
      const file = ready;
      await share(file);
      ready = null;
      button.textContent = 'Export';
      return;
    }

    button.disabled = true;
    button.textContent = 'Exporting…';
    const { cards, error } = await fetchAllCards(CARD_COLUMNS);
    button.disabled = false;
    button.textContent = 'Export';

    if (error) return showToast("Couldn't export. Try again.");
    if (cards.length === 0) return showToast('No cards to export yet');

    const file = new File([toCsv(cards)], `hobbydesk-cards-${todayLocal()}.csv`, { type: 'text/csv' });
    if (canShare(file)) await share(file);
    else download(file);
  });
}
