# Changelog

## v0.3.2 (2026-12-24)

### New Features & Quality-of-Life Polish

- **Smart Auto-Titles & Inline Tab Rename**:
  - Unsaved tabs automatically derive clean, readable display titles from their first `# Heading` or first content line (preserving identifiers like `FOO_BAR_010`) across the tab bar, Tab Overview search, window title, and default **Save As / Export HTML** filenames.
  - Double-click any unsaved tab title (or right-click → **Rename Tab**) to set a custom label inline, persisted across sessions.
- **Tab Pinning, Duplication & Reopen Closed Tab (`Ctrl+Shift+T`)**:
  - Pin important tabs from the tab context menu or Tab Overview — pinned tabs stay grouped on the left, stay protected during **Close Others** / **Close All**, and show a dedicated confirmation modal (**Cancel / Unpin / Close Anyway**) when explicitly closed.
  - Added **Duplicate Tab** and an in-memory **Reopen Closed Tab** undo stack (`Ctrl+Shift+T` or tab context menu) holding the last 20 closed tabs.
  - Replaced HTML5 tab dragging with native pointer-event reordering featuring a floating ghost tab preview, 3px drop-edge indicator, and automatic horizontal edge-scrolling — fixing tab drag-and-drop inside Tauri WebView2 while keeping OS file drop intact.
- **Preview Visual & Reader Enhancements**:
  - Removed `@tailwindcss/typography`'s decorative backticks around inline `<code>` pills in Preview and PDF export so Preview matches Live Edit and Rich Copy.
  - Added subtle language badges (`TS`, `SQL`, `JSON`, etc.) in the top-right corner of fenced code blocks beside the hover **Copy** button.
  - Made GFM task list checkboxes (`- [ ]` / `- [x]`) clickable directly in Preview, with scroll-lock stabilization so toggling tasks in Split View with Sync Scroll never jumps the Preview pane.
- **Global Rich Copy (`Ctrl+Shift+C`), Startup Update Badge & Richer Status Bar**:
  - Press `Ctrl+Shift+C` from any view mode (`Source`, `Split`, `Preview`, or `Live Edit`) to copy Feishu/Docs-ready formatted HTML with syntax highlighting and rasterized diagrams.
  - Added a silent startup update check that displays a subtle indicator dot on the Settings gear icon when a new release is ready to install.
  - Upgraded the Status Bar with live cursor position (`Ln X, Col Y`), selected word & character counts (`14 / 219 Words`), and estimated reading time (`~1 min read`).

## v0.3.1 (2026-12-24)

### New Features

- **In-App Auto-Updater**:
  - Integrated Tauri 2's official `tauri-plugin-updater` and `tauri-plugin-process` with cryptographically signed GitHub Releases (`latest.json`).
  - **Settings → Check for Updates** now offers a one-click **Download & Install** button with a live download progress bar, automatically flushing your session to disk before installing and relaunching Linen with all open and unsaved tabs preserved.
  - Keeps a graceful fallback to the GitHub Releases API in dev mode or for unsigned releases.

## v0.3.0 (2026-12-24)

### Major Overhaul & New Features

- **CodeMirror 6 Live Preview (Replacing Tiptap)**:
  - Replaced the Tiptap WYSIWYG stack with an Obsidian-style **CodeMirror 6 Live Preview** engine where raw Markdown is always the single source of truth — permanently eliminating table-to-HTML corruption, alignment loss, and round-trip drift.
  - Added an **Interactive GFM Table Widget** directly inside Live Preview with inline cell editing, `Tab`/`Shift+Tab` cell navigation (auto-appending rows), `Shift+Enter` for `<br>`, `+ Row`/`− Row`/`+ Col`/`− Col`/Alignment toolbar, and instant `</> Raw` Markdown switching.
  - Added inline rendering for headings, bold/italic/strikethrough/sub/sup/code, clickable links (`Ctrl+Click`), interactive task checkboxes, blockquotes, shaded code blocks, KaTeX math (`$...$` / `$$...$$`), horizontal rules, images, and live `pele` diagrams (including live preview beneath the fence while editing diagram source).
  - Unlock Preview (`Ctrl+E`) into full Obsidian-style Live Edit with a Markdown-native formatting toolbar (`Ctrl+B` Bold, `Ctrl+I` Italic, `Ctrl+K` Link, 10×10 Table Grid Selector), while keeping Source strictly raw Markdown.
- **Mermaid Engine Migrated to `obsidianmd/pele`**:
  - Replaced `mermaid` with zero-dependency, synchronous `pele@1.13.0` — removing 123 packages and speeding up production builds ~17×.
  - Full CSS-variable theming (`--pele-*`) across Light, Dark, Cat, and PDF print modes with instant theme switching and zero diagram re-render flicker.
