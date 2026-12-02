// pdfbrick.com/get: typed on a PC it starts the download; on a phone it shows the ways to send it to the PC.
(() => {
  const pc = document.querySelector('.onpc'), ph = document.querySelector('.onphone');
  if (window.PDFBRICK_PHONE) { pc.hidden = true; ph.hidden = false; return; }
  const a = pc.querySelector('a[download]');
  // a version not filled in yet (a local copy of the site) has no file to fetch
  if (a && !a.href.includes('__PDFBRICK')) setTimeout(() => a.click(), 400);
})();
