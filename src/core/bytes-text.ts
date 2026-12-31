/** The value of a files field: each file as base64. */
export const toText = (b: Uint8Array): string => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
export const fromText = (v: string): Uint8Array[] => v.split(/\s+/).filter(Boolean).map(x => Uint8Array.from(atob(x), c => c.charCodeAt(0)));
