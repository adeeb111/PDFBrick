// pdfbrick.com/get: typed on a PC it starts the download; on Linux, or at get#linux, it shows the files to choose from (a
// browser does not say for sure which processor it runs on); on a phone it shows the ways to send it to the PC, and at
// get#linux the Linux files over them.
(() => {
  const pc = document.querySelector('.onpc'), ph = document.querySelector('.onphone'), lx = document.querySelector('.onlinux');
  const asked = () => location.hash.startsWith('#linux'), phone = !!window.PDFBRICK_PHONE;
  let starts = 0;
  const show = () => {
    const linux = asked() || (!phone && !!window.PDFBRICK_LINUX);
    ph.hidden = !phone; pc.hidden = phone || linux; lx.hidden = !linux;
    // (the mail a phone sends itself names the page that was asked for)
    const mail = ph.querySelector('a[href^="mailto:"]'); if (mail) mail.href = mail.href.replace(/pdfbrick\.com%2Fget(%23linux)?/, `pdfbrick.com%2Fget${linux ? '%23linux' : ''}`);
    // PDFBrick itself sends here, and says when it is the AppImage: that one first
    if (location.hash === '#linux-appimage') { const b = document.getElementById('linux-appimage'); if (b) lx.querySelector('.sendlist')?.before(b); }
    // from the Raspberry Pi button: its own file first
    if (location.hash === '#linux-pi') { const li = lx.querySelector('[data-arch=arm64]'); li?.parentElement.prepend(li); }
  };
  addEventListener('hashchange', () => { clearTimeout(starts); show(); if (asked()) { if (phone) lx.scrollIntoView(); else scrollTo(0, 0); } });
  show();
  if (!lx.hidden) {
    // (the browser goes to a part of the page by itself, but this one was hidden when it tried)
    if (location.hash === '#linux-pi' && !phone) scrollTo(0, 0);
    const arm = () => { const li = lx.querySelector('[data-arch=arm64]'); li?.parentElement.prepend(li); };
    if (/aarch64|arm64/i.test(navigator.userAgent)) arm();
    else if (window.PDFBRICK_LINUX) navigator.userAgentData?.getHighEntropyValues?.(['architecture']).then(v => { if (v.architecture === 'arm') arm(); }).catch(() => {});
    return;
  }
  const a = pc.querySelector('a[download]');
  // a version not filled in yet (a local copy of the site) has no file to fetch
  if (!phone && a && !a.href.includes('__PDFBRICK')) starts = setTimeout(() => a.click(), 400);
})();
