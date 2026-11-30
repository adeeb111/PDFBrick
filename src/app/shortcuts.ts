// The keyboard shortcuts, for Settings ▸ Keyboard shortcuts. Each group is kept next to what it describes: change a
// key in shell.ts, keys.ts, reader or Draw, and change it here too (Draw's tool letters are read from Draw itself).
export const SHORTCUTS: { group: string; keys: [string, string][] }[] = [
  { group: 'Everywhere', keys: [
    ['Ctrl+O', 'Open files'], ['Ctrl+S', 'Save'], ['Ctrl+P', 'Print'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'],
    ['Ctrl+F', 'Find in the open files'], ['Ctrl+Shift+F', 'Search your folders (Windows app)'], ['Ctrl+`', 'Terminal'],
    ['F6, Shift+F6', 'Move between the areas of the window'], ['Alt', 'Show a letter on every button; press it to click'], ['Esc', 'Close a menu, dialog or search'],
  ] },
  { group: 'Reading', keys: [['Ctrl+= and Ctrl+−', 'Zoom in and out'], ['Hold Space', 'Hand: drag the page'], ['Arrow keys', 'Move through the page thumbnails']] },
  { group: 'Compare files', keys: [['F7, Shift+F7', 'Next and previous change']] },
  { group: 'Draw', keys: [['Delete', 'Delete what is selected'], ['[ and ]', 'Thinner and thicker lines'], ['P', 'Device icons'], ['Tab', 'Next item'], ['Esc', 'Back to Select']] },
];
