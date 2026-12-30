// The files the Raspberry Pi version opens.
const WRITE = ['docx', 'docm', 'dotx', 'doc', 'odt', 'rtf', 'txt', 'md'], SHEETS = ['xlsx', 'xlsm', 'xltx', 'xls', 'ods', 'csv', 'tsv'], SLIDES = ['pptx', 'pptm', 'potx'];
// a drawing is a PDF: its pages are drawn on
const DRAWN = ['pdf'];
const ALL = [...WRITE, ...SHEETS, ...SLIDES, ...DRAWN];
export const PHOTOS = '.png,.jpg,.jpeg,.webp';
export const ACCEPT = ALL.map(x => `.${x}`).join(',');
export const opens = (name: string) => ALL.includes(/\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? '');
