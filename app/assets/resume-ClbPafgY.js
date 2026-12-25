var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Sam Rivera — Project Manager</title>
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
    .wrap { max-width: 760px; }
    header { padding: 64px 0 32px; border-bottom: 1px solid #e5e5ea; }
    h1 { font-size: clamp(2rem, 1.4rem + 2.4vw, 2.8rem); letter-spacing: -0.02em; line-height: 1.1; margin: 0 0 6px; }
    .role { font-size: 1.15rem; margin: 0 0 16px; }
    .links { display: flex; flex-wrap: wrap; gap: 8px 20px; padding: 0; margin: 0; list-style: none; }
    .links a { display: inline-flex; align-items: center; min-height: 44px; }
    section { padding: 32px 0; border-bottom: 1px solid #e5e5ea; }
    h2 { font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.08em; color: #6e6e73; margin: 0 0 16px; }
    .job { display: grid; grid-template-columns: 140px 1fr; gap: 8px 24px; margin-bottom: 24px; }
    .job:last-child { margin-bottom: 0; }
    .job .when { color: #6e6e73; font-variant-numeric: tabular-nums; }
    .job h3 { margin: 0; font-size: 1.05rem; }
    .job p, .job ul { margin: 4px 0 0; }
    .job ul { padding-left: 18px; }
    .skills { display: flex; flex-wrap: wrap; gap: 8px; padding: 0; margin: 0; list-style: none; }
    .skills li { border: 1px solid #d1d1d6; border-radius: 999px; padding: 4px 12px; }
    footer { padding: 32px 0 64px; }
    @media (max-width: 600px) { .job { grid-template-columns: 1fr; } }
    @media print { .button { display: none; } header { padding-top: 0; } }
  </style>
</head>
<body>
  <main class="wrap">
    <header>
      <h1>Sam Rivera</h1>
      <p class="role muted">Project manager · Building projects, schedules and budgets</p>
      <ul class="links"><li><a href="mailto:sam@example.com">sam@example.com</a></li><li><a href="tel:+16135550199">613 555 0199</a></li><li>Ottawa, Canada</li></ul>
    </header>
    <section>
      <h2>About</h2>
      <p>Twelve years keeping building projects on time and on budget. I like clear plans, calm meetings and paperwork that saves the next person an hour.</p>
    </section>
    <section>
      <h2>Experience</h2>
      <div class="job"><span class="when">2021 – now</span><div><h3>Senior project manager, Riverside Builders</h3><ul><li>Delivered a 40-unit housing project two weeks early and under budget.</li><li>Cut change orders by a third with clearer drawings up front.</li></ul></div></div>
      <div class="job"><span class="when">2016 – 2021</span><div><h3>Project coordinator, Lakeshore Homes</h3><ul><li>Ran schedules for twelve home builds a year.</li><li>Set up the checklist every site uses before handover.</li></ul></div></div>
      <div class="job"><span class="when">2013 – 2016</span><div><h3>Site assistant, Maple Construction</h3><p>Orders, deliveries and the daily site log.</p></div></div>
    </section>
    <section>
      <h2>Skills</h2>
      <ul class="skills"><li>Scheduling</li><li>Budgets</li><li>Contracts</li><li>Site safety</li><li>Team leadership</li><li>Spreadsheets</li><li>Client meetings</li></ul>
    </section>
    <section>
      <h2>Education</h2>
      <div class="job"><span class="when">2009 – 2013</span><div><h3>B.Sc. Construction Management</h3><p class="muted">University of Ottawa</p></div></div>
    </section>
    <footer><a class="button" href="mailto:sam@example.com">Get in touch</a></footer>
  </main>
</body>
</html>
`;export{e as default};