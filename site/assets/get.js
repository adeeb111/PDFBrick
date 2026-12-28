// pdfbrick.com/get: typed on a PC it starts the download; on Linux it shows the files to choose from (a browser does not
// say for sure which processor it runs on); on a phone it shows the ways to send it to the PC.
(() => {
  const pc = document.querySelector('.onpc'), ph = document.querySelector('.onphone'), lx = document.querySelector('.onlinux');
  if (window.PDFBRICK_PHONE) { pc.hidden = lx.hidden = true; ph.hidden = false; return; }
  const show = linux => { pc.hidden = linux; lx.hidden = !linux; };
  const asked = () => location.hash === '#linux';
  addEventListener('hashchange', () => { if (asked()) { show(true); scrollTo(0, 0); } });
  if (window.PDFBRICK_LINUX || asked()) {
    show(true);
    const arm = () => { const li = lx.querySelector('[data-arch=arm64]'); li?.parentElement.prepend(li); };
    if (/aarch64|arm64/i.test(navigator.userAgent)) arm();
    else if (window.PDFBRICK_LINUX) navigator.userAgentData?.getHighEntropyValues?.(['architecture']).then(v => { if (v.architecture === 'arm') arm(); }).catch(() => {});
    return;
  }
  show(false);
  const a = pc.querySelector('a[download]');
  // a version not filled in yet (a local copy of the site) has no file to fetch
  if (a && !a.href.includes('__PDFBRICK')) setTimeout(() => a.click(), 400);
})();
