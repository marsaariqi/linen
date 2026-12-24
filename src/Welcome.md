<p align="center">
  <img src="/icon.svg" width="140" alt="Logo" />
</p>

<h1 align="center">Welcome to Linen 🤍</h1>

---

## Getting Started

Linen lets you write and preview Markdown with **real-time rendering**, **Mermaid diagrams**, **syntax highlighting**, and **multiple tabs**. Everything stays on your machine — no cloud, no accounts.

## View Modes

Press `Ctrl+Shift+V` to cycle through modes, or click the toolbar buttons:

| Icon      | Mode        | Description                                                                                  |
| --------- | ----------- | -------------------------------------------------------------------------------------------- |
| &lt;/&gt; | **Source**  | Edit raw Markdown in CodeMirror 6 with line numbers, syntax highlighting, and Copy           |
| ║         | **Split**   | Raw Source (left) + live rendered Preview (right) with optional Sync Scroll                  |
| 📖        | **Preview** | Full-width rendered reader — click **Edit** or press `Ctrl+E` to unlock full-width Live Edit |

> **Pro tip**: In **Live Edit** (`Ctrl+E` in Preview), raw Markdown remains the single source of truth — headings, checkboxes, KaTeX math, `pele` diagrams, and interactive **GFM tables** render inline while keeping 100% pure Markdown with zero HTML corruption.

---

## Keyboard Shortcuts

| Shortcut         | Action                                          |
| ---------------- | ----------------------------------------------- |
| `Ctrl+S`         | Save current file                               |
| `Ctrl+Shift+S`   | Save As...                                      |
| `Ctrl+O`         | Open `.md`, `.markdown`, `.mdx`, or `.txt` files|
| `Ctrl+N`         | New untitled tab                                |
| `Ctrl+W`         | Close current tab (with unsaved / pinned prompt)|
| `Ctrl+Shift+T`   | Reopen recently closed tab                      |
| `Ctrl+Tab`       | Next tab                                        |
| `Ctrl+Shift+Tab` | Previous tab                                    |
| `Ctrl+Shift+A`   | Open searchable **All Tabs** card overview      |
| `Ctrl+Shift+C`   | Copy formatted preview (Feishu / Docs ready)    |
| `Ctrl+\`         | Toggle sidebar (Outline & Workspace Files)      |
| `Ctrl+F` / `H`   | Find / Find & Replace                           |
| `Ctrl+Shift+V`   | Cycle view modes (Source → Split → Preview)     |
| `Ctrl+E`         | Toggle Live Edit / Lock in the preview pane     |
| `Ctrl+B` / `I`   | Bold / Italic in the editor                     |
| `Ctrl+K`         | Insert link in Live Edit                        |
| `Ctrl+Plus/-`    | Zoom in / out across all views (`Ctrl+0` reset) |

---

## Markdown Features

### Text Formatting

**Bold**, _italic_, ~~strikethrough~~, `inline code`
Subscript: `H~2~O` renders as H~2~O
Superscript: `E=mc^2^` renders as E=mc^2^

### Headings

# Heading 1

## Heading 2

### Heading 3

### Lists

- Unordered item
- Another item
  - Nested item

1. First ordered item
2. Second ordered item

### Task Lists

- [x] Completed task
- [x] Install Linen
- [ ] Deploy to GitHub Releases

### Blockquotes

> The best time to plant a tree was 20 years ago.
> The second best time is now.

### Links

Links open in your default browser (with a confirmation dialog):

[Linen on GitHub](https://github.com/marsaariqi/linen)

### Footnotes

You can add footnotes like this[^1].

[^1]: This is the footnote text.

### Images

You can paste images from your clipboard or insert them via URL:

![Yotsuba](yotsuba.jpg)

### Tables

| Feature                   | Supported |
| ------------------------- | --------- |
| Live Preview & GFM Tables | ✅        |
| Syntax Highlighting       | ✅        |
| Mermaid Diagrams (`pele`) | ✅        |
| Multi-tab + Card Overview | ✅        |
| 13 Themes + Follow System | ✅        |
| Feishu-Ready Rich Copy    | ✅        |
| Find & Replace            | ✅        |
| `./assets/` Image Paste   | ✅        |

### Code Blocks

**JavaScript**

```javascript
function greet(name) {
	console.log(`Hello, ${name}!`);
}
greet("World");
```

**Python**

```python
def fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        yield a
        a, b = b, a + b
