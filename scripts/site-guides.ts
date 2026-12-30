// The website's two picture guides: PDFBrick Rights (site/rights.html) and Workspaces (site/workspaces.html). Each step
// is a flat drawing in the page's own colours with one line under it; the screenshots are the real screens, made-up names.
type Step = [title: string, text: string, drawing: string, more?: string];
export interface Guide { path: string; title: string; description: string; name: string; qa: [string, string][]; body: string }

const RIGHTS_ZIP = 'https://github.com/adeeb111/pdfbrick-rights/archive/refs/heads/main.zip', RIGHTS_CODE = 'https://github.com/adeeb111/pdfbrick-rights';

/* ---------------------------------------------------------------- the drawings' parts */
const paper = (x: number, y: number, w = 34, h = 44) => `<g class="g-card"><path d="M${x} ${y}h${w - 10}l10 10v${h - 10}h-${w}z"/><path d="M${x + w - 10} ${y}v10h10"/></g>`;
const lines = (x: number, y: number, w = 20, n = 3) => `<path class="g-soft" d="${Array.from({ length: n }, (_, i) => `M${x} ${y + i * 7}h${i === n - 1 ? w * 0.6 : w}`).join('')}"/>`;
const doc = (x: number, y: number) => paper(x, y) + lines(x + 7, y + 19);
const person = (x: number, y: number, name = '') => `<circle class="g-card" cx="${x}" cy="${y}" r="9"/><path class="g-card" d="M${x - 16} ${y + 29}c0-22 32-22 32 0z"/>${name ? word(x, y + 45, name) : ''}`;
const word = (x: number, y: number, s: string, cls = '') => `<text x="${x}" y="${y}" text-anchor="middle"${cls ? ` class="${cls}"` : ''}>${s}</text>`;
const arrow = (x: number, y: number, to: number) => `<path class="g-line" d="M${x} ${y}H${to}m-6-6 6 6-6 6"/>`;
const lock = (x: number, y: number) => `<path class="g-line" d="M${x - 5} ${y}v-5a5 5 0 0 1 10 0v5"/><rect class="g-dark" x="${x - 9}" y="${y}" width="18" height="14" rx="3"/>`;
const server = (x: number, y: number) => `<g class="g-card"><rect x="${x}" y="${y}" width="56" height="22" rx="5"/><rect x="${x}" y="${y + 26}" width="56" height="22" rx="5"/></g><path class="g-soft" d="M${x + 24} ${y + 11}h22M${x + 24} ${y + 37}h22"/><circle class="g-dot" cx="${x + 11}" cy="${y + 11}" r="3"/><circle class="g-dot" cx="${x + 11}" cy="${y + 37}" r="3"/>`;
const folder = (x: number, y: number, w = 92, h = 62) => `<path class="g-card" d="M${x} ${y + 6}q0-6 6-6h22l8 9h${w - 42}q6 0 6 6v${h - 15}q0 6-6 6H${x + 6}q-6 0-6-6z"/>`;
const button = (x: number, y: number, w: number, s: string) => `<rect class="g-dark" x="${x}" y="${y}" width="${w}" height="24" rx="7"/><text class="on" x="${x + w / 2}" y="${y + 16}" text-anchor="middle">${s}</text>`;
const tick = (x: number, y: number) => `<circle class="g-ok" cx="${x}" cy="${y}" r="9"/><path class="g-tick" d="m${x - 4} ${y} 3 3 5-6"/>`;
const cross = (x: number, y: number) => `<circle class="g-dark" cx="${x}" cy="${y}" r="9"/><path class="g-tick" d="m${x - 3.5} ${y - 3.5} 7 7m0-7-7 7"/>`;
const dot = (x: number, y: number, s: string, full = false) => `<circle class="${full ? 'g-dark' : 'g-card'}" cx="${x}" cy="${y}" r="11"/><text class="${full ? 'on' : ''}" x="${x}" y="${y + 4}" text-anchor="middle">${s}</text>`;
const pic = (inside: string, box = '0 0 240 120', label = '') => `<svg class="gpic" viewBox="${box}" ${label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"'}>${inside}</svg>`;

