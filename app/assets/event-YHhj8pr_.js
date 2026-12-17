var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Northfield Design Day 2027</title>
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
    header { padding: 20px 0; border-bottom: 1px solid #e5e5ea; }
    header .wrap { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
    .brand { font-weight: 700; }
    .hero { padding: 72px 0 48px; }
    .when { font-weight: 600; color: #2457c5; margin: 0 0 8px; }
    h1 { font-size: clamp(2.2rem, 1.4rem + 3vw, 3.4rem); line-height: 1.1; letter-spacing: -0.02em; margin: 0 0 16px; max-width: 18ch; }
    .hero p { font-size: 1.15rem; max-width: 56ch; margin: 0 0 28px; }
    .row { display: flex; flex-wrap: wrap; gap: 12px; }
    h2 { font-size: 1.6rem; margin: 0 0 20px; }
    section { padding: 48px 0; }
    .schedule { list-style: none; margin: 0; padding: 0; border-top: 1px solid #e5e5ea; }
    .schedule li { display: grid; grid-template-columns: 90px 1fr; gap: 16px; padding: 16px 0; border-bottom: 1px solid #e5e5ea; }
    .schedule time { font-variant-numeric: tabular-nums; font-weight: 600; }
    .schedule b { display: block; }
    .speakers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 24px; }
    .speaker img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 12px; background: #ececef; }
    .speaker h3 { margin: 12px 0 2px; font-size: 1.05rem; }
    .place { background: #f5f5f7; border-radius: 16px; padding: 32px; }
    footer { padding: 32px 0; color: #6e6e73; font-size: 0.9rem; border-top: 1px solid #e5e5ea; }
    @media (max-width: 720px) { .speakers { grid-template-columns: 1fr 1fr; } .schedule li { grid-template-columns: 70px 1fr; } }
  </style>
</head>
<body>
  <header><div class="wrap"><span class="brand">Northfield Design Day</span><a class="button" href="#register">Register</a></div></header>
  <main>
    <section class="hero"><div class="wrap">
      <p class="when">Friday 14 May 2027 · Ottawa</p>
      <h1>One day of talks on making things people enjoy using.</h1>
      <p>Eight short talks, two workshops and lunch with 300 designers and engineers.</p>
      <div class="row"><a class="button" href="#register">Get a ticket · $89</a><a class="button quiet" href="#schedule">See the day</a></div>
    </div></section>
    <section id="schedule"><div class="wrap">
      <h2>The day</h2>
      <ol class="schedule">
        <li><time>9:00</time><div><b>Doors and coffee</b><span class="muted">Main hall</span></div></li>
        <li><time>9:30</time><div><b>Small details, big difference</b><span class="muted">Mira Okafor</span></div></li>
        <li><time>11:00</time><div><b>Workshop: motion that helps</b><span class="muted">Room B · 40 places</span></div></li>
        <li><time>12:30</time><div><b>Lunch</b><span class="muted">Garden terrace</span></div></li>
        <li><time>14:00</time><div><b>Designing for the keyboard</b><span class="muted">Tomás Lindqvist</span></div></li>
        <li><time>16:30</time><div><b>Closing talk and drinks</b><span class="muted">Main hall</span></div></li>
      </ol>
    </div></section>
    <section><div class="wrap">
      <h2>Speakers</h2>
      <div class="speakers">
        <div class="speaker"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48+Y9AAWPAsgZErxQAAAAAElFTkSuQmCC" alt="Mira Okafor"><h3>Mira Okafor</h3><p class="muted">Product designer</p></div>
        <div class="speaker"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48+Y9AAWPAsgZErxQAAAAAElFTkSuQmCC" alt="Tomás Lindqvist"><h3>Tomás Lindqvist</h3><p class="muted">Front-end engineer</p></div>
        <div class="speaker"><img src="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGN48+Y9AAWPAsgZErxQAAAAAElFTkSuQmCC" alt="Asha Rahman"><h3>Asha Rahman</h3><p class="muted">Accessibility lead</p></div>
      </div>
    </div></section>
    <section id="register"><div class="wrap"><div class="place">
      <h2>Where and how</h2>
      <p>Lansdowne Hall, 450 Queen Elizabeth Drive, Ottawa. Step-free entrance, quiet room, live captions for every talk.</p>
      <a class="button" href="mailto:hello@example.com">Register by email</a>
    </div></div></section>
  </main>
  <footer><div class="wrap">© 2027 Northfield Design Day</div></footer>
</body>
</html>
`;export{e as default};