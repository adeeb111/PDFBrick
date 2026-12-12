// Mail: one message (.eml) or a mailbox (.mbox) as a Write document. Each message gets its subject, who it is from and
// to, the date, the text (the HTML version cleaned of scripts, links and remote pictures, or the plain one) and its
// attachments by name and size. A mailbox also gets a list of its messages, and can go to Sheets as one row each.
import PostalMime from 'postal-mime';
import { t, dateTime, plain } from '../i18n/i18n';

const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));
export const MAX_MESSAGES = 500;

export interface Mail { subject: string; from: string; to: string; cc: string; date: string; when: Date | null; html: string; text: string; attachments: { name: string; type: string; size: number }[]; /** the message ends before its last part closes */ cut?: boolean }

type Addr = { name?: string; address?: string; group?: Addr[] };
const who = (a: Addr | Addr[] | undefined): string => (!a ? '' : (Array.isArray(a) ? a : [a]).map(x => x.group ? who(x.group) : x.name && x.address ? `${x.name} <${x.address}>` : x.address || x.name || '').filter(Boolean).join(', '));

export async function readMessage(raw: Uint8Array | string): Promise<Mail> {
  // the mail reader takes anything as a message: a file with no mail headers at all is not one
  const src = typeof raw === 'string' ? raw : new TextDecoder('latin1').decode(raw);
  const headers = src.slice(0, 65536).split(/\r?\n\r?\n/)[0];
  if (!/^(from|to|subject|date|message-id|received|mime-version|return-path|delivered-to|cc|sender|reply-to)[ \t]*:/im.test(headers)) throw new Error(t('it is not an e-mail message (it has no mail headers)'));
  // a message in parts ends with its closing boundary (--boundary--): without it the file is cut short, and the rest
  // of the text and attachments are missing
  const boundary = /boundary\s*=\s*"?([^";\r\n]+)"?/i.exec(headers)?.[1];
  const cut = !!boundary && /^content-type:\s*multipart\//im.test(headers) && !src.includes(`--${boundary.trim()}--`);
  const m = await PostalMime.parse(raw, { attachmentEncoding: 'arraybuffer' } as never);
  const when = m.date ? new Date(m.date) : null;
  // a picture the message shows from its own parts (src="cid:chart1") is put in place, as it is inside the file and
  // needs no internet; only PNG and JPEG, which the document keeps
  let html = m.html ?? '';
  const shown = new Set<unknown>();
  for (const a of m.attachments ?? []) {
    const id = (a.contentId ?? '').replace(/^<|>$/g, ''), bytes = a.content instanceof ArrayBuffer ? new Uint8Array(a.content) : null;
    if (!id || !bytes || !/^image\/(png|jpeg)$/i.test(a.mimeType ?? '')) continue;
    const ref = new RegExp(`(["'])cid:${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\1`, 'gi');
    if (!ref.test(html)) continue;
    let bin = ''; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode(...bytes.subarray(i, i + 32768));
    html = html.replace(ref, `"data:${a.mimeType.toLowerCase()};base64,${btoa(bin)}"`);
    shown.add(a);
  }
  return {
    subject: m.subject || t('(no subject)'), from: who(m.from as Addr), to: who(m.to as Addr[]), cc: who(m.cc as Addr[]),
    date: when && !Number.isNaN(+when) ? dateTime(when) : m.date ?? '', when: when && !Number.isNaN(+when) ? when : null,
    html, text: m.text ?? '',
    // every attachment is listed; a picture put into the message's text is marked as shown there
    attachments: (m.attachments ?? []).map(a => ({ name: shown.has(a) ? plain(t('{name} (shown in the message)', { name: a.filename || t('(unnamed)') })) : a.filename || t('(unnamed)'), type: a.mimeType, size: (a.content as ArrayBuffer | undefined)?.byteLength ?? 0 })),
    ...(cut ? { cut } : {}),
  };
}

// the same local time the mail document shows, as a sortable stamp (2026-11-29 21:30)
const localStamp = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/** The messages in an mbox: each starts on a line beginning "From " after a blank line (or at the top). */
export function splitMbox(bytes: Uint8Array): { messages: Uint8Array[]; total: number } {
  // one character per byte, and back: TextDecoder's 'latin1' is really windows-1252, which turns bytes 0x80-0x9F into
  // other characters (0x80 into the euro sign) and so broke every UTF-8 letter that uses them
  let s = ''; for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const starts: number[] = [];
  // only after a blank line (or at the top): a body line that happens to start "From " is not a new message
  const re = /(^|\n\r?\n)From [^\n]*\n/g;
  for (let m; (m = re.exec(s));) starts.push(m.index + m[1].length);
  if (!starts.length) throw new Error(t('no messages in it (an mbox starts each one with a "From " line)'));
  const messages: Uint8Array[] = [];
  for (let i = 0; i < starts.length && messages.length < MAX_MESSAGES; i++) {
    const a = s.indexOf('\n', starts[i]) + 1, e = i + 1 < starts.length ? starts[i + 1] : s.length;
    // ">From " lines were escaped when the mailbox was written
    const body = s.slice(a, e).replace(/^>(>*From )/gm, '$1');
    messages.push(Uint8Array.from(body, ch => ch.charCodeAt(0)));
  }
  return { messages, total: starts.length };
}

const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(0)} KB` : `${(n / 1048576).toFixed(1)} MB`);
const META = 'font-size:10px;line-height:1.5;margin:0 0 8px;color:#5B6270';

/** Messages as one document's HTML (before Write's styles), with a contents list when there are several. */
export async function mailHtml(list: Mail[]): Promise<string> {
  const { sanitizeHtml } = await import('../text/sanitize');
  const parts: string[] = [];
  if (list.length > 1) parts.push(`<h1>${esc(t('Messages'))}</h1><table><tr><th>${esc(t('Date'))}</th><th>${esc(t('From'))}</th><th>${esc(t('Subject'))}</th></tr>${list.map(m => `<tr><td>${esc(m.date)}</td><td>${esc(m.from)}</td><td>${esc(m.subject)}</td></tr>`).join('')}</table>`);
  for (const m of list) {
    parts.push(`<h${list.length > 1 ? 2 : 1}>${esc(m.subject)}</h${list.length > 1 ? 2 : 1}>`);
    parts.push(`<p style="${META}">${esc(t('From: {from}', { from: m.from }))}<br>${esc(t('To: {to}', { to: m.to }))}${m.cc ? `<br>${esc(t('Cc: {cc}', { cc: m.cc }))}` : ''}<br>${esc(t('Date: {date}', { date: m.date }))}</p>`);
    // the HTML version keeps tables and emphasis; the cleaner drops scripts, styles, links and remote pictures
    const body = m.html ? sanitizeHtml(m.html.replace(/<(style|head)[\s\S]*?<\/\1>/gi, '')) : '';
    parts.push(body.replace(/<[^>]+>/g, '').trim() || /<img\b/i.test(body) ? body : m.text.split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join(''));
    if (m.attachments.length) parts.push(`<p style="${META}">${esc(t('Attached: {names}', { names: m.attachments.map(a => `${a.name} (${kb(a.size)})`).join(', ') }))}</p>`);
  }
  return parts.join('');
}

export const mailRows = (list: Mail[]) => [[t('Date'), t('From'), t('To'), t('Subject'), t('Attachments')],
  ...list.map(m => [m.when ? localStamp(m.when) : m.date, m.from, m.to, m.subject, m.attachments.map(a => a.name).join(', ')])];
