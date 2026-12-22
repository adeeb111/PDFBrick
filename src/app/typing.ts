/* Typing not kept yet (a text box in Edit keeps it a moment after the last key): each editor adds what keeps its own now.
   Called before anything that looks at, leaves or closes a file. */
export const typing = new Set<() => void>();
export function keepTyping() { for (const f of typing) f(); }
