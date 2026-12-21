// The facts Ask tells of a named PDF (MindBot's Host.fileFacts): the Terminal's `info` facts (terminal/filecmds.ts),
// each with the words that ask for it.
import type { PdfFacts } from '../terminal/filecmds';

const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`;
/** The facts Ask tells of a named PDF (MindBot's Host.fileFacts), each with the words that ask for it. */
export function factsSaid(f: PdfFacts): { name: string; asked: RegExp; said: string }[] {
  return [
    { name: 'pages', asked: /\bhow many pages\b|\bpage count\b|\bnumber of pages\b|\bhow long is\b/i, said: `${n(f.pages, 'page')}.` },
    { name: 'page size', asked: /\bpage size|\bpaper size|\bwhat size\b|\bdimensions\b|\bletter or a4\b|\ba4 or letter\b/i, said: `${f.sizes.join('; ')}.` },
    { name: 'signed', asked: /\bsigned\b|\bsignature/i, said: f.signed ? 'Signed (Check signatures tells whether the signature holds).' : 'Not signed.' },
    { name: 'locked', asked: /\bencrypted\b|\blocked\b|\bpassword\b|\bprotected\b/i, said: f.encrypted ? 'Locked with a password (encrypted).' : 'Not locked: no password.' },
    { name: 'form', asked: /\bform fields?\b|\bfillable\b|\bis it a form\b|\ba form\b/i, said: f.fields.length ? `A form with ${n(f.fields.length, 'field')}: ${f.fields.slice(0, 8).map(x => x.name).join(', ')}.` : 'Not a form: no fields.' },
    { name: 'words', asked: /\bhow many words\b|\bword count\b|\bnumber of words\b|\breading time\b/i, said: f.words !== undefined ? `${n(f.words, 'word')} (about ${Math.max(1, Math.round(f.words / 230))} min to read).` : 'Its words could not be counted.' },
    { name: 'links', asked: /\bhow many links\b|\bany links\b|\blinks? in\b|\burls?\b/i, said: f.links ? `${n(f.links, 'link')}.` : 'No links.' },
    { name: 'attachments', asked: /\battach(?:ed|ments?)\b|\bembedded files?\b/i, said: f.attachments ? `${n(f.attachments, 'attachment')}.` : 'No attachments.' },
    { name: 'author', asked: /\bwho (?:wrote|made|created|authored)\b|\bauthor\b/i, said: f.author ? `The author is ${f.author}.` : 'It names no author.' },
    { name: 'size', asked: /\bfile size\b|\bhow (?:big|large)\b|\bhow many (?:mb|kb)\b/i, said: `${f.bytes >= 1048576 ? `${(f.bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.bytes / 1024))} KB`}.` },
    { name: 'scanned', asked: /\bscann?ed\b|\bsearchable\b|\bhas text\b|\bocr\b/i, said: f.scans.length ? `${f.scans.length === f.pages ? 'Scanned: no page has text' : `Pages ${f.scans.join(', ')} have no text`} (OCR makes them searchable).` : 'Every page has text: it is searchable.' },
  ];
}

