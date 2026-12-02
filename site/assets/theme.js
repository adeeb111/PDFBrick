// Light or dark: one choice for the website, the tool pages and the app (they share this browser's storage).
// Loaded in <head> so the page never shows in the wrong colours first. Light until someone picks dark.
(function () {
  var KEY = 'pdfbrick.theme', root = document.documentElement;
  var get = function () { try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; } };
  var paint = function (t) {
    root.dataset.theme = t;
    // the phone browser's own bar takes the page's colour
    var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', t === 'dark' ? '#0E0E10' : '#FFFFFF');
    // the button says whether dark is on, for screen readers
    var bs = document.querySelectorAll('[data-theme-flip]');
    for (var i = 0; i < bs.length; i++) bs[i].setAttribute('aria-pressed', t === 'dark' ? 'true' : 'false');
  };
  paint(get());
  document.addEventListener('DOMContentLoaded', function () { paint(root.dataset.theme); });
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-theme-flip]'); if (!b) return;
    var next = root.dataset.theme === 'dark' ? 'light' : 'dark';
    paint(next);
    try { localStorage.setItem(KEY, next); } catch (err) { /* the look still changes for this page */ }
  });
  // another tab (the app, a tool page) changed it: follow
  addEventListener('storage', function (e) { if (e.key === KEY) paint(get()); });
})();
