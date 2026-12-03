// Slide templates for each view (Adeeb 2026-11-29), so the PowerPoint tab has more than the four general ones:
// a post-incident review and a network design review (network), a sprint demo (software), a project kickoff and a
// quarterly review (office), a pitch deck (money), lesson slides with a multiple-choice check and a research talk
// (study), and a media kit (media). Every deck is 16:9, in the app's restrained palette, with placeholder text that
// says what goes where; grey dashed-style boxes mark where a diagram, chart or picture goes.
import type { DPage } from '../draw/model';
import { emptyPage } from '../draw/model';
import { frame, text, box } from './templates';

const W = 960, H = 540, INK = '#16181D', SOFT = '#5B6270', BODY = '#3F4652', ACC = '#A6321F', SPOT = '#9AA1AD';

const bullets = (items: string[], size = 20) => items.map(s => `<p style="font-size:${size}px;line-height:1.35;margin:0 0 10px;color:${BODY}">•&nbsp; ${s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))}</p>`).join('');

/** A cover slide: title, subtitle and a short accent rule. */
function cover(title: string, sub: string): DPage {
  const p = emptyPage();
  p.frames.push(frame(80, 180, W - 160, text(title, 44, INK, 'center', 700), 56), frame(120, 260, W - 240, text(sub, 20, SOFT, 'center')));
  p.boxes.push(box({ text: '', x: W / 2, y: 330, w: 80, h: 4, color: ACC, fill: ACC }));
  return p;
}
/** A slide with a heading and bullets; `spot` puts a placeholder box on the right half. */
function points(title: string, items: string[], spot?: string): DPage {
  const p = emptyPage(), wide = spot ? W / 2 - 60 : W - 140;
  p.frames.push(frame(70, 50, W - 140, text(title, 32, INK, 'left', 700), 44), frame(70, 130, wide, bullets(items), H - 180));
  if (spot) p.boxes.push(box({ text: spot, x: W * 0.74, y: 300, w: W / 2 - 90, h: 320, color: SPOT, fs: 13 }));
  return p;
}
/** A slide with a heading and a table (first row is the header). */
function tableSlide(title: string, rows: string[][], cols: number[]): DPage {
  const p = emptyPage();
  p.frames.push(frame(70, 50, W - 140, text(title, 32, INK, 'left', 700), 44));
  p.tables.push({ id: `DT:${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, x: 70, y: 130, cols, rows, header: true, fs: 15 });
  return p;
}
/** Up to four big numbers with labels. */
function numbers(title: string, items: [string, string][]): DPage {
  const p = emptyPage(), step = (W - 140) / items.length;
  p.frames.push(frame(70, 50, W - 140, text(title, 32, INK, 'left', 700), 44));
  items.forEach(([big, small], i) => {
    const cx = 70 + step * i + step / 2;
    p.frames.push(frame(cx - step / 2 + 10, 200, step - 20, text(big, 48, ACC, 'center', 700), 60), frame(cx - step / 2 + 10, 280, step - 20, text(small, 16, BODY, 'center'), 44));
  });
  return p;
}
/** A closing slide. */
const closing = (title: string, sub: string) => { const p = cover(title, sub); return p; };

const open = (slides: () => DPage[], file: string) => async () => { await (await import('./newfile')).newPresentation(slides(), { w: W, h: H }, file); };

const pir = () => [
  cover('Post-incident review', 'Incident or case number · date · presented by your name'),
  points('What happened', ['One sentence a customer would understand', 'When it started and when it was fixed (with time zone)', 'How we found out: alarm, customer, monitoring']),
  numbers('Impact', [['00:00', 'how long it lasted'], ['0', 'sites or services'], ['0', 'users or customers'], ['0', 'tickets raised']]),
  tableSlide('Timeline', [['Time', 'What happened'], ['', 'First sign of the problem'], ['', 'Detected and reported'], ['', 'Work-around in place'], ['', 'Fixed and checked']], [160, 660]),
  points('Root cause', ['The one cause that, removed, stops it happening again', 'What made it worse or slower to find'], 'Diagram: where it failed'),
  tableSlide('Actions', [['Action', 'Owner', 'Due', 'Status'], ['Immediate fix', '', '', 'Done'], ['Permanent fix', '', '', 'Open'], ['Detect sooner', '', '', 'Open']], [380, 160, 140, 140]),
  closing('Questions', 'Contact: name, email'),
];
const netDesign = () => [
  cover('Network design review', 'Project or site · version · date'),
  points('Today', ['What exists now and what does not work well', 'Numbers: links, bandwidth, failures in the last year'], 'Current topology'),
  points('Proposed design', ['What changes, in three lines', 'Redundancy: what happens when a link or box fails', 'Addressing and routing in one line'], 'New topology'),
  tableSlide('Equipment and cost', [['Item', 'Model', 'Qty', 'Cost'], ['Routers', '', '', ''], ['Switches', '', '', ''], ['Licences and support', '', '', '']], [260, 260, 100, 160]),
  points('Risks and rollout', ['The riskiest step and how we roll back', 'Maintenance windows needed', 'Who signs off']),
  closing('Decision needed', 'What we are asking for, and by when'),
];
const sprintDemo = () => [
  cover('Sprint demo', 'Team · sprint number · dates'),
  points('Sprint goal', ['The goal in one sentence', 'Did we meet it? Yes, partly or no, and why']),
  points('What shipped', ['Feature or fix, and who it helps', 'Feature or fix, and who it helps', 'Feature or fix, and who it helps'], 'Screenshot: paste with Ctrl+V'),
  numbers('Numbers', [['0', 'stories done'], ['0', 'bugs fixed'], ['0%', 'tests passing']]),
  points('Next sprint', ['The next goal', 'Risks or things we need from others']),
  closing('Feedback', 'What should we change?'),
];
const kickoff = () => [
  cover('Project kickoff', 'Project name · date · sponsor'),
  points('Why we are doing this', ['The problem, with a number if you have one', 'What success looks like at the end']),
  points('Scope', ['In: what this project delivers', 'Out: what it deliberately does not', 'Assumptions we are making']),
  tableSlide('Team', [['Role', 'Name', 'Responsible for'], ['Sponsor', '', 'Decisions and budget'], ['Project lead', '', 'Plan, risks, reporting'], ['Team member', '', '']], [200, 200, 420]),
  tableSlide('Timeline', [['Milestone', 'Date', 'Done when'], ['Kickoff', '', 'Today'], ['Design agreed', '', ''], ['Build complete', '', ''], ['Go live', '', '']], [260, 160, 400]),
  points('Risks and next steps', ['Biggest risk and what we will do about it', 'Next three actions, with owners']),
];
const qbr = () => [
  cover('Quarterly review', 'Team or customer · quarter · date'),
  numbers('The quarter in numbers', [['0', 'headline result'], ['0%', 'against target'], ['0', 'something that grew']]),
  points('What went well', ['Win, and why it mattered', 'Win, and why it mattered'], 'Chart from Sheets'),
  points('What did not', ['Miss, and what we learned', 'Miss, and what we learned']),
  points('Next quarter', ['Three priorities', 'What we need from you']),
  closing('Thank you', 'Questions and discussion'),
];
const pitch = () => [
  cover('Company name', 'One line on what you do, for whom'),
  points('The problem', ['Who has it, and how often', 'What it costs them today']),
  points('Our solution', ['What it does, in plain words', 'Why it is better than what they do now'], 'Product picture'),
  numbers('The market', [['$0', 'total market'], ['$0', 'the part we can reach'], ['0', 'first customers']]),
  points('Business model', ['How we make money', 'Price, and what one customer is worth']),
  numbers('Traction', [['0', 'customers'], ['$0', 'monthly revenue'], ['0%', 'monthly growth']]),
  tableSlide('Team', [['Name', 'Role', 'Why us'], ['', 'Founder', ''], ['', 'Co-founder', '']], [220, 200, 400]),
  closing('The ask', 'How much, what it buys, and the next milestone'),
];
const lessonSlides = () => [
  cover('Lesson title', 'Class · date · teacher'),
  points('By the end you will be able to', ['Explain …', 'Use … to …', 'Tell the difference between … and …']),
  points('Warm-up', ['A question everyone answers in one minute']),
  points('New idea', ['The idea in one sentence', 'An example', 'A common mistake'], 'Picture or diagram'),
  points('Check: pick one', ['A. A believable wrong answer', 'B. The right answer', 'C. A common mistake', 'D. Another wrong answer']),
  points('Practice', ['Task one', 'Task two', 'If you finish: a harder one']),
  points('Recap', ['Three things to remember', 'Homework and when it is due']),
];
const researchTalk = () => [
  cover('Title of the work', 'Your name · supervisor · department · date'),
  points('Background', ['What is known', 'The gap this work fills']),
  points('Research question', ['The question in one sentence', 'Why it matters']),
  points('Method', ['Data or participants', 'What you did, step by step', 'How you analysed it'], 'Method diagram'),
  points('Results', ['The main finding, with the number', 'A second finding'], 'Chart of the main result'),
  points('Discussion', ['What the results mean', 'Limits of this work', 'What comes next']),
  closing('Thank you', 'Questions · your email'),
];
const mediaKit = () => [
  cover('Your name or channel', 'What you make, for whom'),
  numbers('Audience', [['0', 'followers'], ['0', 'monthly views'], ['0%', 'engagement']]),
  points('Who watches', ['Age range and where they are', 'What they come for'], 'Audience chart'),
  points('Past work', ['Brand or project, and the result', 'Brand or project, and the result'], 'Thumbnails'),
  tableSlide('Packages', [['Package', 'What you get', 'Price'], ['Mention', '', ''], ['Dedicated video', '', ''], ['Series', '', '']], [220, 440, 160]),
  closing('Work with me', 'Email · website'),
];

/** A plain presentation for any subject (the Templates list's general deck): a cover, an agenda, a points slide with
 *  room for a picture, big numbers, a table and a closing slide. */
export const presentation = () => [
  cover('Presentation title', 'Your name · date'),
  points('Agenda', ['First topic', 'Second topic', 'Third topic', 'Questions']),
  points('First topic', ['The main point in one line', 'Why it matters', 'What it means for us'], 'Picture: paste with Ctrl+V'),
  numbers('In numbers', [['0', 'what this counts'], ['0%', 'what this measures'], ['0', 'what this counts']]),
  tableSlide('Plan', [['Step', 'Who', 'When'], ['', '', ''], ['', '', ''], ['', '', '']], [460, 180, 180]),
  closing('Thank you', 'Questions · contact'),
];

export const DECK_TEMPLATES = [
  { id: 'pir-deck', pack: 'packNetwork', group: 'Network and operations', label: 'Post-incident review', hint: 'Slides: what happened, impact, timeline, root cause, actions', make: open(pir, 'Post-incident review.pdf') },
  { id: 'net-design', pack: 'packNetwork', group: 'Network and operations', label: 'Network design review', hint: 'Slides: today, proposed topology, equipment and cost, rollout', make: open(netDesign, 'Network design review.pdf') },
  { id: 'sprint-demo', pack: 'packDev', group: 'Software', label: 'Sprint demo', hint: 'Slides: goal, what shipped, numbers, next sprint', make: open(sprintDemo, 'Sprint demo.pdf') },
  { id: 'kickoff', pack: 'packOffice', group: 'Office', label: 'Project kickoff', hint: 'Slides: why, scope, team, timeline, risks', make: open(kickoff, 'Project kickoff.pdf') },
  { id: 'qbr', pack: 'packOffice', group: 'Office', label: 'Quarterly review', hint: 'Slides: numbers, wins, misses, next quarter', make: open(qbr, 'Quarterly review.pdf') },
  { id: 'pitch', pack: 'packFinance', group: 'Money', label: 'Pitch deck', hint: 'Slides: problem, solution, market, model, traction, team, ask', make: open(pitch, 'Pitch deck.pdf') },
  { id: 'lesson-slides', pack: 'packResearch', group: 'Study and research', label: 'Lesson slides', hint: 'Slides: goals, warm-up, new idea, a pick-one check, practice, recap', make: open(lessonSlides, 'Lesson slides.pdf') },
  { id: 'research-talk', pack: 'packResearch', group: 'Study and research', label: 'Research talk', hint: 'Slides: background, question, method, results, discussion', make: open(researchTalk, 'Research talk.pdf') },
  { id: 'media-kit', pack: 'packMedia', group: 'Media', label: 'Media kit', hint: 'Slides: audience numbers, who watches, past work, packages', make: open(mediaKit, 'Media kit.pdf') },
] as const;
