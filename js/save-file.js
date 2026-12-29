// Hand a generated file to the person.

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

/**
 * @returns {Promise<boolean>} false if the browser wants a fresh tap before it
 *          will open the share sheet; call again from the next click.
 */
export async function saveFile(file, { isRetry = false } = {}) {
  if (!canShare(file)) {
    download(file);
    return true;
  }
  try {
    await navigator.share({ files: [file] });
  } catch (err) {
    if (err.name === 'NotAllowedError' && !isRetry) return false;
    if (err.name !== 'AbortError') download(file); // AbortError: sheet closed
  }
  return true;
}

export const csvFile = (text, name) => new File([text], name, { type: 'text/csv' });
