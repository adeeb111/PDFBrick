// Ctrl+Z a word at a time, as Word does, in a text the browser edits (Write, Notes). The browser keeps all typing in
// one go as one undo step; its step ends when any text on the page changes, so a hidden text of our own is changed
// just before a word that follows a word and its spaces (a word with the spaces after it is one step), and
// before a new paragraph (Enter is a step of its own). A space typed first after the cursor moved stays with the word
// after it (" X" is one step).

/** Ends the browser's typing step now (a hidden text of our own, in `host`, is changed). */
export function endTypingStep(host: HTMLElement) {
  let cut = host.querySelector<HTMLElement>(':scope > .undocut');
  /* (made with text in it: its first change from nothing does not end the step) */
  if (!cut) { cut = document.createElement('span'); cut.className = 'undocut'; cut.hidden = true; cut.setAttribute('aria-hidden', 'true'); cut.textContent = '0'; host.append(cut); }
  cut.textContent = cut.textContent === '1' ? '0' : '1';
}

/** Makes typing in `ed` undo a word at a time; the hidden text goes in `host` (outside what is saved). */
export function undoByWords(ed: HTMLElement, host: HTMLElement) {
  let typed = { word: false, sep: false };
  const fresh = () => { typed = { word: false, sep: false }; };
  ed.addEventListener('beforeinput', e => {
    /* (an input method composing a letter: part of the typing) */
    if (/Composition/.test(e.inputType)) return;
    if (e.inputType !== 'insertText' || !e.data) { if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') endTypingStep(host); fresh(); return; }
    const word = /[^\s \p{P}]/u.test(e.data.charAt(0));
    if (word && typed.word && typed.sep) { endTypingStep(host); fresh(); }
    if (/[^\s \p{P}]/u.test(e.data)) typed.word = true;
    /* (a word ends at a space: "don't", "e-mail" and "3.14" are one word) */
    if (/[\s\u00a0]$/u.test(e.data)) typed.sep = true; else if (word) typed.sep = false;
  });
  ed.addEventListener('input', e => { const t = (e as InputEvent).inputType; if (t === 'insertParagraph' || t === 'insertLineBreak') { endTypingStep(host); fresh(); } });
  /* (the cursor moved by hand: what is typed next starts afresh) */
  ed.addEventListener('pointerdown', fresh);
  ed.addEventListener('keydown', e => { if (/^(Arrow|Home|End|Page)/.test(e.key)) fresh(); });
}
