// A made-up but realistic set of files for testing Ask PDFBrick at scale: invoices from a few companies over two
// years, contracts, letters, reports, CVs and notes, each with the kind of text such files have.
import type { Doc } from '../../src/agent/find';

const COMPANIES = ['Acme Supplies Ltd', 'Globex Corporation', 'Initech Inc', 'Umbrella Group', 'Northwind Traders', 'Contoso Ltd', 'Wayne Enterprises Inc', 'Stark Industries LLC'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const TOPICS = ['network upgrade', 'office move', 'quarterly budget', 'safety training', 'customer survey', 'server migration', 'marketing plan', 'hiring plan'];
const FILL = 'The team reviewed the plan and agreed on the next steps. Each item was assigned an owner and a date. Progress will be reported at the weekly meeting. Risks were noted and will be tracked. Questions can be sent to the project lead.';
/* mulberry32: a small generator whose low bits are as random as its high ones */
let seed = 7;
const rnd = (n: number) => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n); };

export function corpus(n = 2000): Doc[] {
  seed = 7;
  const out: Doc[] = [];
  for (let i = 0; i < n; i++) {
    const kind = i % 10, co = COMPANIES[rnd(COMPANIES.length)], m = rnd(12), y = 2025 + rnd(2), d = 1 + rnd(27), amt = (100 + rnd(9900)) + rnd(100) / 100;
    const date = `${MONTHS[m]} ${d}, ${y}`, modified = new Date(y, m, d).getTime();
    if (kind < 4) out.push({ path: `C:/Invoices/${co.split(' ')[0]}-INV-${1000 + i}.pdf`, name: `${co.split(' ')[0]}-INV-${1000 + i}.pdf`, modified, units: [{ where: 'Page 1', page: 1, text: `${co}. Invoice INV-${1000 + i}. Date: ${date}. Bill to: Northwind Traders. Description: ${TOPICS[rnd(TOPICS.length)]} services. Subtotal: $${(amt * 0.87).toFixed(2)} Tax: $${(amt * 0.13).toFixed(2)} Amount due: $${amt.toLocaleString('en-US', { minimumFractionDigits: 2 })}. Payment terms: net 30.` }] });
    else if (kind === 4) out.push({ path: `C:/Legal/${co.split(' ')[0]}-agreement-${i}.pdf`, name: `${co.split(' ')[0]} agreement ${i}.pdf`, modified, units: [{ where: 'Page 1', page: 1, text: `This Service Agreement is made between ${co} and Northwind Traders. The parties agree to the terms below. Governing law: Ontario.` }, { where: 'Page 2', page: 2, text: `This agreement starts on ${date} and terminates on ${MONTHS[(m + 6) % 12]} 30, ${y + 1}. Either party may cancel with 60 days notice. In witness whereof the parties sign.` }] });
    else if (kind === 5) out.push({ path: `C:/Letters/letter-${i}.docx`, name: `letter-${i}.docx`, modified, units: [{ where: 'Paragraph 1', text: `Dear Sir or Madam, we write about the ${TOPICS[rnd(TOPICS.length)]}. ${FILL} Yours sincerely, ${co}.` }] });
    else if (kind === 6) out.push({ path: `C:/Reports/${TOPICS[i % TOPICS.length].replace(/ /g, '-')}-report-${i}.pdf`, name: `${TOPICS[i % TOPICS.length]} report ${i}.pdf`, modified, units: [{ where: 'Page 1', page: 1, text: `Executive summary. This report covers the ${TOPICS[i % TOPICS.length]}. ${FILL}` }, { where: 'Page 2', page: 2, text: `Findings. The ${TOPICS[i % TOPICS.length]} cost $${amt.toFixed(2)} and finished in ${MONTHS[m]}. Recommendations: continue the work next year. Conclusion: the results met the goals.` }] });
    else if (kind === 7) out.push({ path: `C:/HR/cv-${i}.pdf`, name: `cv-${i}.pdf`, modified, units: [{ where: 'Page 1', page: 1, text: `Curriculum Vitae. Candidate ${i}. Work experience: analyst at ${co}. Education: BSc Computer Science. Skills: Excel, SQL, Python. References on request.` }] });
    else out.push({ path: `C:/Notes/note-${i}.txt`, name: `note-${i}.txt`, modified, units: [{ where: 'Line 1', text: `${FILL} Remember to call ${co} about the ${TOPICS[rnd(TOPICS.length)]}.` }] });
  }
  /* a few files with known answers */
  out.push({ path: 'C:/HR/handbook.pdf', name: 'Employee handbook.pdf', units: [{ where: 'Page 4', page: 4, text: 'Vacation. Each employee gets 20 days of paid vacation a year. Unused days carry over up to 5 days into the next year.' }, { where: 'Page 9', page: 9, text: 'Parking. Staff parking is behind the building, in lot B. Visitors park in lot A.' }] });
  out.push({ path: 'C:/Legal/office-lease.pdf', name: 'Office lease.pdf', units: [{ where: 'Page 1', page: 1, text: 'This Lease Agreement is made between Harbour Properties Inc. and Northwind Traders.' }, { where: 'Page 3', page: 3, text: 'The lease terminates on June 30, 2028. Monthly rent is $4,500.00, due on the first day of each month.' }] });
  out.push({ path: 'C:/IT/wifi.txt', name: 'wifi.txt', units: [{ where: 'Line 1', text: 'The guest Wi-Fi network is called NW-Guest. The password changes every Monday and is posted at reception.' }] });
  return out;
}
