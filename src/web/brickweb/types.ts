// What kind of file a name says it is.
import { mimeOf } from '../assets';
const TYPES: Record<string, string> = { html: 'text/html', htm: 'text/html', xhtml: 'application/xhtml+xml', js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', txt: 'text/plain', xml: 'application/xml', webmanifest: 'application/manifest+json', pdf: 'application/pdf', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', ogg: 'audio/ogg', wav: 'audio/wav' };
export const typeOf = (p: string) => TYPES[(p.split('.').pop() ?? '').toLowerCase()] ?? mimeOf(p);
