/* The AI agents page: Copy on each block of settings. The word on the button says what happened, then goes back. */
(function () {
  if (!navigator.clipboard) return;
  document.querySelectorAll('[data-copy]').forEach(function (b) {
    var back = 0; b.hidden = false;
    b.addEventListener('click', function () {
      navigator.clipboard.writeText(b.parentNode.querySelector('pre').textContent).then(function () { b.textContent = 'Copied'; }, function () { b.textContent = 'Select it and press Ctrl+C'; }).then(function () {
        clearTimeout(back); back = setTimeout(function () { b.textContent = 'Copy'; }, 2000);
      });
    });
  });
})();
