// Edit, Draw and Inspect arrive in later milestones. Their tabs exist now so the
// layout never shifts; each says honestly what is coming and when.
const INFO: Record<string, { title: string; text: string; m: number }> = {
  edit: { title: 'Edit', text: 'Highlight, comment, text boxes, signatures, forms and redaction.', m: 2 },
  draw: { title: 'Draw', text: 'TopoDraw on any page: pens, shapes, connectors, tables, stamps and layers, plus a blank canvas.', m: 3 },
  inspect: { title: 'PDF Detective', text: 'Scripts, attachments, links, signatures, revisions, fonts, permissions and metadata.', m: 4 },
};

export function mountPlaceholder(el: HTMLElement, ws: string) {
  const i = INFO[ws];
  el.innerHTML = `<div class="empty"><div class="drop"><h1>${i.title}</h1><p>${i.text}</p><p>Arrives in milestone ${i.m}.</p></div></div>`;
}
