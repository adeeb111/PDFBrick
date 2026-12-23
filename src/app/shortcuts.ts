// The keyboard shortcuts, for Settings ▸ Keyboard shortcuts. Each group is kept next to what it describes: change a
// key in shell.ts, keys.ts, reader or Draw, and change it here too (Draw's tool letters are read from Draw itself).
export const SHORTCUTS: { group: string; keys: [string, string][] }[] = [
  { group: 'Everywhere', keys: [
    ['Ctrl+S', 'Save'], ['Ctrl+Shift+S', 'Save as'], ['Ctrl+Z', 'Undo'], ['Ctrl+Y or Ctrl+Shift+Z', 'Redo'],
    ['F6, Shift+F6', 'Move between the areas of the window'], ['Alt', 'Show a letter on every button; press it to click'], ['Esc', 'Close a menu, dialog or search'],
    ['Alt+Left, Alt+Right', 'Back and forward'], ['Ctrl+Tab, Ctrl+Shift+Tab', 'Next and previous open file'], ['Ctrl+W', 'Close the file shown'],
    ['F11', 'Full screen'], ['Ctrl+F1', 'Fold or show the tools'],
  ] },
  { group: 'Main window', keys: [
    ['Ctrl+O', 'Open files'], ['Ctrl+P', 'Print'], ['Ctrl+F', 'Find in the open files'], ['Ctrl+Shift+F', 'Search your folders (Windows app)'], ['Ctrl+`', 'Terminal'],
  ] },
  { group: 'Reading', keys: [['Ctrl+= and Ctrl+−', 'Zoom in and out'], ['Hold Space', 'Hand: drag the page'], ['Arrow keys', 'Move through the page thumbnails'], ['Page Up, Page Down, Home, End', 'Turn the pages']] },
  { group: 'Edit', keys: [['Ctrl+H', 'Replace'], ['Ctrl+L, Ctrl+E, Ctrl+R, Ctrl+J', 'Align left, centre, right, justify'], ['Ctrl+1, Ctrl+2, Ctrl+5', 'Line spacing 1, 2 and 1.5'], ['Ctrl+[ and Ctrl+]', 'Smaller and larger text'], ['Ctrl+= and Ctrl+Shift+=', 'Subscript and superscript']] },
  { group: 'Sheets', keys: [['F2', 'Edit the cell'], ['Ctrl+B, Ctrl+I', 'Bold and italic'], ['Ctrl+A', 'Select all']] },
  { group: 'Terminal', keys: [['Ctrl+C', 'Stop the running command'], ['Ctrl+L', 'Clear the screen'], ['Ctrl+S, Ctrl+X, Ctrl+F', 'In nano: save, close, find']] },
  { group: 'Compare files', keys: [['F7, Shift+F7', 'Next and previous change']] },
  { group: 'Draw', keys: [['Delete', 'Delete what is selected'], ['[ and ]', 'Thinner and thicker lines'], ['P', 'Device icons'], ['Tab', 'Next item'], ['Esc', 'Back to Select']] },
];
