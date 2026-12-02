// Compute: a picture of a diagram read back into boxes, lines and text - image maths only, nothing sent. Ported from
// topogram's TopoDraw (src/page/27f_draw_compute.part, cpPlan) with Adeeb's permission (types in compute-plan.d.ts).
// Two PDFBrick changes, each marked "PDFBrick:": thick frames are taken whole, and the gap inside a ring of linked
// boxes is not read as one more box. Worth carrying back to topogram.
// Boxes: filled shapes (what stays after thin strokes are worn away) and outlined ones (background they close in); round
// ones told apart by how much of their frame they fill. Lines: the thin strokes left once boxes and text are taken out,
// with their two far ends; an end at a box joins it, a thick end is an arrow head. Text comes from OCR words given in.
// cpPlan(px, W, H, words) -> {W, H, boxes, zones, links, lines, texts}; px: RGBA, words: [{x, y, w, h, text}]
export function cpPlan(px, W, H, words, budget){
  const N = W * H, idx = (x, y) => y * W + x, T0 = performance.now(), LIMIT = budget || 8000;
  // a busy picture (a photo, a screenshot of a page) is given up on, never left to hang the window: 8 s, 6000 strokes
  const chk = () => { if (performance.now() - T0 > LIMIT) throw new Error("cp-timeout"); };
  // the background: the commonest colour along the edges (quantised)
  const hist = new Map(); const q = i => ((px[i * 4] >> 4) << 8) | ((px[i * 4 + 1] >> 4) << 4) | (px[i * 4 + 2] >> 4);
  for (let x = 0; x < W; x++) { [0, H - 1].forEach(y => { const k = q(idx(x, y)); hist.set(k, (hist.get(k) || 0) + 1); }); }
  for (let y = 0; y < H; y++) { [0, W - 1].forEach(x => { const k = q(idx(x, y)); hist.set(k, (hist.get(k) || 0) + 1); }); }
  let bk = 0xfff, bn = -1; hist.forEach((n, k) => { if (n > bn) { bn = n; bk = k; } });
  const BG = [((bk >> 8) & 15) * 16 + 8, ((bk >> 4) & 15) * 16 + 8, (bk & 15) * 16 + 8];
  const fg = new Uint8Array(N);
  for (let i = 0; i < N; i++) { const d = Math.max(Math.abs(px[i * 4] - BG[0]), Math.abs(px[i * 4 + 1] - BG[1]), Math.abs(px[i * 4 + 2] - BG[2])); fg[i] = d > 42 ? 1 : 0; }
  // the words found by text recognition are taken out before shapes are looked for (a letter is not a line)
  const txt = new Uint8Array(N);
  (words || []).forEach(w => { for (let y = Math.max(0, Math.floor(w.y) - 1); y < Math.min(H, Math.ceil(w.y + w.h) + 1); y++)
    for (let x = Math.max(0, Math.floor(w.x) - 1); x < Math.min(W, Math.ceil(w.x + w.w) + 1); x++) txt[idx(x, y)] = 1; });
  // connected regions of a mask (4-neighbours): [{n, x0, y0, x1, y1, px: Int32Array of indexes}]
  function regions(mask, want){
    const seen = new Uint8Array(N), out = [], st = new Int32Array(N);
    for (let s = 0; s < N; s++) { if (!mask[s] || seen[s]) continue;
      let sp = 0, n = 0, x0 = W, y0 = H, x1 = -1, y1 = -1; st[sp++] = s; seen[s] = 1; const got = [];
      while (sp) { const i = st[--sp], x = i % W, y = (i / W) | 0; n++; got.push(i);
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && mask[i - 1] && !seen[i - 1]) { seen[i - 1] = 1; st[sp++] = i - 1; }
        if (x < W - 1 && mask[i + 1] && !seen[i + 1]) { seen[i + 1] = 1; st[sp++] = i + 1; }
        if (y > 0 && mask[i - W] && !seen[i - W]) { seen[i - W] = 1; st[sp++] = i - W; }
        if (y < H - 1 && mask[i + W] && !seen[i + W]) { seen[i + W] = 1; st[sp++] = i + W; } }
      const r = {n, x0, y0, x1, y1, w: x1 - x0 + 1, h: y1 - y0 + 1, px: got};
      if (!want || want(r)) out.push(r); }
    return out;
  }
  // 1. filled shapes: the pixels whose whole 7 x 7 neighbourhood is ink (thin strokes and text wear away)
  const R = 3, ii = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += fg[idx(x, y)]; ii[(y + 1) * (W + 1) + x + 1] = ii[y * (W + 1) + x + 1] + row; } }
  const box = (x0, y0, x1, y1) => ii[(y1 + 1) * (W + 1) + x1 + 1] - ii[y0 * (W + 1) + x1 + 1] - ii[(y1 + 1) * (W + 1) + x0] + ii[y0 * (W + 1) + x0];
  const solid = new Uint8Array(N), full = (2 * R + 1) * (2 * R + 1);
  for (let y = R; y < H - R; y++) for (let x = R; x < W - R; x++) if (box(x - R, y - R, x + R, y + R) === full) solid[idx(x, y)] = 1;
  chk();
  const shapes = [];
  regions(solid, r => r.w + 2 * R >= 22 && r.h + 2 * R >= 16 && r.n >= 250).forEach(r => {
    const x0 = r.x0 - R, y0 = r.y0 - R, w = r.w + 2 * R, h = r.h + 2 * R;
    const fill = (r.n + 2 * R * (r.w + r.h)) / (w * h);
    if (fill < .55) return;                                   /* a blob, not a shape */
    shapes.push({x: x0, y: y0, w, h, how: "filled", round: fill < .86 && cornersEmpty(solid, r.x0, r.y0, r.x1, r.y1), px: r.px}); });
  // 2. outlined shapes: background closed in by ink (not reachable from the picture's edge)
  const bgm = new Uint8Array(N); for (let i = 0; i < N; i++) bgm[i] = fg[i] && !txt[i] ? 0 : 1;
  const outside = new Uint8Array(N), st = new Int32Array(N); let sp = 0;
  const push = i => { if (bgm[i] && !outside[i]) { outside[i] = 1; st[sp++] = i; } };
  for (let x = 0; x < W; x++) { push(idx(x, 0)); push(idx(x, H - 1)); } for (let y = 0; y < H; y++) { push(idx(0, y)); push(idx(W - 1, y)); }
  while (sp) { const i = st[--sp], x = i % W; if (x > 0) push(i - 1); if (x < W - 1) push(i + 1); if (i >= W) push(i - W); if (i < N - W) push(i + W); }
  const hole = new Uint8Array(N); for (let i = 0; i < N; i++) hole[i] = bgm[i] && !outside[i] ? 1 : 0;
  // a frame's inside fills its frame (a rectangle, about 0.9 and up with the text taken out) or an ellipse's share of it
  // (pi / 4); the gaps between lines and boxes (triangles, odd shapes) do neither
  regions(hole, r => r.w >= 18 && r.h >= 12 && r.n >= 200).forEach(r => {
    const fill = r.n / (r.w * r.h), round = fill >= .68 && fill < .86 && cornersEmpty(hole, r.x0, r.y0, r.x1, r.y1) && ellipseLike(r);
    if (fill < .86 && !round) return;
    const b = {x: r.x0 - 2, y: r.y0 - 2, w: r.w + 4, h: r.h + 4, how: "outline", round, px: r.px};
    if (shapes.some(s => s.how === "filled" && inside(b, s, 6))) return;    /* the light middle of a filled shape */
    shapes.push(b); });
  // PDFBrick: the gap closed in by a ring of linked boxes is not a box. It overlaps those boxes' corners without
  // holding them, which no drawn shape does; the bigger of two such shapes goes
  const cross = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h && !inside(a, b, 2) && !inside(b, a, 2);
  for (let k = shapes.length - 1; k >= 0; k--) { const s = shapes[k];
    if (s.how === "outline" && shapes.some(t => t !== s && t.w * t.h < s.w * s.h && cross(s, t))) shapes.splice(k, 1); }
  // a shape with others inside it is an area (a group), drawn behind them
  shapes.forEach(s => { s.kids = shapes.filter(t => t !== s && inside(t, s, 2)).length; });
  const boxes = shapes.filter(s => !s.kids), zones = shapes.filter(s => s.kids);
  // the colours: the shape's frame and its inside
  const colAt = (xs, ys) => { const m = new Map(); xs.forEach((x, k) => { const y = ys[k]; if (x < 0 || y < 0 || x >= W || y >= H) return; const i = idx(x | 0, y | 0);
    if (!fg[i]) return; const key = ((px[i * 4] >> 3) << 10) | ((px[i * 4 + 1] >> 3) << 5) | (px[i * 4 + 2] >> 3); m.set(key, (m.get(key) || 0) + 1); });
    let best = null, bn2 = 0; m.forEach((n, k) => { if (n > bn2) { bn2 = n; best = k; } });
    return best == null ? null : "#" + [(best >> 10) & 31, (best >> 5) & 31, best & 31].map(v => (v * 8 + 4).toString(16).padStart(2, "0")).join(""); };
  shapes.forEach(s => { const xs = [], ys = [];
    for (let k = 0; k <= 20; k++) { xs.push(s.x + 2 + (s.w - 4) * k / 20, s.x + 2 + (s.w - 4) * k / 20); ys.push(s.y + 1, s.y + s.h - 2); }
    s.line = colAt(xs, ys);
    if (s.how === "outline") s.fill = "#" + BG.map(v => Math.min(255, v).toString(16).padStart(2, "0")).join("");     /* its inside is the background */
    if (s.how === "filled") { const fx = [], fy = []; for (let k = 1; k < 10; k++) { fx.push(s.x + s.w * k / 10, s.x + s.w * k / 10); fy.push(s.y + s.h * .3, s.y + s.h * .7); } s.fill = colAt(fx, fy); } });
  // 3. lines: what ink is left outside the shapes (their frame too) and the words
  const taken = new Uint8Array(N);
  // PDFBrick: a thick frame (a bold box, a picture drawn small and read big) is taken whole, not just its inner 3 px,
  // so the lines leaving it stay apart instead of joining round the frame into one ring
  const frame = s => { if (s.how !== "outline") return 0; let t = 0;
    const walk = (x, y, dx, dy) => { let k = 0; while (k < 14 && x + dx * k >= 0 && y + dy * k >= 0 && x + dx * k < W && y + dy * k < H && fg[idx(x + dx * k, y + dy * k)]) k++; t = Math.max(t, k); };
    const mx = (s.x + s.w / 2) | 0, my = (s.y + s.h / 2) | 0;
    walk(mx, s.y + 1, 0, -1); walk(mx, s.y + s.h - 1, 0, 1); walk(s.x + 1, my, -1, 0); walk(s.x + s.w - 1, my, 1, 0); return t; };
  shapes.forEach(s => { const pad = s.kids ? 0 : Math.max(3, frame(s) + 1);
    if (s.kids) { for (let x = s.x - 3; x <= s.x + s.w + 3; x++) for (const y of [s.y, s.y + s.h]) for (let d = -3; d <= 3; d++) mark(x, y + d);
      for (let y = s.y - 3; y <= s.y + s.h + 3; y++) for (const x of [s.x, s.x + s.w]) for (let d = -3; d <= 3; d++) mark(x + d, y); return; }
    for (let y = s.y - pad; y <= s.y + s.h + pad; y++) for (let x = s.x - pad; x <= s.x + s.w + pad; x++) mark(x, y); });
  function mark(x, y){ x |= 0; y |= 0; if (x >= 0 && y >= 0 && x < W && y < H) taken[idx(x, y)] = 1; }
  const ink = new Uint8Array(N); for (let i = 0; i < N; i++) ink[i] = fg[i] && !taken[i] && !txt[i] ? 1 : 0;
  // each stroke thinned to a one-pixel skeleton; its ends (an arrow head's tips counted once) paired by the straight runs
  // of ink between them - two lines from the same box (a V) or two that cross (an X) come out as two; a stroke with two
  // ends only (an elbow connector) joins them whatever its path
  const segs = [];
  chk();
  const strokes = regions(ink, r => Math.max(r.w, r.h) >= 4);
  if (strokes.length > 6000) throw new Error("cp-busy");
  strokes.forEach(r => { chk();
    const thick = r.n / Math.max(1, Math.hypot(r.w, r.h));
    if (thick > 9 && Math.max(r.w, r.h) < 60) return;          /* a smudge or a block of letters, not a stroke */
    const bw = r.w + 2, bh = r.h + 2, M = new Uint8Array(bw * bh), at = (x, y) => (y - r.y0 + 1) * bw + (x - r.x0 + 1);
    r.px.forEach(i => { M[at(i % W, (i / W) | 0)] = 1; });
    const col = colAt(r.px.filter((_, k) => k % 7 === 0).map(i => i % W), r.px.filter((_, k) => k % 7 === 0).map(i => (i / W) | 0));
    const sk = thin(M, bw, bh), ends = [];
    for (let y = 1; y < bh - 1; y++) for (let x = 1; x < bw - 1; x++) { const i = y * bw + x; if (!sk[i]) continue;
      let nb = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && sk[i + dy * bw + dx]) nb++;
      if (nb === 1) ends.push([x + r.x0 - 1, y + r.y0 - 1]); }
    let cx = 0, cy = 0; r.px.forEach(i => { cx += i % W; cy += (i / W) | 0; }); cx /= r.n; cy /= r.n;
    const E2 = [];                                             /* ends within 12 px are one (the outermost kept) */
    ends.sort((p, q2) => Math.hypot(q2[0] - cx, q2[1] - cy) - Math.hypot(p[0] - cx, p[1] - cy))
      .forEach(e => { if (!E2.some(f => Math.hypot(f[0] - e[0], f[1] - e[1]) < 12)) E2.push(e); });
    const ink2 = (x, y) => { for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= r.x0 && X <= r.x1 && Y >= r.y0 && Y <= r.y1 && M[at(X, Y)]) return true; } return false; };
    const cover = (p, q2) => { const L = Math.hypot(q2[0] - p[0], q2[1] - p[1]), n = Math.max(2, Math.ceil(L / 2)); let ok = 0;
      for (let k = 0; k <= n; k++) if (ink2(Math.round(p[0] + (q2[0] - p[0]) * k / n), Math.round(p[1] + (q2[1] - p[1]) * k / n))) ok++; return ok / (n + 1); };
    const far = (ax, ay) => { let b2 = r.px[0], bd = -1; r.px.forEach(i => { const d = (i % W - ax) ** 2 + (((i / W) | 0) - ay) ** 2; if (d > bd) { bd = d; b2 = i; } }); return [b2 % W, (b2 / W) | 0]; };
    const add = (p, q2) => { const len = Math.hypot(q2[0] - p[0], q2[1] - p[1]); if (len >= 3) segs.push({a: p, b: q2, len, n: Math.round(len * Math.min(thick, 4)), thick, px: r.px, col}); };
    if (E2.length <= 2) { const e1 = E2[0] || far(cx, cy), e2 = E2[1] || far(e1[0], e1[1]); add(e1, e2); return; }
    const pairs = [];
    for (let i = 0; i < E2.length; i++) for (let j = i + 1; j < E2.length; j++) { const c = cover(E2[i], E2[j]); if (c >= .92) pairs.push([Math.hypot(E2[j][0] - E2[i][0], E2[j][1] - E2[i][1]), i, j]); }
    pairs.sort((p, q2) => q2[0] - p[0]);
    const deg = E2.map(() => 0), onLine = (i, j, k) => { const A = E2[i], B = E2[j], P = E2[k], L = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
      return Math.abs((P[0] - A[0]) * (B[1] - A[1]) - (P[1] - A[1]) * (B[0] - A[0])) / L < 6; };
    pairs.forEach(([, i, j]) => { if (deg[i] && deg[j]) return; if (E2.some((_, k) => k !== i && k !== j && onLine(i, j, k) && deg[k])) return; deg[i]++; deg[j]++; add(E2[i], E2[j]); });
  });
  // dashes: short pieces in a row become one line
  segs.sort((p, q2) => q2.len - p.len);
  const used = new Set(), lines = [];
  if (segs.length > 4000) throw new Error("cp-busy");
  segs.forEach((s, k) => { chk(); if (used.has(k)) return; used.add(k); let a = s.a, b = s.b, grew = true, n = s.n, parts = 1;
    while (grew) { grew = false;
      segs.forEach((t, j) => { if (used.has(j)) return; const dir = [b[0] - a[0], b[1] - a[1]], L = Math.hypot(...dir) || 1;
        for (const [p, q2] of [[t.a, t.b], [t.b, t.a]]) {
          const db = Math.hypot(p[0] - b[0], p[1] - b[1]), da = Math.hypot(q2[0] - a[0], q2[1] - a[1]);
          const cos = ((q2[0] - p[0]) * dir[0] + (q2[1] - p[1]) * dir[1]) / (L * (Math.hypot(q2[0] - p[0], q2[1] - p[1]) || 1));
          if (db <= 16 && cos > .9) { b = q2; used.add(j); grew = true; n += t.n; parts++; return; }
          if (da <= 16 && cos > .9) { a = p; used.add(j); grew = true; n += t.n; parts++; return; } } }); }
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len >= 24) lines.push({a, b, len, dash: parts >= 3 ? "dash" : "", col: s.col, px: s.px}); });
  // a line cut by its label (or a wide dash gap): two pieces on one straight line, up to 70 px apart, become one
  for (let again = true; again;) { again = false; chk();
    outer: for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) { const P = lines[i], Q = lines[j];
      const off = (L, p) => { const dx = L.b[0] - L.a[0], dy = L.b[1] - L.a[1], l = Math.hypot(dx, dy) || 1; return Math.abs((p[0] - L.a[0]) * dy - (p[1] - L.a[1]) * dx) / l; };
      const ends = [[P.a, Q.a], [P.a, Q.b], [P.b, Q.a], [P.b, Q.b]].map(([u, v]) => [Math.hypot(u[0] - v[0], u[1] - v[1]), u, v]).sort((x, y) => x[0] - y[0]);
      if (ends[0][0] > 70) continue;
      // the same direction (within 4 degrees) and each piece's end at the gap on the other's line
      const ang = L => Math.atan2(L.b[1] - L.a[1], L.b[0] - L.a[0]), da = Math.abs(((ang(P) - ang(Q)) % Math.PI + Math.PI) % Math.PI);
      if (Math.min(da, Math.PI - da) > .07 || off(P, ends[0][2]) > 5 || off(Q, ends[0][1]) > 5) continue;
      const far = [P.a, P.b, Q.a, Q.b].filter(p => p !== ends[0][1] && p !== ends[0][2]);
      lines[i] = {a: far[0], b: far[1], len: Math.hypot(far[1][0] - far[0][0], far[1][1] - far[0][1]), dash: P.dash || Q.dash, col: P.col, px: P.px.concat(Q.px)};
      lines.splice(j, 1); again = true; break outer; } }
  // ends: at a shape (within 14 px of its frame) -> joined; a thick end -> an arrow head
  const near = p => { let best = null, bd = 15;
    boxes.forEach((s, k) => { const dx = Math.max(s.x - p[0], 0, p[0] - (s.x + s.w)), dy = Math.max(s.y - p[1], 0, p[1] - (s.y + s.h)), d = Math.hypot(dx, dy);
      if (d < bd) { bd = d; best = k; } }); return best; };
  // an arrow head: the stroke much wider just inside its end than along its middle (ink across the line, either side)
  const across = (p, ux, uy, t) => { const x = p[0] + ux * t, y = p[1] + uy * t; let n = 0;
    for (let k = -14; k <= 14; k++) { const X = Math.round(x - uy * k), Y = Math.round(y + ux * k); if (X >= 0 && Y >= 0 && X < W && Y < H && fg[idx(X, Y)] && !txt[idx(X, Y)]) n++; } return n; };
  const headAt = (L, p, q2) => { const d = Math.hypot(q2[0] - p[0], q2[1] - p[1]) || 1, ux = (q2[0] - p[0]) / d, uy = (q2[1] - p[1]) / d;
    let head = 0; for (let t = 2; t <= 14; t += 2) head = Math.max(head, across(p, ux, uy, t));
    const mid = []; for (let f = .3; f <= .7; f += .1) mid.push(across(p, ux, uy, d * f)); mid.sort((x, y) => x - y);
    return head >= Math.max(7, mid[2] * 2.5); };
  const links = [], free = [];
  // an end that stops short (a dashed line's last gap, an arrow head drawn apart) looks on in its own direction, 24 px
  const reach = (p, q2) => { const d = Math.hypot(p[0] - q2[0], p[1] - q2[1]) || 1, ux = (p[0] - q2[0]) / d, uy = (p[1] - q2[1]) / d;
    for (const k of [0, 8, 16, 24]) { const b2 = near([p[0] + ux * k, p[1] + uy * k]); if (b2 != null) return b2; } return null; };
  lines.forEach(L => { const ka = reach(L.a, L.b), kb = reach(L.b, L.a);
    const ha = L.len > 30 && headAt(L, L.a, L.b), hb = L.len > 30 && headAt(L, L.b, L.a);
    const arrow = ha && hb ? "to,from" : hb ? "to" : ha ? "from" : "";
    if (ka != null && kb != null && ka !== kb) links.push({a: "c" + ka, b: "c" + kb, color: L.col, dash: L.dash, arrow, label: "", p: L.a, q: L.b});
    else if (L.len >= 30 || ka != null || kb != null) free.push({a: L.a, b: L.b, color: L.col, arrow, dash: L.dash}); });   /* a short stroke on its own: a letter's bit */
  // four straight lines meeting at their corners (a dashed frame never closes; rounded corners leave a gap) are an area
  const axis = free.map(l => Math.abs(l.a[1] - l.b[1]) <= 4 ? "h" : Math.abs(l.a[0] - l.b[0]) <= 4 ? "v" : "");
  const hs = free.filter((_, k) => axis[k] === "h"), vs = free.filter((_, k) => axis[k] === "v"), gone = new Set();
  const span = l => [Math.min(l.a[0], l.b[0]), Math.min(l.a[1], l.b[1]), Math.max(l.a[0], l.b[0]), Math.max(l.a[1], l.b[1])];
  hs.forEach(t => hs.forEach(bt => { if (t === bt || gone.has(t) || gone.has(bt)) return; const T = span(t), B = span(bt);
    if (B[1] - T[1] < 30 || Math.abs(T[0] - B[0]) > 26 || Math.abs(T[2] - B[2]) > 26) return;
    const l = vs.find(v => { const V = span(v); return !gone.has(v) && Math.abs(V[0] - T[0]) <= 26 && Math.abs(V[1] - T[1]) <= 26 && Math.abs(V[3] - B[1]) <= 26; });
    const r = vs.find(v => { const V = span(v); return v !== l && !gone.has(v) && Math.abs(V[0] - T[2]) <= 26 && Math.abs(V[1] - T[1]) <= 26 && Math.abs(V[3] - B[1]) <= 26; });
    if (!l || !r) return; [t, bt, l, r].forEach(x => gone.add(x));
    zones.push({x: T[0], y: T[1], w: T[2] - T[0], h: B[1] - T[1], line: t.color || "#0a84ff", kids: 1, frame: true}); }));
  for (let k = free.length - 1; k >= 0; k--) if (gone.has(free[k])) free.splice(k, 1);
  // 4. text: words into lines, a line into the shape it sits in, next to a line as its label, or on its own
  const ws = (words || []).filter(w => String(w.text || "").trim()).map(w => Object.assign({}, w, {cx: w.x + w.w / 2, cy: w.y + w.h / 2}));
  ws.sort((p, q2) => p.cy - q2.cy || p.x - q2.x);
  const rows = [];
  ws.forEach(w => { const r = rows.find(r2 => Math.abs(r2.cy - w.cy) < Math.max(r2.h, w.h) * .5 && w.x - (r2.x + r2.w) < r2.h * 1.6 && w.x - (r2.x + r2.w) > -r2.h);
    // the row grows to hold the word, and its centre moves with it, so the next word is tested against the whole row
    if (r) { r.text += " " + w.text; const x1 = Math.max(r.x + r.w, w.x + w.w), y1 = Math.max(r.y + r.h, w.y + w.h); r.y = Math.min(r.y, w.y); r.h = y1 - r.y; r.w = x1 - r.x; r.cy = r.y + r.h / 2; }
    else rows.push({x: w.x, y: w.y, w: w.w, h: w.h, cy: w.cy, text: w.text}); });
  const texts = [];
  rows.forEach(r => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const k = boxes.findIndex(s => cx > s.x && cx < s.x + s.w && cy > s.y && cy < s.y + s.h);
    if (k >= 0) { (boxes[k].lines = boxes[k].lines || []).push(r); return; }
    const z = zones.find(s => !s.label && cx > s.x && cx < s.x + s.w && cy > s.y && cy - s.y < Math.max(40, r.h * 2.5) && r.x - s.x < s.w * .5);
    if (z) { z.label = r.text; return; }                   /* an area's title: in its top band */
    const L = links.find(l => { if (l.label) return false; const dx = l.q[0] - l.p[0], dy = l.q[1] - l.p[1], len = Math.hypot(dx, dy) || 1, t = ((cx - l.p[0]) * dx + (cy - l.p[1]) * dy) / (len * len);
      return t > .15 && t < .85 && Math.abs((cx - l.p[0]) * dy - (cy - l.p[1]) * dx) / len < Math.max(18, r.h * 1.4); });
    if (L) { L.label = r.text; return; }                   /* a line's label: on it (or just beside it), near its middle */
    const t = texts.find(t2 => Math.abs(t2.x - r.x) < r.h * 2 && r.y - (t2.y + t2.h) < r.h * .9 && r.y - (t2.y + t2.h) > -2);
    if (t) { t.text += "\n" + r.text; t.h = r.y + r.h - t.y; t.w = Math.max(t.w, r.w); } else texts.push({x: r.x, y: r.y, w: r.w, h: r.h, text: r.text, sz: r.h * .8}); });
  const plan = {W, H, ptPx: 1, pics: [], skipped: 0,
    boxes: boxes.map((s, k) => ({key: "c" + k, x: s.x, y: s.y, w: s.w, h: s.h, shape: s.round ? "ellipse" : "rect",
      text: (s.lines || []).sort((p, q2) => p.y - q2.y).map(l => l.text).join("\n"), fill: s.fill || undefined, line: s.line || undefined,
      sz: (s.lines || []).length ? Math.max(...s.lines.map(l => l.h)) * .8 : undefined})),
    zones: zones.map(s => ({x: s.x, y: s.y, w: s.w, h: s.h, label: s.label || "", color: s.line || "#0a84ff"})),
    links: links.map(l => ({a: l.a, b: l.b, color: l.color, dash: l.dash, arrow: l.arrow, label: l.label})),
    lines: free.map(l => ({a: l.a, b: l.b, color: l.color || "#000000", arrow: l.arrow})), texts};
  return plan;
  function inside(a, b, m){ return a.x >= b.x - m && a.y >= b.y - m && a.x + a.w <= b.x + b.w + m && a.y + a.h <= b.y + b.h + m && (a.w * a.h) < (b.w * b.h) * .9; }
  // the region's rows follow an ellipse: each row's width close to the ellipse's at that height
  function ellipseLike(r){ const cy = (r.y0 + r.y1) / 2, ry = r.h / 2, rx = r.w / 2, row = new Map(); r.px.forEach(i => { const y = (i / W) | 0; row.set(y, (row.get(y) || 0) + 1); });
    let bad = 0, n = 0; row.forEach((cnt, y) => { const t = (y - cy) / ry; if (Math.abs(t) > .85) return; n++; const want = 2 * rx * Math.sqrt(1 - t * t); if (Math.abs(cnt - want) > Math.max(6, want * .25)) bad++; });
    return n > 4 && bad / n < .2; }
  // Zhang-Suen thinning of a small mask (a stroke's own box)
  function thin(M0, w, h){ const M2 = M0.slice(); let changed = true;
    const nb = (i) => [M2[i - w], M2[i - w + 1], M2[i + 1], M2[i + w + 1], M2[i + w], M2[i + w - 1], M2[i - 1], M2[i - w - 1]];
    while (changed) { changed = false;
      for (const step of [0, 1]) { const del = [];
        for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!M2[i]) continue; const p = nb(i), B = p.reduce((a2, v) => a2 + v, 0);
          if (B < 2 || B > 6) continue; let A = 0; for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) % 8]) A++; if (A !== 1) continue;
          if (step === 0 ? (p[0] * p[2] * p[4] || p[2] * p[4] * p[6]) : (p[0] * p[2] * p[6] || p[0] * p[4] * p[6])) continue; del.push(i); }
        if (del.length) { changed = true; del.forEach(i => { M2[i] = 0; }); } } }
    return M2; }
  function cornersEmpty(mask, x0, y0, x1, y1){ const dx = Math.max(1, ((x1 - x0) * .08) | 0), dy = Math.max(1, ((y1 - y0) * .08) | 0);
    return [[x0 + dx, y0 + dy], [x1 - dx, y0 + dy], [x0 + dx, y1 - dy], [x1 - dx, y1 - dy]].filter(([x, y]) => !mask[idx(x, y)]).length >= 3; }
}