- **Copy Buttons (Raw Markdown & Feishu-Ready Rich Copy)**:
  - Added **Copy** in the Source pane (raw Markdown) and **Copy** in the Preview pane (formatted rich HTML).
  - Preview rich copy inlines light-theme semantic + syntax-highlighting styles, strips duplicate KaTeX MathML/UI chrome, and rasterizes `pele` diagrams to 2× PNGs so pasting into Feishu, Lark, Notion, or Docs preserves full formatting even from Dark or Cat mode.
  - Added **Settings → Preview Copy Table Format** to switch between **Rich HTML Table** (default, for Docs/Notion) and **Markdown Code Block** (ideal for Feishu Messenger/chat) with zero extra clicks at copy time.
  - Consolidated **Export HTML** and **Export PDF** into a single compact **Export** dropdown menu in the Preview toolbar.
  - Added hover **Copy** buttons on every code block in Preview.
- **Dynamic Tab Bar & Card-List Tab Overview**:
  - Tabs now dynamically shrink from `220px` down to `104px` before overflowing horizontally, with scroll fade indicators and pinned `+` & **All Tabs** (`Ctrl+Shift+A`) controls outside the scroll strip.
  - Added a searchable **Tab Overview** card grid displaying document titles, dirty indicators, 4-line plain-text excerpts, word/line counts, file paths, quick Save/Close actions, and arrow-key navigation.
  - Added middle-click tab close, double-click empty strip to create a tab, drag-and-drop tab reordering, and smart right-click **Save / Save As...** options (`Save` + `Save As...` for saved files; `Save As...` only for untitled tabs).
- **Expanded Theme Collection & Visual Theme Picker**:
  - Added 10 curated Antigravity-inspired themes alongside Light, Dark, and Cat: **Catppuccin Latte**, **Solarized Light**, **Everforest Light**, **Tokyo Night**, **Catppuccin Mocha**, **Vesper**, **Nord**, **Everforest Dark**, **Gruvbox Material**, and **Dracula** — each with hand-tuned UI tokens, CodeMirror surfaces, `highlight.js` syntax colors, and matching `pele` diagram variables.
  - Replaced the plain theme dropdown in Settings with a visual swatch card picker grouped by Light and Dark modes plus a **Follow System** toggle.
- **Workspace Sidebar, OS File Open & Asset Hygiene**:
  - Upgraded the Sidebar with **Outline | Files** tabs: browse workspace folders lazily, open files on click, and jump to your 10 most recent files.
  - Added **single-instance + CLI file opening** in the Rust backend so opening `.md`/`.markdown`/`.mdx`/`.txt` files from the OS focuses Linen and opens them as tabs.
  - Added **external file change detection** on window focus with a non-blocking **Reload from Disk / Keep Mine** banner.
  - Pasted screenshots now save to `<docDir>/assets/` (or `$APPDATA/temp-images/` for untitled tabs, auto-migrating on first save) and render via Tauri's `assetProtocol` instead of bloating Markdown and `session.json` with inline base64 strings.

### Stability, Security & Fixes

- **Data-Loss Prevention**: Unified dirty-tab confirmation across `Ctrl+W`, TabBar close buttons, context menus, and native window close (`onCloseRequested` flushes debounced session writes); fixed `Close Others`/`Close All` so cancelling a Save dialog never discards unsaved tabs; fixed drag-and-drop session persistence; added **Save As (`Ctrl+Shift+S`)**.
- **Shortcuts & Zoom**: Moved Sidebar toggle to `Ctrl+\` (resolving the `Ctrl+B` Bold collision), added `Ctrl+H` for Find & Replace, removed hidden CodeMirror mount in Preview mode, persisted unified zoom (`fontSize`) across all panes (with clickable reset indicator in the status bar), added live OS system-theme reactivity, and synced dynamic native window titles (`• filename.md — Linen`).
- **Outline & Find/Replace**: Made heading extraction fenced-code-block-aware with duplicate-heading occurrence tracking; fixed case-insensitive/whole-word highlighting and distinct active-match styling in Preview and CodeMirror.
- **Security & Testing**: Added explicit CSP and `assetProtocol` configuration in `tauri.conf.json`, tightened `opener` URL scope to `http(s)://`, pruned unused dependencies and dead template assets, and introduced a **Vitest** unit test suite.

## v0.2.3 (2026-07-02)

### Improvements & Bug Fixes

- **CodeMirror Line Numbers**: Made line numbers in the source editor unselectable to prevent interference when selecting document text.
- **Horizontal Scroll on New Line**: Added automatic horizontal scroll reset to the left when a newline is created in the source editor, ensuring bullet list markers are visible when list items wrap/scroll.
- **ESLint Warnings Fix**: Removed unused `html2pdf.js` imports and suppressed typescript-eslint errors to make the project linter pass.

## v0.2.2 (2026-05-08)

### Improvements

- **Tab Bar Auto-Scroll**: New or opened tabs now automatically scroll into view, ensuring they are not hidden behind toolbar icons when many tabs are open.

## v0.2.1 (2026-05-07)

### New Features

- **Improved Empty State Experience**:
    - Added a "Show Welcome Screen" setting to toggle the automatic appearance of `Welcome.md` when no files are open.
    - Redesigned the "No active document" view with a modern UI, including quick-action buttons for creating a new document or opening an existing file.
    - Added keyboard shortcut hints to the empty state view for better discoverability.