```

**Rust**

```rust
fn main() {
    println!("Linen is built with Tauri + Rust!");
}
```

---

## LaTeX Support

Render mathematical formulas with KaTeX:

**Inline Math**: $E = mc^2$

**Block Math**:

$$\sum_{i=1}^{n} i^2 = \frac{n(n+1)(2n+1)}{6}$$

---

## Mermaid Diagrams

Embed diagrams directly in your Markdown:

```mermaid
graph TD
    A[Open Linen] --> B{Choose View Mode}
    B -->|Source| C[Write Markdown]
    B -->|Split| D[Edit + Preview]
    B -->|Preview| E[Read Rendered Output]
    C --> F[Save to Disk]
    D --> F
    E --> F
    F --> G[🎉 Done!]
```

```mermaid
sequenceDiagram
    participant U as You
    participant L as Linen
    participant FS as File System
    U->>L: Open .md file
    L->>FS: readTextFile()
    FS-->>L: file contents
    L->>U: Display in editor
    U->>L: Edit content
    L->>FS: writeTextFile()
    FS-->>L: saved ✅
```

---

## Themes

Linen includes **13 curated themes** (plus **Follow System**) with a visual swatch picker in **Settings**:

| Mode      | Themes                                                                                                  |
| --------- | ------------------------------------------------------------------------------------------------------- |
| **Light** | Light, Catppuccin Latte, Solarized Light, Everforest Light                                              |
| **Dark**  | Dark, Cat 🐱, Tokyo Night, Catppuccin Mocha, Vesper, Nord, Everforest Dark, Gruvbox Material, Dracula   |

---

## Tips

- **Copy for Feishu / Docs**: Press `Ctrl+Shift+C` from any view (or click **Copy** in Preview) to copy formatted rich HTML (with light-theme styles, highlighted code, and PNG-rendered diagrams) ready to paste into Feishu, Lark, Notion, or Google Docs. In **Settings → Preview Copy Table Format**, switch between **Rich HTML Table** (for Docs/Notion) and **Markdown Code Block** (for Feishu Messenger/chat). Use **Copy** in Source mode for raw Markdown.
- **Export**: In Preview mode, open the **Export** dropdown to save a standalone HTML file or print cleanly to PDF with automatic high-contrast light styling (including `pele` diagrams).
- **Tab Management**: Unsaved tabs automatically derive smart titles from their first heading or line (double-click to rename), pin important tabs to keep them safe from bulk closes, duplicate tabs, reopen accidentally closed tabs with `Ctrl+Shift+T`, drag to reorder, or press `Ctrl+Shift+A` for the searchable **All Tabs** card overview.
- **Live Preview Tables**: In Live Edit, click any table cell to edit inline, press `Tab` to move across cells (auto-adding rows at the end), `Shift+Enter` for `<br>`, or use the table toolbar to add/remove rows & columns and toggle alignment — always saving pure GFM Markdown.
- **Workspace & Recent Files**: Open the Sidebar (`Ctrl+\`) and switch to the **Files** tab to browse a project folder or jump back to recent files.
- **Drag and Drop**: Drag `.md`, `.markdown`, `.mdx`, or `.txt` files directly into Linen to open them as tabs.
- **Pasted Images**: Pasting screenshots saves PNG files cleanly into `./assets/` next to your saved document instead of cluttering Markdown with base64 blobs.
- **Zooming**: Use `Ctrl + Mouse Wheel` or `Ctrl` and `+/-` to adjust font size across Source, Live Edit, and Preview (`Ctrl + 0` or click the status-bar size badge to reset).
- **Auto-save & External Changes**: Your session persists automatically, and Linen notifies you if an open file changes on disk externally.

---

_Happy writing! ✍️_
