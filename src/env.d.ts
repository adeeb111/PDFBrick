/** The app's version (package.json), set when the app is built. */
declare const __APP_VERSION__: string;
/** Branch and short commit the build was made from, e.g. "dev-1.2.1 3619e410". */
declare const __APP_BUILD__: string;
declare module 'imagetracerjs';
/** What Ask PDFBrick knows of PDFBrick itself, collected when the app is built (scripts/knows.mjs). */
declare module 'virtual:pdfbrick-knows' { const k: import('./agent/app-knows').Knows; export default k; }
