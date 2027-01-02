var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Maya Rahman — Design</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Georgia, "Times New Roman", serif; color: #1d1d1f; background: #fbfaf8; line-height: 1.6; }
    .wrap { max-width: 920px; margin: 0 auto; padding: 0 24px; }
    header { padding: 72px 0 40px; }
    .hello { font-family: system-ui, sans-serif; font-size: 14px; letter-spacing: 0.08em; text-transform: uppercase; color: #8e8e93; margin: 0; }
    h1 { font-size: 44px; line-height: 1.15; margin: 12px 0 18px; font-weight: 400; }
    .intro { font-size: 19px; color: #515154; max-width: 620px; margin: 0; }
    .work { display: grid; grid-template-columns: repeat(2, 1fr); gap: 28px; padding: 24px 0 64px; }
    .piece { text-decoration: none; color: inherit; }
    .thumb { aspect-ratio: 4 / 3; background: #ecebe7; border-radius: 6px; margin-bottom: 12px; }
    .piece h3 { margin: 0; font-size: 19px; font-weight: 400; }
    .piece p { margin: 2px 0 0; font-family: system-ui, sans-serif; font-size: 14px; color: #8e8e93; }
    .about { display: grid; grid-template-columns: 1fr 2fr; gap: 32px; padding: 48px 0; border-top: 1px solid #e5e5ea; }
    .about h2 { font-size: 24px; font-weight: 400; margin: 0; }
    .contact { padding: 48px 0 80px; border-top: 1px solid #e5e5ea; }
    .contact a { color: #1d1d1f; font-size: 22px; }
    @media (max-width: 700px) {
      h1 { font-size: 32px; }
      .work, .about { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <p class="hello">Maya Rahman · Designer</p>
      <h1>I design calm, clear things for busy people.</h1>
      <p class="intro">Ten years of brands, apps and printed matter for small teams who care about the details.</p>
    </header>
    <section class="work">
      <a class="piece" href="#"><div class="thumb"></div><h3>Riverside Clinic</h3><p>Brand and signage</p></a>
      <a class="piece" href="#"><div class="thumb"></div><h3>Ledger app</h3><p>Product design</p></a>
      <a class="piece" href="#"><div class="thumb"></div><h3>Monsoon Press</h3><p>Book covers</p></a>
      <a class="piece" href="#"><div class="thumb"></div><h3>Harbour Café</h3><p>Menu and website</p></a>
    </section>
    <section class="about">
      <h2>About</h2>
      <p>I work from Ottawa with clients everywhere. Before going on my own I led design at two studios. I like plain words, good type and a short list.</p>
    </section>
    <section class="contact">
      <p class="hello">Say hello</p>
      <a href="mailto:hello@example.com">hello@example.com</a>
    </section>
  </div>
</body>
</html>
`;export{e as default};