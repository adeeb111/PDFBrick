/** The app's version (package.json), set when the app is built. */
declare const __APP_VERSION__: string;
/** Branch and short commit the build was made from, e.g. "dev-0.6.0 8db162d". */
declare const __APP_BUILD__: string;
/** GrapesJS's interface words in other languages (Web Studio). */
declare module 'grapesjs/locale/*.mjs' { const messages: Record<string, unknown>; export default messages; }
