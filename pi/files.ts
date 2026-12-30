// The files the Raspberry Pi version opens.
const WRITE = ['docx', 'docm', 'dotx', 'doc', 'odt', 'rtf', 'txt', 'md'], SHEETS = ['xlsx', 'xlsm', 'xltx', 'xls', 'ods', 'csv', 'tsv'];
export const ACCEPT = [...WRITE, ...SHEETS].map(x => `.${x}`).join(',');
export const opens = (name: string) => [...WRITE, ...SHEETS].includes(/\.([^.]+)$/.exec(name)?.[1].toLowerCase() ?? '');
