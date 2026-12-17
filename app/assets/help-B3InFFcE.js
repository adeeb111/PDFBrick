var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Set up your router — Help</title>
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
    header { border-bottom: 1px solid #e5e5ea; }
    header .wrap { display: flex; align-items: center; justify-content: space-between; min-height: 64px; gap: 16px; }
    .brand { font-weight: 700; color: inherit; text-decoration: none; }
    .search { display: flex; gap: 8px; }
    .search input { font: inherit; min-height: 44px; padding: 0 12px; border: 1px solid #d1d1d6; border-radius: 10px; width: min(280px, 50vw); }
    .layout { display: grid; grid-template-columns: 220px 1fr; gap: 48px; padding-top: 40px; padding-bottom: 64px; }
    nav h2 { font-size: 0.8rem; text-transform: uppercase; letter-spacing: 0.08em; color: #6e6e73; margin: 0 0 8px; }
    nav ul { list-style: none; margin: 0 0 24px; padding: 0; }
    nav a { display: flex; align-items: center; min-height: 40px; padding: 0 10px; border-radius: 8px; color: #1d1d1f; text-decoration: none; }
    nav a[aria-current="page"] { background: #f5f5f7; color: #2457c5; font-weight: 600; }
    article { max-width: 68ch; }
    h1 { font-size: clamp(1.9rem, 1.4rem + 2vw, 2.5rem); line-height: 1.15; margin: 0 0 12px; }
    .lead { font-size: 1.1rem; }
    ol.steps { counter-reset: s; list-style: none; padding: 0; margin: 24px 0; }
    ol.steps li { counter-increment: s; position: relative; padding: 0 0 20px 48px; }
    ol.steps li::before { content: counter(s); position: absolute; left: 0; top: 0; width: 32px; height: 32px; border-radius: 50%; background: #d6e1f7; color: #1b4396; font-weight: 700; display: grid; place-items: center; }
    .note { border: 1px solid #e5e5ea; background: #f5f5f7; border-radius: 12px; padding: 16px 20px; margin: 24px 0; }
    code { font-family: ui-monospace, Menlo, Consolas, monospace; background: #f5f5f7; padding: 2px 6px; border-radius: 6px; }
    .helpful { display: flex; align-items: center; gap: 12px; margin-top: 40px; padding-top: 24px; border-top: 1px solid #e5e5ea; }
    @media (max-width: 760px) { .layout { grid-template-columns: 1fr; gap: 24px; } nav ul { display: flex; flex-wrap: wrap; gap: 4px; } }
  </style>
</head>
<body>
  <header><div class="wrap"><a class="brand" href="#">Help centre</a><form class="search" role="search" action="#"><input type="search" aria-label="Search help" placeholder="Search help"><button class="button" type="submit">Search</button></form></div></header>
  <div class="wrap layout">
    <nav aria-label="Topics">
      <h2>Getting started</h2>
      <ul><li><a href="#" aria-current="page">Set up your router</a></li><li><a href="#">Connect a device</a></li><li><a href="#">Change the Wi-Fi password</a></li></ul>
      <h2>Fixing problems</h2>
      <ul><li><a href="#">No internet</a></li><li><a href="#">Slow Wi-Fi</a></li><li><a href="#">Reset to factory settings</a></li></ul>
    </nav>
    <article>
      <h1>Set up your router</h1>
      <p class="lead muted">About 10 minutes. You need the router, its power cable and the card in the box.</p>
      <ol class="steps">
        <li><b>Plug it in.</b> Connect the grey cable to the wall socket and the power cable to a plug. Wait until the light is steady white.</li>
        <li><b>Join its Wi-Fi.</b> On your phone or computer, choose the network printed on the card and type its password.</li>
        <li><b>Open the setup page.</b> Go to <code>192.168.1.1</code> in a browser and follow the three short screens.</li>
        <li><b>Choose your own password.</b> Pick one you will remember; the card's password stops working.</li>
      </ol>
      <div class="note"><b>The light is orange?</b> The router cannot reach the internet. Check the grey cable, then restart the router by unplugging it for ten seconds.</div>
      <div class="helpful"><span>Was this page helpful?</span><button class="button quiet" type="button">Yes</button><button class="button quiet" type="button">No</button></div>
    </article>
  </div>
</body>
</html>
`;export{e as default};