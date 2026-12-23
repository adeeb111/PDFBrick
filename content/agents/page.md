## Connect it {#connect}

1. Install the [Windows app](/get). Everything runs on your PC.
2. In PDFBrick, open **Ask** and choose **Your agent** at the top (or in **Settings → Intelligence**). It is off until you do. Ask stays, and answers offline.
3. Copy the settings shown there into your AI app. They hold the right path for your PC. Or start from one of these, with your own name in place of `YOU`:

### Claude Desktop, Cursor

In `%APPDATA%\Claude\claude_desktop_config.json` or `%USERPROFILE%\.cursor\mcp.json`:

```
{
  "mcpServers": {
    "pdfbrick": {
      "command": "C:\\Users\\YOU\\AppData\\Local\\PDFBrick\\pdfbrick.exe",
      "args": ["mcp"]
    }
  }
}
```

### VS Code

In `.vscode\mcp.json`. The list is called `servers` here:

```
{
  "servers": {
    "pdfbrick": {
      "type": "stdio",
      "command": "${env:LOCALAPPDATA}\\PDFBrick\\pdfbrick.exe",
      "args": ["mcp"]
    }
  }
}
```

### Claude Code

In PowerShell:

```
claude mcp add --transport stdio --scope user pdfbrick '--' "$env:LOCALAPPDATA\PDFBrick\pdfbrick.exe" mcp
```

### Codex

In `%USERPROFILE%\.codex\config.toml`. The longer time is for OCR on long scans:

```
[mcp_servers.pdfbrick]
command = 'C:\Users\YOU\AppData\Local\PDFBrick\pdfbrick.exe'
args = ["mcp"]
startup_timeout_sec = 30
tool_timeout_sec = 960
```

This keeps the AI app to your Documents folder. For another one, add `"--folder"` and its full path to `args`. The folder has to exist.

## What it can call {#tools}

| MCP tool | What it does |
|---|---|
| `list_tools` | Finds a tool by words, such as "compress" or "table" |
| `tool_settings` | Shows a tool's settings, their values and defaults |
| `read_text` | A PDF's text as Markdown, page by page |
| `search_files` | Which file and page hold some words, in a folder of PDF, Office and text files |
| `check_pdf` | Tests a PDF: page count, text it must hold, fonts, scripts, metadata, signatures, size |
| `fill_form` | Puts answers into a form's fields, as a new file |
| `redact` | Takes words, or details such as e-mail addresses, out for good and checks the new file |
| `read_office` | What a Word, Excel or PowerPoint file says, in numbered pieces: blocks, cells with their formulas, a slide's items |
| `change_office` | Changes such a file as a list, into a new file. In Word as tracked changes |
| `create_office` | Makes slides, a workbook or a document from a description; PDFBrick lays it out |
| `check_office` | Tests one: errors in formulas, text that runs off a slide |
| `page_pictures` | Pages as pictures, so the app can look at what it made |
| `run_tool` | Runs one of {{SCRIPTABLE}} tools and writes the result as a new file |
| `run_workflow` | Runs a workflow you saved. PDFBrick asks you first |

Every answer but `read_text`'s also comes as data (`structuredContent`): the new files, warnings, matches, passed or not.

The full list, with every setting as data: [tools.json](/agents/tools.json).

## Jobs worth handing over {#jobs}

| Job | Calls |
|---|---|
| A scanned table into Excel | `run_tool` **ocr**, then `run_tool` **tables-to-excel** on the result |
| Which contract says it? | `search_files` with the words and the folder: file, page and the words around |
| Change a contract or a budget | `read_office`, `change_office`, then `page_pictures` to look. You see each change when you open the file, and keep it or not |
| Make a deck | `create_office` with what goes on each slide |
| Fill in a form | `tool_settings` **form-data** with the file lists its fields, then `fill_form` |
| Take names out before sharing | `redact` with the words. If some of it cannot be taken out, it writes no file and says why |
| Run a saved workflow on a folder | `run_workflow` with its .brickflow file. PDFBrick shows you the steps and the files; it runs only if you say yes |
| Make a PDF smaller | `run_tool` **compress** with `level` |
| A clean copy to send | `run_tool` **secure-export**: it lists what it removed and what is still there |
| A gate before sending | `check_pdf`: pages, words, fonts, no scripts. Each one passes or fails |

## From a script {#cli}

The same tools, without an AI app or MCP. The program is not on PATH, so name it in full:

```
$pdfbrick = "$env:LOCALAPPDATA\PDFBrick\pdfbrick.exe"
& $pdfbrick tools --json | Out-String
& $pdfbrick run ocr scan.pdf --lang eng -o scan-text.pdf --json | Out-String
& $pdfbrick check invoice.pdf --pages 1 --contains "Invoice" --json | Out-String
```

`--json` prints one line for each file:

```
{"file":"scan.pdf","ok":true,"changed":true,"wrote":["scan-text.pdf"],"messages":[],"warnings":[]}
```

| Exit code | Meaning |
|---|---|
| 0 | Done |
| 1 | A file could not be done, or a check failed |
| 2 | The command was wrong |
| 3 | Stopped by the time limit |

## What an AI app cannot do {#safe}

- **Leave its folder.** Files elsewhere are refused.
- **Change or replace your files.** Every result is a new file.
- **Run a workflow without you.** A window in PDFBrick names its steps, the files and where the results go. No answer in 2 minutes is a no. After a folder workflow you agreed to, its files are in the folder's Done or Review.
- **Write programs or scripts.** Files taken out of a PDF that are not documents, pictures or data get `.txt` after their name.
- **See words you hide.** Settings → Intelligence has a list for names, amounts or anything else. The app gets a mark such as `[hidden 1]` in their place, and in page pictures they are covered. A name is known with other signs between its words too (`Ann_Lee.pdf`, `ann-lee`), and an amount however it is written. Another form of a name (only its first word, or "Lee, Ann") is not: add it to the list. It works for what goes through PDFBrick: an app that opens the file by itself still sees them.
- **Upload anything through PDFBrick.** It has no server. But what your AI app reads, it may send to its own service: that is between you and that app.

Turn it off in the same place, and a running job stops too.

## Know the limits {#limits}

- Windows only. PDFBrick Web has no MCP and no command line.
- {{WINDOWS}} tools are windows to work in, for a person, and cannot be called: Sign, Compare and Fill many forms are among them.
- `read_text` says when a page holds invisible, white or tiny text, text off the page, or words written as orders to an AI. It does not notice text covered by a shape or picture, cut off, or fully transparent.
- `read_text` gives about 60,000 characters at a time, then says which page to go on from.
- `search_files` looks at the newest 5,000 files of a folder, up to 400 in one call, and says where to go on.
- `redact` does not see words inside pictures. It asks before it goes on when a page could not be read. Look at the pages before you send the file.
- Scans have no text until `ocr` has run.
- Two jobs run at once. A third is told to try again. Looking up tools and settings never waits.
- Old .doc, .xls and .ppt files are read, and a change to one is saved as .docx, .xlsx or .pptx. What does not come over is named.

## For your agent's own notes {#guide}

Paste [this short guide](/agents/guide.md) into your project's AGENTS.md or CLAUDE.md, so your agent knows when to use PDFBrick and how.
