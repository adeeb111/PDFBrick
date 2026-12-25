var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Why the first five minutes matter — Field Notes</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1d1d1f; line-height: 1.6; background: #fff; }
    a { color: #2457c5; text-underline-offset: 0.18em; }
    :focus-visible { outline: 2px solid #2457c5; outline-offset: 3px; border-radius: 4px; }
    ::selection { background: #d6e1f7; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 0 24px; }
    .button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 20px; border-radius: 10px; background: #2457c5; color: #fff; font: inherit; font-weight: 600; text-decoration: none; border: 1px solid transparent; cursor: pointer; transition: transform 160ms cubic-bezier(0.23, 1, 0.32, 1); }
    .button.quiet { background: transparent; color: #1d1d1f; border-color: #d1d1d6; }
    .button:active { transform: scale(0.97); }
    .muted { color: #6e6e73; }
    @media (prefers-reduced-motion: reduce) { * { transition: none !important; } }
    body { font-family: Charter, "Bitstream Charter", "Sitka Text", Cambria, Georgia, serif; font-size: 1.125rem; line-height: 1.7; }
    header, footer, .meta, .more { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 1rem; }
    header .wrap { display: flex; align-items: center; justify-content: space-between; min-height: 64px; border-bottom: 1px solid #e5e5ea; }
    .brand { font-weight: 700; color: inherit; text-decoration: none; }
    header nav a { display: inline-flex; align-items: center; min-height: 44px; padding: 0 8px; color: #1d1d1f; text-decoration: none; }
    article { max-width: 66ch; margin: 0 auto; padding: 56px 24px; }
    h1 { font-size: clamp(2rem, 1.3rem + 2.8vw, 3rem); line-height: 1.12; letter-spacing: -0.015em; margin: 0 0 16px; }
    .meta { color: #6e6e73; margin: 0 0 32px; }
    .cover { width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 12px; background: #ececef; margin: 0 0 32px; }
    h2 { font-size: 1.5rem; margin: 40px 0 12px; }
    blockquote { margin: 32px 0; padding: 0 0 0 20px; border-left: 3px solid #2457c5; font-style: italic; color: #3a3a3c; }
    .more { max-width: 66ch; margin: 0 auto; padding: 0 24px 64px; border-top: 1px solid #e5e5ea; }
    .more ul { list-style: none; padding: 0; display: grid; gap: 4px; }
    .more a { display: inline-flex; min-height: 44px; align-items: center; }
    footer { text-align: center; padding: 24px; color: #6e6e73; font-size: 0.9rem; }
  </style>
</head>
<body>
  <header><div class="wrap"><a class="brand" href="#">Field Notes</a><nav aria-label="Menu"><a href="#">Articles</a><a href="#">About</a></nav></div></header>
  <main>
    <article>
      <h1>Why the first five minutes of an outage matter most</h1>
      <p class="meta">By Jordan Lee · 6 December 2026 · 5 minute read</p>
      <img class="cover" src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48+Y9AAWPAsgZErxQAAAAAElFTkSuQmCC" alt="A team at work late in the evening">
      <p>Most outages are decided early. Not fixed, decided: the first five minutes set whether the next two hours are calm or chaotic.</p>
      <h2>Say what you know, and what you do not</h2>
      <p>A short message beats a perfect one. "Customers in the east region cannot connect. We are looking. Next update at 10:15." Everyone can act on that.</p>
      <blockquote>Calm is a decision someone makes out loud.</blockquote>
      <h2>One person writes, one person fixes</h2>
      <p>When the person fixing the problem also answers every question, both jobs suffer. Split them at minute one.</p>
      <h2>Keep a timeline as you go</h2>
      <p>Times and commands, nothing more. The report writes itself afterwards, and nobody has to remember.</p>
    </article>
    <section class="more"><h2>More to read</h2><ul><li><a href="#">Runbooks people actually open</a></li><li><a href="#">The quiet value of a good lab</a></li></ul></section>
  </main>
  <footer>© 2026 Field Notes</footer>
</body>
</html>
`;export{e as default};