// Send it to my PC: the Windows and Linux apps can't run on a phone, so a phone visitor's Download for PC offers to send the
// short link (pdfbrick.com/get) to the PC instead: the phone's share sheet, mail, a calendar reminder, or a copy.
// Shared by the home page and /get. Nothing is uploaded: the link goes wherever the visitor sends it.
(() => {
  // a phone can't run the Windows app: Download for PC offers to send it to the PC instead (share, mail, a reminder,
  // the short link), and still lets the file come to the phone for someone who wants it there
  const phone = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  const get = () => `https://pdfbrick.com/get${location.hash.startsWith('#linux') ? '#linux' : ''}`, said = t => { const d = document.querySelector('#p-sendpc .senddone'); if (d) d.textContent = t; };
  document.addEventListener('click', async e => {
    const dl = e.target.closest('a[href$="PDFBrick-Setup.exe"]');
    if (dl && phone && !dl.hasAttribute('data-here')) { e.preventDefault(); said(''); (document.getElementById('p-sendpc')?.showModal?.()); return; }
    const k = e.target.closest('[data-send]')?.dataset.send; if (!k) return;
    if (k === 'share') {
      if (navigator.share) { try { await navigator.share({ title: 'PDFBrick', text: 'Download PDFBrick on my PC', url: get() }); said('Sent. Open it on your PC.'); } catch { /* closed */ } }
      else { try { await navigator.clipboard.writeText(get()); said('Link copied. Paste it to yourself.'); } catch { said('Type pdfbrick.com/get on your PC.'); } }
    }
    if (k === 'copy') { try { await navigator.clipboard.writeText(get()); said('Link copied.'); } catch { said('Type pdfbrick.com/get on your PC.'); } }
    if (k === 'remind') {
      // tonight at 7 (tomorrow if it's already past 6): a calendar file the phone offers to add
      const t = new Date(); if (t.getHours() >= 18) t.setDate(t.getDate() + 1); t.setHours(19, 0, 0, 0);
      const f = d => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
      const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//PDFBrick//EN', 'BEGIN:VEVENT', `UID:${Date.now()}@pdfbrick.com`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(t)}`, `DTEND:${f(new Date(t.getTime() + 15 * 60000))}`, 'SUMMARY:Install PDFBrick on my PC', `DESCRIPTION:Download: ${get()}`, `URL:${get()}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' })); a.download = 'PDFBrick-reminder.ics'; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000); said('Add it to your calendar.');
    }
  });

  window.PDFBRICK_PHONE = phone;
  // on Linux the download buttons lead to the Linux files, and the Linux one to the Windows app
  const linux = window.PDFBRICK_LINUX = !phone && /Linux/.test(navigator.userAgent), other = document.querySelector('a[data-linux]');
  if (linux && other) {
    const mine = other.getAttribute('href');
    for (const a of document.querySelectorAll('a.btn.primary[href$="PDFBrick-Setup.exe"]')) {
      other.href = a.href; a.href = mine;
      for (const n of a.childNodes) if (n.nodeType === 3) n.data = n.data.replace('for PC', 'for Linux');
      // (it says beta as long as the Linux button does)
      const v = a.querySelector('.ver'), tag = other.querySelector('.ver'); if (v) { if (tag) v.textContent = tag.textContent; else v.remove(); }
    }
    other.textContent = 'Windows';
  }
})();