const steps = (l: Step[]) => `<ol class="gsteps">${l.map(([title, text, drawing, more], i) => `<li>${pic(drawing)}<h3><span class="gn">${i + 1}</span>${title}</h3><p>${text}</p>${more ?? ''}</li>`).join('')}</ol>`;
const code = (s: string) => `<div class="code"><button class="copy" type="button" data-copy hidden>Copy</button><pre tabindex="0"><code>${s}</code></pre></div>`;
const shot = (file: string, w: number, h: number, alt: string, text: string) => `<figure class="gshot"><a href="/assets/${file}.webp"><img src="/assets/${file}.webp" width="${w}" height="${h}" loading="lazy" alt="${alt}"></a><figcaption>${text}</figcaption></figure>`;
const questions = (qa: [string, string][]) => `<h2 id="questions">Questions</h2>\n${qa.map(([q, a]) => `<details class="q"><summary>${q}</summary><p>${a}</p></details>`).join('\n')}`;

/* ---------------------------------------------------------------- PDFBrick Rights */
const RIGHTS_QA: Guide['qa'] = [
  ['Does my PDF go to the server?', 'Not by itself. PDFBrick locks it on your computer, and the server keeps its title, its key, the people and a history. Whoever runs the server can choose to keep the locked files there too, so people can get them with a link.'],
  ['Do the people I send it to need PDFBrick?', 'No. They can open the server’s address with /view in a browser, sign in and choose the file. PDFBrick opens it too.'],
  ['Can I take access away from a file I already sent?', 'Yes. It counts within about 5 minutes for someone reading online. For someone you let read offline, it counts when their offline time ends.'],
  ['What can it not do?', 'It cannot take back what a person already printed, copied or photographed.'],
  ['What does it cost?', 'Nothing. It is free and open source, and it runs on your own computer.'],
];
const rights: Guide = {
  path: 'rights.html', name: 'PDFBrick Rights', qa: RIGHTS_QA,
  title: 'PDFBrick Rights: choose who can open your PDF | PDFBrick',
  description: 'Download PDFBrick Rights, a free server you run yourself. Choose who can open a PDF, what they can do with it and until when, and take access away later.',
  body: `<div class="ahero"><div>
<h1>Choose who can open your PDF</h1>
<p class="dek">PDFBrick Rights is a small server you run yourself. Give people access, set an end date, take it away later.</p>
<div class="cta"><a class="btn primary" href="${RIGHTS_ZIP}">Download PDFBrick Rights</a><a class="btn plain" href="#set-up">How to set it up</a></div>
<p class="meta-line">Free. ZIP, about 5 MB. Needs Node 22.13 or newer. <a href="${RIGHTS_CODE}">Source code</a></p>
</div>
<figure class="gfig">${pic(`${doc(20, 58)}${lock(37, 116)}${word(37, 148, 'Locked PDF')}${arrow(68, 80, 124)}${server(136, 56)}${word(164, 124, 'Your server')}${word(164, 139, 'keeps the key', 'dim')}<path class="g-line" d="M204 72 C230 72 226 36 252 36m-6-6 6 6-6 6M204 90C230 90 226 128 252 128m-6-6 6 6-6 6"/>${person(280, 26, 'Ben')}${tick(302, 24)}${person(280, 114, 'Cleo')}${cross(302, 112)}`, '0 0 320 170', 'A locked PDF. Your server keeps the key. Ben has access, Cleo does not.')}<figcaption>Ben can open it. Cleo cannot. You send the locked file yourself.</figcaption></figure></div>
<p class="note"><strong>Experimental.</strong> Nobody outside the project has checked its security yet. Don’t use it for anything you can’t afford to lose or leak.</p>

<h2 id="set-up">Set it up</h2>
${steps([
    ['Install Node', 'Get it free from <a href="https://nodejs.org/en/download">nodejs.org</a>. The server needs nothing else.', `<rect class="g-card" x="62" y="18" width="116" height="70" rx="8"/><path class="g-line" d="M48 100h144M120 34v28m0 0-10-10m10 10 10-10M100 74h40"/>`],
    ['Download and unpack', `<a href="${RIGHTS_ZIP}">Download the ZIP</a>, unpack it, and open a terminal in its folder.`, `${folder(28, 30)}${arrow(130, 62, 158)}<rect class="g-dark" x="168" y="32" width="58" height="56" rx="7"/><path class="g-tick" d="m178 48 7 6-7 6M190 62h12"/>`],
    ['Make your account', 'Put your name in place of NAME. It asks for a password of 10 letters or more.', `${person(76, 38)}<rect class="g-card" x="112" y="44" width="96" height="30" rx="8"/><g class="g-dot">${[128, 140, 152, 164, 176].map(x => `<circle cx="${x}" cy="59" r="3.200"/>`).join('')}</g>`, code('node rights.mjs add-admin NAME')],
    ['Start it', 'Keep this window open. Then open <code>http://127.0.0.1:8750</code> in your browser.', `${server(28, 36)}${arrow(94, 60, 124)}<rect class="g-card" x="136" y="26" width="84" height="66" rx="8"/><path class="g-soft" d="M136 42h84"/>${tick(178, 67)}`, code('node rights.mjs')],
  ])}
${shot('rights-home', 1800, 1350, 'The Home page of PDFBrick Rights: Good morning, Ann. How often documents were opened this week, how many people can sign in, when the last backup was, and the newest documents.', 'This is <b>Home</b>. It shows what was opened, who has an account, and whether there is a backup.')}
${shot('rights-people', 1800, 1080, 'The page Add a person: a name, a first password with a button that makes a strong one, and three choices, Reads, Shares and Manages.', 'Press <b>Add a person</b> for each one. <b>Reads</b> opens documents. <b>Shares</b> protects them too. <b>Manages</b> looks after the server.')}

<h2 id="use">Use it</h2>
${steps([
    ['Protect a PDF', 'In PDFBrick, open the PDF. Choose <b>Tools</b>, <b>Protect and share</b>, <b>Protect for people</b>, and sign in to your server.', `${doc(46, 34)}${arrow(92, 58, 130)}${doc(146, 34)}${lock(182, 74)}`],
    ['Choose people and an end date', 'Say what each person can do, such as print or copy, and the last day.', `${person(48, 34, 'Ben')}<rect class="g-card" x="92" y="24" width="120" height="70" rx="8"/>${tick(110, 43)}<text x="126" y="47">Read</text>${tick(110, 70)}<text x="126" y="74">Until 5 Jan</text>`],
    ['Send the new file', 'By email, USB stick or shared folder. Your original stays as it is.', `${doc(26, 34)}${lock(60, 74)}${arrow(84, 58, 122)}${person(150, 34, 'Ben')}${person(200, 34, 'Cleo')}`],
    ['They open it', 'In PDFBrick, or in a browser at your server’s address with <code>/view</code>. They sign in with the name and password you gave them.', `<rect class="g-card" x="52" y="20" width="136" height="82" rx="8"/><path class="g-soft" d="M52 36h136"/>${doc(103, 46)}${tick(156, 86)}`],
  ])}
${shot('rights-documents', 1800, 1050, 'The page of the document Price list 2027. Under Who may open it: Ann, Ben and Cleo, what each can do and until when, with the buttons Change and Take away.', 'Changed your mind? Open the document and press <b>Take away</b> beside the name. <b>What happened</b>, further down, shows who opened it.')}

<h2 id="backup">Make a backup first</h2>
<div class="gwide">${pic(`${server(20, 32)}${arrow(86, 56, 122)}${paper(136, 32)}${lock(153, 56)}${word(153, 96, 'Backup')}<path class="g-soft" d="M190 56h24"/><rect class="g-card" x="224" y="40" width="76" height="32" rx="8"/><g class="g-dot">${[240, 251, 262, 273, 284].map(x => `<circle cx="${x}" cy="56" r="3"/>`).join('')}</g>${word(262, 96, 'Passphrase')}`, '0 0 320 112')}<div><p><strong>Lose the server without a backup and nobody can open the protected files again, you included.</strong> Keep the backup and its passphrase in two different places.</p>${code('node rights.mjs backup rights.bak\nnode rights.mjs check-backup rights.bak')}</div></div>

<h2 id="others">Let other computers reach it</h2>
<div class="gwide">${pic(`${person(32, 36)}${person(32, 88)}<path class="g-line" d="M62 48C92 48 88 66 112 66M62 98C92 98 88 72 112 72"/>${lock(130, 63)}${arrow(148, 69, 190)}${server(204, 45)}${word(130, 98, 'https')}`, '0 0 280 126')}<div><p>At first it answers only on your own computer. For other people it needs https, and an address you can keep: the address is inside every file you protect.</p><p><a href="${RIGHTS_CODE}#start">All the settings</a></p></div></div>

${questions(RIGHTS_QA)}
<div class="cta"><a class="btn primary" href="${RIGHTS_ZIP}">Download PDFBrick Rights</a><a class="btn plain" href="/get">Get PDFBrick</a></div>
<script src="/assets/agents.js"></script>`,
};

