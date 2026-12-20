<p align="center">
  <img src="docs/logo.svg" width="88" alt="Dropbrief logo">
</p>

<h1 align="center">Dropbrief</h1>

<p align="center">
  <b>Write prompts for Claude Code the way you'd explain a problem to a colleague:<br>
  plain words, numbered steps, screenshots, code and errors.</b><br>
  Then hand Claude a single path.
</p>

<p align="center">
  <img src="docs/screenshot.jpg" width="820" alt="Dropbrief editor with a step, a screenshot and its caption">
</p>

## Why

Explaining a UI bug or a feature to Claude Code in a terminal is awkward: screenshots end up scattered
across Downloads, error messages get mangled, and long prompts are hard to edit. Dropbrief is a small
Windows editor made only for that job:

- **Paste a screenshot** (`Win+Shift+S`, then `Ctrl+V`): it is saved next to the prompt and gets a caption field.
- **Drop files** from Explorer: images become screenshots, logs and source files become code blocks, anything else is attached.
- **Paste an error or a stack trace**: it lands in a red *Error* block. Paste code: it gets syntax highlighting. Paste a URL: it becomes a link with the page title.
- **Type `/`** for blocks: *Step* (auto-numbered), *Screenshot*, *Code*, *Error*, *Note*, *To-do list*, *File*…
- **Drag blocks** around with the handle on the left; step numbers follow.
- **Copy for Claude** (`Ctrl+Shift+C`) puts `Read D:\Prompts\…\prompt.md and do the task…` on the clipboard.
  **Run in Claude Code** (`Shift+F10`) opens a terminal in the project's repository with that instruction.
- Projects, drafts / sent / done, autosave, history, search (`Ctrl+Shift+F`), dark and light theme, English and Polish.

<p align="center">
  <img src="docs/slash-menu.jpg" width="620" alt="Slash menu with Step, Screenshot, Code, Error and Note blocks">
</p>

## What Claude Code gets

Every prompt is a plain folder you own:

```
D:\Prompts\my-app\2026-12-20-login-button-does-nothing\
├── prompt.md          ← give this path to Claude Code
└── assets\
    └── 01-open-the-login-page.png
```

`prompt.md` is ordinary Markdown. Claude Code doesn't open images linked from Markdown on its own, so Dropbrief
adds a short list of the attachments with absolute paths at the top (you can switch it off in Settings):

````markdown
# Login button does nothing

> **Attachments.** The files are in the assets/ folder next to this file. Open every image before you answer:
>
> - `D:\Prompts\my-app\2026-12-20-login-button-does-nothing\assets\01-open-the-login-page.png` — Step 1: The button stays grey

## Step 1. Open the login page

![The button stays grey](assets/01-open-the-login-page.png)
*The button stays grey*

**Error:**

```text
TypeError: Cannot read properties of undefined (reading 'token')
```
````

## Install

Download the installer or the portable `.exe` from [Releases](https://github.com/mateuszsury/dropbrief/releases).
Dropbrief needs the Microsoft Edge WebView2 runtime, which ships with Windows 10 and 11.

The builds are not code-signed yet, so Windows SmartScreen may warn on first start (*More info → Run anyway*).

## Keyboard

| Shortcut | Action |
|---|---|
| `Ctrl+N` | New prompt |
| `Ctrl+V` | Paste screenshot, code, error or link |
| `/` | Block menu |
| `Ctrl+Shift+C` | Copy for Claude |
| `Shift+F10` | Run in Claude Code |
| `Ctrl+Shift+F`, `Ctrl+P`, `Shift Shift` | Search |
| `Ctrl+W`, `Ctrl+Tab` | Close / switch tab |
| `Ctrl+,` | Settings |

## Build from source

Requirements: Go 1.26+, Node 22+, [Wails v2](https://wails.io) (`go install github.com/wailsapp/wails/v2/cmd/wails@latest`).

```powershell
wails dev                 # live-reloading development build
wails build               # build\bin\dropbrief.exe
wails build -nsis         # installer (needs NSIS)
```

Tests:

```powershell
go test ./...
cd frontend; npm test; npm run typecheck
```

Set `DROPBRIEF_CONFIG_DIR` to keep settings somewhere other than `%APPDATA%\Dropbrief` (useful for testing or a portable setup).

### How it's built

- **Go + Wails v2**: file storage (`internal/store`), settings, link titles, launching Claude Code. Screenshots are served to the editor through a small asset middleware.
- **React + TipTap (ProseMirror)**: the block editor, with custom nodes for steps, screenshots, attachments, notes and code/error blocks (`frontend/src/editor`).
- **Markdown writer** (`frontend/src/lib/markdown.ts`): turns the editor document into `prompt.md`; the editor document itself is kept in `.dropbrief.json` next to it.

## License

[MIT](LICENSE)
