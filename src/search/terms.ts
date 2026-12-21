// The words of a text as the index and Ask compare them: MindBot's own reading (mindbot/terms), so PDFBrick's word list
// on disk (store.ts), Ask's search (agent/find.ts) and MindBot's engine always split a text alike. One implementation:
// when MindBot reads words another way it raises TERMS_VERSION, and store.ts makes its word list again.
export { terms, stem, QUIET, TERMS_VERSION } from 'mindbot/terms';
