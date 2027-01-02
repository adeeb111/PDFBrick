var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Clearline Plumbing — Ottawa</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #1d1d1f; line-height: 1.55; }
    .wrap { max-width: 1040px; margin: 0 auto; padding: 0 24px; }
    .top { background: #1d1d1f; color: #fff; font-size: 14px; padding: 8px 0; }
    .top .wrap { display: flex; justify-content: space-between; }
    .nav { display: flex; justify-content: space-between; align-items: center; padding: 18px 0; border-bottom: 1px solid #e5e5ea; }
    .brand { font-weight: 700; font-size: 20px; }
    .nav a { color: #1d1d1f; text-decoration: none; margin-left: 20px; }
    .hero { padding: 56px 0; }
    .hero h1 { font-size: 40px; line-height: 1.12; margin: 0 0 12px; max-width: 640px; }
    .hero p { font-size: 18px; color: #515154; max-width: 560px; margin: 0 0 24px; }
    .button { display: inline-block; background: #2457c5; color: #fff; padding: 12px 20px; border-radius: 8px; text-decoration: none; font-weight: 600; border: 0; font: inherit; cursor: pointer; }
    .services { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; padding: 8px 0 56px; }
    .service { border: 1px solid #e5e5ea; border-radius: 12px; padding: 22px; }
    .service h3 { margin: 0 0 6px; font-size: 18px; }
    .service p { margin: 0; color: #515154; }
    .why { background: #f5f5f7; padding: 48px 0; }
    .why ul { list-style: none; padding: 0; margin: 16px 0 0; display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 32px; }
    .why li::before { content: "✓  "; color: #2457c5; font-weight: 700; }
    .contact { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; padding: 56px 0; }
    form { display: grid; gap: 12px; }
    label { font-size: 14px; color: #515154; display: grid; gap: 4px; }
    input, textarea { font: inherit; padding: 10px 12px; border: 1px solid #d1d1d6; border-radius: 8px; }
    footer { border-top: 1px solid #e5e5ea; padding: 24px 0; color: #8e8e93; font-size: 14px; }
    @media (max-width: 760px) {
      .services, .contact, .why ul { grid-template-columns: 1fr; }
      .hero h1 { font-size: 30px; }
      .top .wrap { flex-direction: column; gap: 2px; }
    }
  </style>
</head>
<body>
  <div class="top"><div class="wrap"><span>Open 7 days · 7 am to 9 pm</span><span>Call 613 555 0142</span></div></div>
  <div class="wrap">
    <nav class="nav">
      <span class="brand">Clearline Plumbing</span>
      <span><a href="#services">Services</a><a href="#contact">Contact</a></span>
    </nav>
    <section class="hero">
      <h1>Leaks fixed today. Prices agreed before we start.</h1>
      <p>Licensed plumbers for homes and small businesses across Ottawa and Gatineau.</p>
      <a class="button" href="#contact">Book a visit</a>
    </section>
    <section class="services" id="services">
      <div class="service"><h3>Repairs</h3><p>Leaks, clogs, taps and toilets.</p></div>
      <div class="service"><h3>Water heaters</h3><p>Repair and same-week installs.</p></div>
      <div class="service"><h3>Renovations</h3><p>Kitchens and bathrooms, start to finish.</p></div>
    </section>
  </div>
  <section class="why">
    <div class="wrap">
      <h2>Why neighbours call us</h2>
      <ul>
        <li>Fixed price, in writing</li>
        <li>2-year warranty on work</li>
        <li>Clean-up included</li>
        <li>Licensed and insured</li>
      </ul>
    </div>
  </section>
  <div class="wrap">
    <section class="contact" id="contact">
      <div>
        <h2>Tell us what is wrong</h2>
        <p>We answer within the hour during opening times.</p>
        <p>12 Bank Street, Ottawa ON</p>
      </div>
      <form action="#" method="post">
        <label>Name <input name="name"></label>
        <label>Phone <input name="phone" type="tel"></label>
        <label>What happened <textarea name="message" rows="4"></textarea></label>
        <button class="button" type="submit">Send</button>
      </form>
    </section>
  </div>
  <footer><div class="wrap">© 2026 Clearline Plumbing Ltd.</div></footer>
</body>
</html>
`;export{e as default};