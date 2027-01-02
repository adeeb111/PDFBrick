var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Harbour Bakery — opening soon</title>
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
    body { min-height: 100vh; display: grid; place-items: center; background: #faf7f2; }
    main { max-width: 560px; padding: 48px 24px; text-align: center; }
    .badge { display: inline-block; font-size: 0.85rem; font-weight: 600; color: #1b4396; background: #d6e1f7; padding: 4px 12px; border-radius: 999px; margin: 0 0 20px; }
    h1 { font-size: clamp(2.2rem, 1.4rem + 3.4vw, 3.4rem); line-height: 1.08; letter-spacing: -0.02em; margin: 0 0 16px; }
    p { font-size: 1.1rem; margin: 0 auto 28px; max-width: 44ch; }
    form { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
    label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    input { font: inherit; min-height: 44px; padding: 0 14px; border: 1px solid #d1d1d6; border-radius: 10px; width: min(300px, 100%); background: #fff; }
    .small { margin-top: 16px; }
    .where { margin-top: 40px; }
  </style>
</head>
<body>
  <main>
    <span class="badge">Opening 1 March 2027</span>
    <h1>Fresh bread on Harbour Street, from 7 every morning.</h1>
    <p class="muted">Sourdough, croissants and good coffee. Leave your email and we will tell you the day we open, with a free coffee for the first week.</p>
    <form action="#" method="post"><label for="email">Email</label><input id="email" name="email" type="email" placeholder="you@example.com" autocomplete="email" required><button class="button" type="submit">Tell me</button></form>
    <p class="small muted">One email when we open. Nothing else.</p>
    <p class="where muted">24 Harbour Street · <a href="#">Instagram</a></p>
  </main>
</body>
</html>
`;export{e as default};