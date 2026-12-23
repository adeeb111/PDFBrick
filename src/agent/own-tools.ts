// Questions about what PDFBrick itself does to keep things private, answered by the tool's own name before anything is
// looked up: "how do I redact something?" must never come to another tool that looks alike (a cropped page still holds
// what was cut off). Only these few, where a wrong tool would leak what the person means to hide.

/** Asked how, where or whether, or told to do it. */
const HOW = /^\W*(?:(?:please|hi|hello|hey|ok)\W+)*(?:how\s+(?:do|can|would|should|to)\b|where\s+(?:is|are|do|can)\b|can\s+(?:i|you|it|we|pdfbrick)\b|could\s+(?:i|you|we)\b|is\s+(?:there|it)\b|does\s+(?:it|this|pdfbrick)\b|which\s+tool\b|what\s+tool\b|i\s+(?:want|need)\s+to\b|what['’]?s\s+the\s+(?:way|tool)\b)/i;
const TOOLS: { id: string; find: string; asks: RegExp; /** said as an order, it is the tool too: no flow does it */ order?: RegExp }[] = [
  { id: 'redact', find: 'redact', asks: /\b(?:redact\w*|black(?:ing)?\s*(?:out|it\s+out|them\s+out)|censor\w*|blank\s+out|(?:hide|remove|cover(?:\s+up)?|cross\s+out|mask)\s+(?:(?:a|an|the|some|my|this|that|these|those|all|any|part\s+of(?:\s+the)?)\s+)*(?:names?|address(?:es)?|numbers?|phone\s+numbers?|account\s+numbers?|words?|text|lines?|sentences?|paragraphs?|amounts?|salar(?:y|ies)|private\s+\w+|sensitive\s+\w+|confidential\s+\w+))\b/i, order: /^\W*(?:please\s+)?(?:redact|black\s*out|censor)\b/i },
  { id: 'secure-export', find: 'secure export', asks: /\b(?:hidden\s+(?:data|information|text|things|stuff|content)|metadata|personal\s+data|personal\s+information|safe(?:ly)?\s+(?:to\s+)?(?:share|send)|(?:share|send)\s+(?:it\s+|them\s+|a\s+\w+\s+)?safely)\b/i },
  { id: 'unlock', find: 'remove password', asks: /\b(?:(?:remove|take\s+off|delete|get\s+rid\s+of)\s+(?:a|the|my|its)?\s*password|unlock|decrypt|unprotect|take\s+the\s+password\s+off)\b/i, order: /^\W*(?:please\s+)?(?:(?:remove|take\s+off|delete)\s+(?:the|its|my)?\s*password|unlock|decrypt|unprotect|take\s+the\s+password\s+off)\b(?!.*\b(?:and|then)\b)/i },
  { id: 'protect', find: 'add password', asks: /\b(?:password|protect|encrypt|lock)\b/i },
  { id: 'sign', find: 'sign', asks: /\b(?:e-?sign|sign|signature)\b(?!\s+(?:in|up|out)\b)/i, order: /^\W*(?:please\s+)?sign\s+(?:it|this|these|the\s+(?:pdf|file|document|lease|contract|form|letter))\W*$/i },
];
/* "can you lock it", "I want to protect this": asked to be done, which a plan does */
const DO_IT = /^\W*(?:please\s+)?(?:(?:can|could)\s+you\b|i\s+(?:want|need)\s+to\b)/i;
/* about the words of a file, or about another account: not how to use a tool */
const NOT_HERE = /\b(?:wi-?fi|router|account|email|bank|laptop|computer|who\s+signed|signed\s+by|when\s+(?:was|did))\b/i;

/* "convert this to Word", "turn lease.pdf into an Excel file": one file made another kind. Several made one is a plan */
const TURN = /^\W*(?:(?:please|can\s+you|could\s+you|i\s+(?:want|need)\s+to)\s+)*(?:convert|turn|change|make(?=\s+(?:it|this|\S+\.pdf)\b)|export|save|transform)\s+(?!(?:these|them|those|all|both|every)\b)(?:(?!\b(?:and|then|pages?|title|name|author|subject|heading|without|except|but|only|everything|word|docx?|excel|xlsx|spreadsheet|workbook|csv|slides?|presentation|powerpoint|pptx?|pictures?|photos?|images?)\b)[^,;]){1,60}?\s*(?:to|into|as|in)\s+(?:an?\s+)?(?:(?:ms|microsoft)\s+)?(word|docx?|excel|xlsx|power\s?point|pptx)(?:\s+(?:file|document|doc|sheet|presentation|format|copy))?\W*(?:please|thanks?)?\W*$/i;
const KIND: Record<string, [string, string]> = { w: ['pdf-to-word', 'pdf to word'], d: ['pdf-to-word', 'pdf to word'], e: ['pdf-to-excel', 'pdf to excel'], x: ['pdf-to-excel', 'pdf to excel'], p: ['pdf-to-ppt', 'pdf to powerpoint'] };

/** The tools a message names, each with the words that find it in the list of tools; none for any other message. */
export function ownTools(text: string): [id: string, find: string][] {
  const t = text.trim(), turn = TURN.exec(t); if (turn) return [KIND[turn[1][0].toLowerCase()]];
  if (t.length > 160 || (NOT_HERE.test(t) && !/\baccount\s+numbers?\b/i.test(t))) return [];
  /* "is there hidden text in this file?" asks about the file */
  if (/^\W*(?:is|are|does)\b.*\b(?:in|have)\b/i.test(t) && !/\b(?:pdfbrick|a\s+(?:way|tool))\b/i.test(t)) return [];
  for (const x of TOOLS) if (x.order?.test(t) || (HOW.test(t) && x.asks.test(t) && !(DO_IT.test(t) && /^(?:protect|secure-export)$/.test(x.id)))) return x.id === 'sign' ? [[x.id, x.find], ['sign-cert', x.find]] : [[x.id, x.find]];
  return [];
}
