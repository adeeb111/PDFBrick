/** The app's version (package.json), set when the app is built. */
declare const __APP_VERSION__: string;
/** Branch and short commit the build was made from, e.g. "dev-0.6.0 8db162d". */
declare const __APP_BUILD__: string;
/** True in the Microsoft Store's copy (built by .github/workflows/store.yml with PDFBRICK_STORE=1). */
declare const __STORE_BUILD__: boolean;
