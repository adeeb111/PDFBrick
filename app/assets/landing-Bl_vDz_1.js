var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Northwind — Notes that stay yours</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1d1d1f; background: #fff; line-height: 1.55; }
    .wrap { max-width: 1080px; margin: 0 auto; padding: 0 24px; }
    .nav { display: flex; align-items: center; justify-content: space-between; padding: 18px 0; }
    .brand { font-weight: 700; font-size: 18px; letter-spacing: -0.01em; }
    .nav a { color: #1d1d1f; text-decoration: none; margin-left: 22px; font-size: 15px; }
    .hero { display: grid; grid-template-columns: 1.1fr 1fr; gap: 48px; align-items: center; padding: 64px 0 72px; }
    .hero h1 { font-size: 48px; line-height: 1.08; letter-spacing: -0.02em; margin: 0 0 16px; }
    .hero p { font-size: 19px; color: #515154; margin: 0 0 28px; }
    .button { display: inline-block; background: #2457c5; color: #fff; padding: 13px 22px; border-radius: 10px; text-decoration: none; font-weight: 600; }
    .button.ghost { background: transparent; color: #1d1d1f; border: 1px solid #d1d1d6; margin-left: 10px; }
    .shot { aspect-ratio: 4 / 3; border-radius: 16px; background: linear-gradient(160deg, #f5f5f7, #e8e8ed); border: 1px solid #e5e5ea; display: grid; place-items: center; color: #8e8e93; }
    .features { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; padding: 24px 0 72px; }
    .feature { padding: 24px; border: 1px solid #e5e5ea; border-radius: 14px; }
    .feature svg { width: 28px; height: 28px; stroke: #2457c5; fill: none; stroke-width: 2; }
    .feature h3 { margin: 12px 0 6px; font-size: 18px; }
    .feature p { margin: 0; color: #515154; }
    .price { background: #f5f5f7; padding: 64px 0; text-align: center; }
    .price h2 { font-size: 32px; margin: 0 0 8px; }
    .price .amount { font-size: 44px; font-weight: 700; margin: 16px 0; }
    footer { padding: 28px 0; color: #8e8e93; font-size: 14px; }
    @media (max-width: 760px) {
      .hero { grid-template-columns: 1fr; padding: 32px 0 40px; }
      .hero h1 { font-size: 34px; }
      .features { grid-template-columns: 1fr; }
      .nav a { margin-left: 14px; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <nav class="nav">
      <span class="brand">Northwind</span>
      <span><a href="#features">Features</a><a href="#price">Price</a></span>
    </nav>
    <section class="hero">
      <div>
        <h1>Notes that stay yours.</h1>
        <p>Write, sort and find everything on your own computer. No account, no cloud, no waiting.</p>
        <a class="button" href="#price">Download free</a><a class="button ghost" href="#features">See how</a>
      </div>
      <div class="shot">Product picture</div>
    </section>
    <section class="features" id="features">
      <div class="feature">
        <svg viewBox="0 0 24 24"><path d="M12 3l7 4v5c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V7z"/></svg>
        <h3>Private</h3>
        <p>Your notes never leave this PC.</p>
      </div>
      <div class="feature">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <h3>Fast search</h3>
        <p>Find any word in a blink.</p>
      </div>
      <div class="feature">
        <svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
        <h3>Tidy</h3>
        <p>Folders, tags and pins.</p>
      </div>
    </section>
  </div>
  <section class="price" id="price">
    <div class="wrap">
      <h2>One price. Yours forever.</h2>
      <p>Every update included.</p>
      <div class="amount">$0</div>
      <a class="button" href="#">Download for Windows</a>
    </div>
  </section>
  <footer class="wrap">© 2026 Northwind. Made with care.</footer>
</body>
</html>
`;export{e as default};