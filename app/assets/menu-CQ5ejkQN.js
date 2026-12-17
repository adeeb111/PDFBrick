var e=`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Saffron House — Menu</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #2b2622; background: #faf7f2; line-height: 1.5; }
    .wrap { max-width: 760px; margin: 0 auto; padding: 0 24px; }
    header { text-align: center; padding: 64px 0 32px; }
    header h1 { font-family: Georgia, serif; font-size: 46px; font-weight: 400; margin: 0; }
    header p { color: #7a6f66; margin: 8px 0 0; }
    .event { background: #2b2622; color: #faf7f2; border-radius: 14px; padding: 22px 26px; margin: 8px 0 40px; display: flex; justify-content: space-between; align-items: center; gap: 16px; }
    .event h2 { margin: 0; font-size: 20px; }
    .event p { margin: 4px 0 0; color: #d8cfc5; }
    .event .when { font-size: 15px; white-space: nowrap; border: 1px solid #6d625a; border-radius: 999px; padding: 6px 14px; }
    section h2.course { font-family: Georgia, serif; font-weight: 400; font-size: 26px; border-bottom: 1px solid #e3dbd0; padding-bottom: 8px; margin: 32px 0 8px; }
    .dish { display: flex; justify-content: space-between; gap: 16px; padding: 12px 0; border-bottom: 1px dashed #e3dbd0; }
    .dish h3 { margin: 0; font-size: 17px; }
    .dish p { margin: 2px 0 0; color: #7a6f66; font-size: 15px; }
    .dish .cost { font-weight: 600; white-space: nowrap; }
    .note { color: #7a6f66; font-size: 14px; text-align: center; padding: 40px 0 64px; }
    @media (max-width: 560px) {
      header h1 { font-size: 34px; }
      .event { flex-direction: column; align-items: flex-start; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <h1>Saffron House</h1>
      <p>Home cooking from Dhaka · 48 Elgin Street</p>
    </header>
    <div class="event">
      <div>
        <h2>Pitha Night</h2>
        <p>Winter rice cakes, sweet and savoury, with live music.</p>
      </div>
      <span class="when">Sat 19 Dec · 6 pm</span>
    </div>
    <section>
      <h2 class="course">To start</h2>
      <div class="dish"><div><h3>Vegetable shingara</h3><p>Pastry, spiced potato, tamarind</p></div><span class="cost">$7</span></div>
      <div class="dish"><div><h3>Fuchka</h3><p>Crisp shells, chickpea, tangy water</p></div><span class="cost">$9</span></div>
    </section>
    <section>
      <h2 class="course">Mains</h2>
      <div class="dish"><div><h3>Kacchi biryani</h3><p>Slow-cooked goat, aromatic rice</p></div><span class="cost">$22</span></div>
      <div class="dish"><div><h3>Shorshe ilish</h3><p>Hilsa in mustard sauce</p></div><span class="cost">$24</span></div>
      <div class="dish"><div><h3>Bhuna khichuri</h3><p>Rice and lentils, egg, pickle</p></div><span class="cost">$16</span></div>
    </section>
    <section>
      <h2 class="course">Sweet</h2>
      <div class="dish"><div><h3>Mishti doi</h3><p>Baked sweet yogurt</p></div><span class="cost">$6</span></div>
    </section>
    <p class="note">Tell us about allergies when you order. Tables of 6 or more: please book.</p>
  </div>
</body>
</html>
`;export{e as default};