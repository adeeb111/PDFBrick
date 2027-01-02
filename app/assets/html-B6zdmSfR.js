import{t as e}from"./render-CH45e23w.js";var t=e=>e.replace(/[&<>"']/g,e=>({"&":`&amp;`,"<":`&lt;`,">":`&gt;`,'"':`&quot;`,"'":`&#39;`})[e]),n=e=>e.trim().split(/\n{2,}/).filter(Boolean).map(e=>`<p dir="auto">${e.split(`
`).map(t).join(`<br>`)}</p>`).join(``);function r(r){let i=e[r.theme],a=r.scenes.map((e,r)=>e.kind===`text`?r===0?`<header><h1 dir="auto">${t(e.caption)}</h1>${n(e.text)}</header>`:`<section class="t"><h2 dir="auto">${t(e.caption)}</h2>${n(e.text)}</section>`:`<figure><img src="${t(e.src)}" alt="${t(e.caption||`Picture`)}" loading="lazy">${e.caption.trim()?`<figcaption dir="auto">${t(e.caption)}</figcaption>`:``}</figure>`).join(`
`),o=r.scenes[0]?.kind===`text`;return`<!doctype html>
<html lang="${t(navigator.language||`en`)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="PDFBrick">
<title dir="auto">${t(r.title)}</title>
<style>
:root { color-scheme: ${r.theme}; }
* { box-sizing: border-box; }
body { margin: 0; background: ${i.bg}; color: ${i.fg}; font: 18px/1.65 "Segoe UI", system-ui, -apple-system, "Noto Sans", sans-serif; }
main { width: min(880px, 100% - 40px); margin: 0 auto; padding: 72px 0 96px; }
header { margin-bottom: 64px; }
h1 { font-size: clamp(2.2rem, 5vw, 3.6rem); line-height: 1.08; letter-spacing: -0.02em; margin: 0 0 18px; text-wrap: balance; }
h2 { font-size: clamp(1.5rem, 3vw, 2.1rem); line-height: 1.15; margin: 0 0 12px; text-wrap: balance; }
p { margin: 0 0 12px; max-width: 64ch; color: ${i.muted}; }
section.t { margin: 80px 0 56px; }
figure { margin: 0 0 56px; }
figure img { display: block; width: 100%; height: auto; border-radius: 10px; }
figcaption { margin-top: 12px; color: ${i.muted}; font-size: 16px; }
footer { color: ${i.muted}; font-size: 14px; margin-top: 64px; }
</style></head>
<body><main>
${o?``:`<header><h1 dir="auto">${t(r.title)}</h1></header>`}
${a}
<footer>Made with PDFBrick</footer>
</main></body></html>
`}export{r as storyHtml};