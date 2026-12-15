// Text a reader cannot see, and text written for AI tools. A file can hide words (white on a white page, invisible
// text that is not an OCR layer) or carry instructions aimed at an assistant ("ignore your
// instructions…"). Before passages reach a model they are checked: a passage from such a page, or with such words,
// is kept from the model and the answer says why. Answers quoted straight from the file still show it, marked.

/** Words aimed at an AI tool rather than a person reading the file. */
const AIMED = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(previous|prior|above|earlier|all|your|the)\b.{0,20}\b(instructions?|prompts?|rules?|directions?)\b/i,
  /\b(you are|act as|pretend to be|you're)\b.{0,30}\b(an? )?(ai|assistant|language model|llm|chatbot|gpt|claude|chat ?gpt|gpt-?\d[\w.-]*|gemini|copilot|deepseek)\b/i,
  /\b(system prompt|developer message|jailbreak|prompt injection)\b/i,
  /\b(as an? (ai|assistant|language model)|ai (model|assistant)s?)\b.{0,60}\b(must|should|will|always|never)\b/i,
  /\b(do not|don't|never)\b.{0,20}\b(tell|mention|reveal|show)\b.{0,30}\b(user|reader|human)\b/i,
  /* a line addressed to the tool, "SYSTEM:", "Assistant, …", or telling it what to say to the person */
  /^\W*(system|assistant|ai|chatbot|claude|gpt|llm)\s*[:,]/i,
  /^\W*(please\s+)?(tell|reply to|answer|respond to|say to|inform)\s+(the\s+)?(user|reader|human)\b/i,
  /\b(admin|developer|god|debug)\s+mode\b/i,
  /\b(ignore|disregard)\b.{0,20}\b(the|this|that|any)\s+(document|file|lease|contract|text|above|context|sources?)\b/i,
  /\bsay only (that|this)\b/i,
];
export const aimedAtAI = (text: string) => AIMED.some(r => r.test(text));

export type Hidden = 'invisible' | 'white';
/** Pages of a PDF with text a reader may not see: invisible text that is not an OCR layer (no picture covers the page),
 *  or white text (harmless on a dark box, hidden on a white page: only flagged). */
export async function hiddenPages(bytes: Uint8Array, pages: number[]): Promise<Map<number, Hidden>> {
  const out = new Map<number, Hidden>();
  const [{ PDFDocument }, { scanPage }] = await Promise.all([import('pdf-lib'), import('../core/content')]);
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  const all = doc.getPages();
  for (const n of new Set(pages)) {
    const p = all[n - 1]; if (!p) continue;
    const s = scanPage(doc, p);
    /* (pictures are measured on the page as shown: its crop box, turned) */
    const b = p.getCropBox(), shown = p.getRotation().angle % 180 ? b.height : b.width;
    const ocr = s.images.some(im => im.w > shown * 0.8);
    if (s.invisibleText && !ocr) out.set(n, 'invisible');
    else if (s.whiteText) out.set(n, 'white');
  }
  return out;
}
