// "Opening invoice.pdf…": shown from the first paint when the desktop app was started with a file, over the start
// screen, until the file is open (or could not be). Without it the start screen showed for a moment first.
let cover: HTMLElement | null = null;

export function showOpening(names: string[]) {
  document.documentElement.setAttribute('data-opening', '');
  cover = document.createElement('div');
  cover.className = 'openingcover';
  cover.setAttribute('role', 'status');
  const what = names.length === 1 ? names[0] : `${names.length} files`;
  cover.innerHTML = `<div class="spin" aria-hidden="true"></div><p></p>`;
  cover.querySelector('p')!.textContent = `Opening ${what}…`;
  document.body.append(cover);
  // never longer than this, whatever happens to the file
  setTimeout(hideOpening, 30_000);
}

export function hideOpening() {
  document.documentElement.removeAttribute('data-opening');
  cover?.remove(); cover = null;
}
