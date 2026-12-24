<p align="center">
  <img src="public/icon.svg" width="140" alt="Linen Logo">
</p>

<h1 align="center">
Linen
</h1>

<p align="center">
  <a href="https://github.com/marsaariqi/linen/releases"><img src="https://img.shields.io/github/v/release/marsaariqi/linen?color=orange&label=version&logo=github" alt="Current Version"></a>
  <a href="https://github.com/marsaariqi/linen/actions/workflows/release.yml"><img src="https://github.com/marsaariqi/linen/actions/workflows/release.yml/badge.svg" alt="Build Status"></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/Changelog-CHANGELOG.md-green?logo=gitbook&logoColor=white" alt="Changelog"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-yellow.svg" alt="License"></a>
</p>

**Linen** is a minimalist, high-performance Tauri 2.0 desktop Markdown editor with Obsidian-style CodeMirror 6 Live Preview, interactive GFM tables, real-time split preview, synchronous `pele` Mermaid diagrams, Feishu-ready rich copy, 13 curated themes, and a multi-tab workspace.

## Tech Stack

- **Frontend**: React 19 + TypeScript 6 + Vite 8 + Tailwind CSS 4
- **State**: Zustand (debounced + flush-on-exit Tauri FS persistence)
- **Backend**: Rust (Tauri 2.0 + `single-instance` + `assetProtocol` + strict CSP)
- **Editor & Live Preview**: CodeMirror 6 + `@lezer/markdown` (GFM)
- **Preview & Diagrams**: marked.js + highlight.js + KaTeX + [`obsidianmd/pele`](https://github.com/obsidianmd/pele)
- **Testing**: Vitest + jsdom

## Features

- **Dynamic Multi-Tab Workflow**:
  - Tabs shrink dynamically from `220px` down to `104px` before overflowing horizontally, with pointer-driven drag-to-reorder (floating ghost preview + edge auto-scroll), smart auto-titles and inline rename for unsaved tabs, tab pinning (with bulk-close protection and close confirmation), tab duplication, middle-click close, **Reopen Closed (`Ctrl+Shift+T`)**, and smart right-click **Save / Save As...**.
  - Searchable **All Tabs** card-list overview (`Ctrl+Shift+A`) showing document titles, pinned state, excerpts, word/line counts, file paths, and quick Pin/Save/Close actions.
- **Three View Modes**: **Source** (strictly raw Markdown), **Split** (Source + Preview with Sync Scroll), and **Preview** (full-width reader; press `Ctrl+E` to unlock full-width **Live Edit**).
- **Obsidian-Style CodeMirror 6 Live Preview**:
  - Raw Markdown stays the single source of truth — zero round-trip corruption or raw HTML table leaks.
  - **Interactive GFM Table Editor** inline inside Live Preview (cell editing, `Tab`/`Shift+Tab` navigation, `Shift+Enter` for `<br>`, add/remove rows & columns, column alignment, instant `</> Raw` toggle).
  - Live rendering for headings, bold/italic/strike/code/sub/sup, clickable links (`Ctrl+Click`), interactive task checkboxes, blockquotes, KaTeX math (`$...$` / `$$...$$`), images, and `pele` diagrams (with live preview beneath the fence while editing).
  - Markdown-native formatting toolbar (`Ctrl+B` Bold, `Ctrl+I` Italic, `Ctrl+K` Link, 10×10 GFM Table Grid Selector).
- **Fast, Themeable Mermaid Diagrams (`pele`)**: Sub-millisecond synchronous SVG rendering styled via CSS variables across every theme and PDF print with zero re-render flicker.
- **Copy Buttons (Raw & Feishu-Ready Rich Copy)**:
  - **Source Copy**: one-click raw Markdown copy.
  - **Preview Copy (`Ctrl+Shift+C` globally)**: copies light-theme inline-styled HTML with syntax highlighting and 2× PNG-rasterized diagrams for Feishu, Lark, Notion, and Docs — plus a **Preview Copy Table Format** setting (`Rich HTML Table` vs `Markdown Code Block` for chat apps like Feishu Messenger).
  - Clean inline code pills, interactive GFM task checkboxes, language badges, and hover **Copy** buttons on every code block in Preview.
- **Workspace Sidebar (`Ctrl+\`)**: Segmented **Outline** (code-block-aware headings) and **Files** (lazy workspace folder tree + 10 recent files).
- **13 Curated Themes + Follow System**: Visual swatch picker in Settings featuring Light, Catppuccin Latte, Solarized Light, Everforest Light, Dark, Cat, Tokyo Night, Catppuccin Mocha, Vesper, Nord, Everforest Dark, Gruvbox Material, and Dracula — with theme-harmonized accent and success tokens.
- **Clean Asset & File Handling**:
  - Pasting screenshots writes PNG files to `./assets/` next to saved documents (auto-migrating from temp storage on first save).
  - OS single-instance & CLI file opening, drag-and-drop (`.md`, `.markdown`, `.mdx`, `.txt`), **Save As (`Ctrl+Shift+S`)**, external disk change reload banner, and safe unsaved-change prompts on close.
- **Compact Export Dropdown**: Export standalone HTML or print cleanly to PDF with forced high-contrast light styling.
- **Unified Find & Replace** (`Ctrl+F` / `Ctrl+H`) with match case, whole word, and distinct active-match highlighting.
- **Persisted Zoom**: `Ctrl+Plus`/`Ctrl+Minus`/`Ctrl+0`/`Ctrl+Wheel` across all views with clickable status-bar reset pill.

## Development

```bash
npm install
npm run dev         # Vite dev server (port 5173)
npx tauri dev       # Full Tauri desktop dev
```

## Build & Test

```bash
npm test            # Run Vitest unit tests
npm run lint        # ESLint
npm run build       # tsc -b && vite build
npx tauri build     # Production Tauri build
npm run icons       # Regenerate platform icons from public/icon.svg
```

## Release

See [RELEASE.md](./RELEASE.md) for the release process, CI/CD workflow, and update check setup.

## Project Structure

| Directory            | Purpose                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------- |
| `src/`               | React frontend (`App.tsx`, `index.css`, `themes.css`, `Welcome.md`)                          |
| `src/components/`    | UI components (`EditorPane`, `PreviewPane`, `LivePreviewEditor`, `TabBar`, `TabOverviewModal`, `Sidebar`, `FindReplaceBar`, `SettingsPanel`, etc.) |
| `src/store/`         | Zustand state management (`useTabStore.ts`, `useUpdateStore.ts`)                             |
| `src/lib/`           | Core engines (`markdown.ts`, `gfmTable.ts`, `richCopy.ts`, `tabTitle.ts`, `editorStats.ts`, `imageAssets.ts`, `themes.ts`, `livePreview/`, `storage.ts`) |
| `src-tauri/`         | Rust backend (Tauri 2.0, single-instance, CLI open, capabilities, CSP)                       |
| `.github/workflows/` | CI/CD (cross-platform release builds on `v*` tag push)                                       |

## Roadmap

### Planned

- [ ] Spell check / grammar integration
- [x] Drag-and-drop file opening
- [x] Recent files list & workspace folder browser
- [x] Export to PDF / HTML
- [x] Obsidian-style Live Preview & lossless GFM table editing
- [x] Expanded theme collection & visual swatch picker
- [ ] Custom CSS snippets for preview
- [ ] Plugin/extension system
- [ ] Vim / Emacs keybindings
- [ ] Typewriter / focus mode
- [ ] Presentation mode (slides from markdown)

## License

MIT
