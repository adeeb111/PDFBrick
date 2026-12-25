var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Pricing — Ledgerly</title>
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
    header .wrap { display: flex; align-items: center; justify-content: space-between; min-height: 64px; }
    .brand { font-weight: 700; }
    .intro { text-align: center; padding: 56px 0 32px; }
    h1 { font-size: clamp(2rem, 1.4rem + 2.4vw, 2.9rem); letter-spacing: -0.02em; line-height: 1.1; margin: 0 0 12px; }
    .intro p { font-size: 1.1rem; margin: 0 auto; max-width: 48ch; }
    .plans { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; padding: 24px 0 56px; align-items: start; }
    .plan { border: 1px solid #e5e5ea; border-radius: 16px; padding: 28px; display: flex; flex-direction: column; gap: 16px; }
    .plan.best { border-color: #2457c5; box-shadow: 0 12px 32px rgb(36 87 197 / 0.1); }
    .tag { align-self: flex-start; font-size: 0.8rem; font-weight: 600; color: #1b4396; background: #d6e1f7; padding: 2px 10px; border-radius: 999px; }
    .plan h2 { margin: 0; font-size: 1.2rem; }
    .price { font-size: 2.4rem; font-weight: 700; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
    .price small { font-size: 1rem; font-weight: 400; color: #6e6e73; }
    .plan ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
    .plan li::before { content: "✓"; color: #2457c5; font-weight: 700; margin-right: 8px; }
    .faq { max-width: 720px; margin: 0 auto; padding: 0 0 64px; }
    .faq h2 { text-align: center; font-size: 1.6rem; }
    details { border-bottom: 1px solid #e5e5ea; }
    summary { min-height: 56px; display: flex; align-items: center; cursor: pointer; font-weight: 600; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    summary::after { content: "+"; margin-left: auto; font-size: 1.4rem; color: #6e6e73; }
    details[open] summary::after { content: "−"; }
    details p { margin: 0 0 16px; }
    footer { padding: 24px 0; color: #6e6e73; font-size: 0.9rem; border-top: 1px solid #e5e5ea; }
    @media (max-width: 820px) { .plans { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <header><div class="wrap"><span class="brand">Ledgerly</span><a class="button quiet" href="#">Sign in</a></div></header>
  <main class="wrap">
    <section class="intro"><h1>Simple prices. No surprises.</h1><p class="muted">Every plan has unlimited invoices and a 30-day free trial. Change or cancel any time.</p></section>
    <section class="plans" aria-label="Plans">
      <div class="plan"><h2>Starter</h2><div class="price">$0 <small>a month</small></div><p class="muted">For freelancers getting started.</p><ul><li>1 user</li><li>Invoices and quotes</li><li>Bank import</li></ul><a class="button quiet" href="#">Start free</a></div>
      <div class="plan best"><span class="tag">Most chosen</span><h2>Team</h2><div class="price">$19 <small>a month</small></div><p class="muted">For small teams who bill every week.</p><ul><li>5 users</li><li>Recurring invoices</li><li>Reminders that send themselves</li><li>Reports</li></ul><a class="button" href="#">Try Team free</a></div>
      <div class="plan"><h2>Business</h2><div class="price">$49 <small>a month</small></div><p class="muted">For firms with many clients.</p><ul><li>Unlimited users</li><li>Approvals</li><li>Priority help</li></ul><a class="button quiet" href="#">Talk to us</a></div>
    </section>
    <section class="faq">
      <h2>Questions</h2>
      <details><summary>Can I change plans later?</summary><p>Yes. The new price starts on your next bill, and you keep everything you made.</p></details>
      <details><summary>Do you charge per invoice?</summary><p>No. Every plan sends as many invoices as you need.</p></details>
      <details><summary>What happens after the trial?</summary><p>We ask before charging anything. If you do nothing, your account moves to Starter.</p></details>
    </section>
  </main>
  <footer><div class="wrap">Prices in Canadian dollars, before tax.</div></footer>
</body>
</html>
`;export{e as default};