/* The hero's short film. Loaded only where it shows (wide screens), in the theme's colours; it never plays by itself
   for people who asked their system for less motion, and the button pauses or plays it at any time. */
(function () {
  var fig = document.querySelector('[data-reel]'); if (!fig) return;
  var v = fig.querySelector('video'), btn = fig.querySelector('.reel-pp'), root = document.documentElement;
  var wide = matchMedia('(min-width: 1040px)'), calm = matchMedia('(prefers-reduced-motion: reduce)');
  var chosen = null, loaded = false, asked = false;
  var dark = function () { return root.getAttribute('data-theme') === 'dark'; };
  var mark = function () {
    var paused = v.paused; fig.classList.toggle('paused', paused);
    btn.setAttribute('aria-label', paused ? 'Play the video' : 'Pause the video');
  };
  var play = function () { var p = v.play(); if (p && p.catch) p.catch(mark); };
  function load() {
    var want = dark() ? 'dark' : 'light';
    v.poster = v.getAttribute('data-poster-' + want);
    /* (with less motion asked for, the picture stays until the button is pressed: nothing is fetched before) */
    if (!wide.matches || (calm.matches && !asked && !loaded)) return;
    if (loaded && want === chosen) return;
    var was = loaded ? v.currentTime : 2.6, playing = loaded ? !v.paused : (asked || !calm.matches);
    chosen = want; loaded = true;
    v.src = v.getAttribute('data-' + want);
    /* starts on the frame its picture shows, so nothing jumps when it begins */
    v.addEventListener('loadedmetadata', function once() { v.removeEventListener('loadedmetadata', once); try { v.currentTime = was; } catch (e) { /* from the start */ } if (playing) play(); else mark(); });
    v.load();
  }
  btn.addEventListener('click', function () { if (!loaded) { asked = true; load(); return; } if (v.paused) play(); else v.pause(); });
  v.addEventListener('play', mark); v.addEventListener('pause', mark);
  /* off screen: paused, to spare the battery; back on screen: as it was */
  var held = false;
  if ('IntersectionObserver' in window) new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (!loaded) return; if (!e.isIntersecting && !v.paused) { held = true; v.pause(); } else if (e.isIntersecting && held) { held = false; play(); } });
  }).observe(fig);
  new MutationObserver(load).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  (wide.addEventListener ? wide.addEventListener('change', load) : wide.addListener(load));
  mark(); load();
})();