- **Enhanced Sidebar Behavior**:
    - The Sidebar header and close button now remain visible even when no document is active.
    - Added a dedicated "No active document" message in the sidebar to maintain UI consistency.

## v0.2.0 (2026-05-05)

### New Features

- **Major: Advanced HTML & PDF Export**
    - Added ability to export Markdown to HTML and PDF formats directly from the Preview pane
    - Implemented a "Nuclear Unroll" strategy for PDF, ensuring multi-page documents flow correctly without clipping
    - Forced High-Contrast Light Theme for all PDF exports, ensuring readability regardless of active app theme
    - Native Mermaid diagram support in PDF: Diagrams now automatically re-render with a light theme for the final document
    - Sanitized PDF output by removing all application UI elements (tabs, status bar, toolbars)
- Added **Sync Scroll toggle** in Split view: Easily enable or disable bidirectional scrolling between the editor and preview (available in both locked and unlocked modes)
- Added editor zooming in Source view: Use `Ctrl + Mouse Wheel` or `Ctrl` and `+/-` to adjust font size (`Ctrl + 0` to reset)
- Added drag-and-drop file opening support for `.md` and `.txt` files
- Added extended Markdown syntax support: Subscripts (`~text~`), Superscripts (`^text^`), and Footnotes (`[^1]`)
- Improved security by sanitizing HTML content rendered in the Markdown preview using DOMPurify
- Refined internal document navigation (e.g., Table of Contents links) to perfectly scroll to elements without breaking the app UI

### Improvements & Bug Fixes

- **Toolbar & UI**:
    - Re-designed Preview toolbar with horizontal scrolling for better usability on narrow split-views
    - Improved responsiveness of fixed UI elements to prevent clipping during resize
- Fixed WYSIWYG toolbar clipping under the header in long documents


## v0.1.4 (2026-05-04)

### New Features

- Added a custom Link Dialog for inserting URLs in WYSIWYG mode
- Added an interactive Table Grid Selector (up to 10x10) to the WYSIWYG toolbar

### Bug Fixes

- Fixed WYSIWYG toolbar clipping under the header when typing at the bottom of long documents
- Fixed Table Grid Selector overflowing off the right side of the screen
- Fixed external links opening inside the application directly after exiting WYSIWYG edit mode

## v0.1.3 (2026-05-04)

### New Features

- Added a native splashscreen with a theme-adaptive loading bar to improve startup feedback
- Main window now automatically maximizes when the application finishes loading

## v0.1.2 (2026-05-04)

### Bug Fixes

- Fixed save functionality (Ctrl+S, Save icon, Unsaved changes modal) by explicitly adding required Tauri v2 FS scope and write permissions
- Improved "Open App Folder" action in Settings to gracefully fall back to the app data directory if the session file has not been created yet

## v0.1.1 (2026-05-04)

### New Features

- Added LaTeX support with KaTeX for both Source and WYSIWYG modes
- Enhanced WYSIWYG LaTeX synchronization to prevent character escaping

### Bug Fixes

- Fixed Settings panel clipping on smaller screens (laptop size)
- Fixed "Open App Folder" functionality by adding missing Tauri FS permissions
- Perfectly centered the application icon horizontally

## v0.1.0 (2026-05-03)

### Initial Release

- Multi-tab Markdown editor with CodeMirror 6 source view and Tiptap WYSIWYG
- Real-time preview with marked.js, highlight.js, and Mermaid diagram support
- Three view modes: Source, Split, Preview
- WYSIWYG rich-text editing with formatting toolbar (Ctrl+E to toggle lock/unlock)
- Document outline sidebar with heading navigation (Ctrl+B to toggle)
- Bidirectional scroll sync between editor and preview
- Unified Find & Replace bar (Ctrl+F) with match case, whole word, DOM-based highlighting across all modes
- Three themes: Light, Dark, Cat
- Tauri 2.0 desktop integration with native file dialogs (open/save)
- Debounced session persistence via Tauri FS (localStorage fallback)
- 15+ programming language syntax highlighting via highlight.js + lowlight
- Tab management with unsaved changes dialog, right-click context menu
- Keyboard shortcuts: Ctrl+N new tab, Ctrl+W close, Ctrl+Tab/Ctrl+Shift+Tab switch, Ctrl+B sidebar, Ctrl+E lock/unlock, Ctrl+S save, Ctrl+O open, Ctrl+F find, Ctrl+Shift+V cycle views
- Settings modal (theme, default view mode, session restore, open app folder, manual update check)
- Real GitHub release check from marsaariqi/linen (manual — user decides when to update)
- Status bar (word count, line count, file path)
- Welcome.md guide on first launch
- External link confirmation dialog
- Image paste support in source editor (screenshots) and WYSIWYG (screenshots + web images)
- Task list rendering with checkbox support (single line)
- HTML content warning dialog when unlocking WYSIWYG on documents with raw HTML tags
- GitHub Actions workflow for automated cross-platform releases (Windows, macOS, Linux)
- RELEASE.md guide for versioning, tagging, and publishing releases