/* ---------------------------------------------------------------- Workspaces */
const SPACE_QA: Guide['qa'] = [
  ['Does everyone need PDFBrick?', 'No. Anyone can change the file in any program and send it back to you. You put their copy in the workspace.'],
  ['Which files can be put together?', 'Word (.docx), Excel (.xlsx) and PDF files are joined part by part. For any other file every version is kept, and you choose one copy whole.'],
  ['Are my files sent anywhere?', 'Not by PDFBrick. A workspace is a folder on your computer. If you choose a shared folder, whoever shares it with you sees it too.'],
  ['Does it work in the browser?', 'Yes, on that device only. To share a workspace with other people, use the app for Windows or Linux.'],
];
const history = `<path class="g-line" d="M46 148V26M46 112C46 94 82 104 82 84V56C82 40 46 48 46 26"/>${dot(46, 148, '1')}${dot(46, 112, '2')}${dot(46, 70, 'A', true)}${dot(82, 70, 'B', true)}${dot(46, 26, '5')}`;
const workspaces: Guide = {
  path: 'workspaces.html', name: 'Workspaces', qa: SPACE_QA,
  title: 'Workspaces: every version of a document, and copies joined | PDFBrick',
  description: 'How to use Workspaces in PDFBrick: keep every version of a Word, Excel or PDF file, let others change copies, and bring the copies together into one.',
  body: `<div class="ahero"><div>
<h1>One document, many people, no lost changes</h1>
<p class="dek">A workspace keeps every version of a file. When two people change it, PDFBrick puts their copies together.</p>
<div class="cta"><a class="btn primary" href="#use">How to use it</a><a class="btn plain" href="/get">Get PDFBrick</a></div>
<p class="meta-line">Free. In PDFBrick for Windows and Linux, and on this device in the browser.</p>
</div>
<figure class="gfig">${pic(`${history}<text x="112" y="152">Your document</text><text x="112" y="116">Changed once</text><text x="112" y="74">Ann and Ben both change it</text><text x="112" y="30">One new version</text>`, '0 0 320 170', 'Version 1, version 2, then a copy from Ann and a copy from Ben, joined into version 5.')}<figcaption>Read it from the bottom up. Nothing is ever written over.</figcaption></figure></div>

<h2 id="use">How to use it</h2>
${steps([
    ['Open Workspaces', 'It is on PDFBrick’s first screen, beside <b>Your files</b>. Press <b>New workspace</b>.', `<rect class="g-card" x="34" y="16" width="172" height="88" rx="9"/><path class="g-soft" d="M50 36h52M50 50h34"/>${button(98, 66, 94, 'New workspace')}`],
    ['Choose a folder', 'Any folder. Pick a shared one, such as OneDrive or a network drive, to work with others.', `${folder(74, 28)}${person(38, 48)}${person(202, 48)}`],
    ['Add your file', 'Pick it from the folder and press <b>Keep versions</b>, or press <b>Add a file</b>. This is version 1.', `${doc(38, 34)}${arrow(84, 58, 118)}${folder(130, 28)}${dot(176, 64, '1')}`],
    ['Change it anywhere', 'Press <b>Open and change</b>, or <b>Save a copy</b> and email it. Use any program you like.', `${doc(54, 34)}<path class="g-line" d="m84 84 26-26 9 9-26 26-11 2z"/>${doc(152, 34)}<path class="g-line" d="m182 84 26-26 9 9-26 26-11 2z"/>`],
    ['Send it back', 'Press <b>Send back</b>. If someone else sent a copy too, both are kept.', `${doc(24, 36)}${word(41, 98, 'Ann')}${doc(182, 36)}${word(199, 98, 'Ben')}${arrow(66, 58, 92)}<path class="g-line" d="M174 58H148m6-6-6 6 6 6"/>${folder(98, 34, 44, 48)}`],
    ['Bring together', 'Press <b>Bring together</b>. Changes in different places join by themselves. Where two people changed the same thing, you choose.', `${paper(28, 14, 30, 38)}${paper(28, 66, 30, 38)}<path class="g-line" d="M66 33C100 33 92 60 128 60M66 85C100 85 92 60 128 60m-6-6 6 6-6 6"/>${doc(142, 38)}${tick(182, 82)}`],
  ])}

<h2 id="see">What you see</h2>
${shot('workspace-versions', 1800, 884, 'A workspace called Summer fair. Its document has four versions drawn as a line that splits into a copy from Ann and a copy from Ben, and a Bring together button.', 'Ann and Ben each sent a copy. Every version has <b>Open</b> and <b>Save a copy</b>.')}
${shot('workspace-decide', 1800, 916, 'Two changes to the text joined by themselves. One is left to decide: Ann wrote Entry is 2 for adults, Ben wrote Entry is free, gifts are welcome. Ben’s is chosen.', 'Two changes joined by themselves. For the third you press <b>Use this</b>, or <b>Keep both</b>.')}
${shot('workspace-joined', 1800, 1015, 'The same document afterwards: the two copies meet again in version 5, which is the current one.', 'Version 5 has everything. Want an older one back? Press <b>Go back to this</b>.')}

<h2 id="joins">What joins by itself</h2>
<ul class="gkinds">
<li>${pic(doc(43, 16) + word(60, 82, 'Word'), '0 0 120 92')}<p>Sentences, list items and table cells</p></li>
<li>${pic(`${paper(43, 16)}<path class="g-soft" d="M49 34h22v18H49zM49 40h22M49 46h22M57 34v18"/>${word(60, 82, 'Excel')}`, '0 0 120 92')}<p>Cells, and the formulas in them</p></li>
<li>${pic(`${paper(43, 16)}<path class="g-soft" d="M50 36h20M50 44h9"/><rect class="g-soft" x="62" y="41" width="8" height="8" rx="1.500"/>${word(60, 82, 'PDF')}`, '0 0 120 92')}<p>Form answers, comments and whole pages</p></li>
</ul>

${questions(SPACE_QA)}
<div class="cta"><a class="btn primary" href="/get">Get PDFBrick</a><a class="btn plain" href="/rights.html">Choose who can open a PDF</a></div>`,
};
export const GUIDES = [rights, workspaces];
