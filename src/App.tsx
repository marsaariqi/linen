import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import {
  useTabStore,
  isSupportedDocumentPath,
  DEFAULT_FONT_SIZE,
} from "./store/useTabStore";
import { useUpdateStore } from "./store/useUpdateStore";
import { resolveTheme } from "./lib/themes";
import { getTabDisplayTitle } from "./lib/tabTitle";
import { copyMarkdownFormattedToClipboard } from "./lib/richCopy";
import TabBar from "./components/TabBar";
import EditorPane from "./components/EditorPane";
import PreviewPane from "./components/PreviewPane";
import FindReplaceBar from "./components/FindReplaceBar";
import StatusBar from "./components/StatusBar";
import SettingsPanel from "./components/SettingsPanel";
import ConfirmCloseDialog from "./components/ConfirmCloseDialog";
import TabOverviewModal from "./components/TabOverviewModal";
import {
  Settings,
  Code,
  Columns,
  BookOpen,
  PanelLeftOpen,
  FolderOpen,
  Save,
  Plus,
  FileText,
  RefreshCw,
} from "lucide-react";
import Sidebar from "./components/Sidebar";
import { Panel, PanelGroup, PanelResizeHandle } from "react-resizable-panels";

type ViewMode = "source" | "split" | "preview";
const ALL_MODES: ViewMode[] = ["source", "split", "preview"];

function App() {
  const {
    isLoaded,
    loadInitialSession,
    settings,
    updateSettings,
    tabs,
    openFile,
    saveTab,
    addTab,
    previewEditMode,
    reloadTabFromDisk,
    dismissExternalChange,
  } = useTabStore();
  const [showSettings, setShowSettings] = useState(false);
  const [showTabOverview, setShowTabOverview] = useState(false);
  const [showSidebar, setShowSidebar] = useState(true);
  const [findBarMode, setFindBarMode] = useState<"find" | "replace" | null>(
    null,
  );
  const [osDark, setOsDark] = useState(() =>
    window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  const updateStatus = useUpdateStore((s) => s.status);
  const availableUpdateVersion = useUpdateStore((s) => s.availableVersion);
  const hasAvailableUpdate = updateStatus === "available" && Boolean(availableUpdateVersion);

  useEffect(() => {
    loadInitialSession();
  }, [loadInitialSession]);

  // Silent background update check once after startup
  useEffect(() => {
    if (!isLoaded) return;
    const timer = setTimeout(() => {
      void useUpdateStore.getState().checkForUpdate({ silent: true });
    }, 2500);
    return () => clearTimeout(timer);
  }, [isLoaded]);

  // Live OS color-scheme reactivity
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setOsDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (isLoaded) {
      invoke("close_splashscreen").catch(() => {});
      invoke<string[]>("get_startup_files")
        .then(async (startupFiles) => {
          for (const filePath of startupFiles) {
            await useTabStore.getState().openFilePath(filePath);
          }
        })
        .catch(() => {
          // Running in web-only mode
        });
    }
  }, [isLoaded]);

  // Listen for single-instance "open-files" events & external disk changes on window focus
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let isMounted = true;

    import("@tauri-apps/api/event")
      .then(({ listen }) => {
        listen<string[]>("open-files", async (event) => {
          for (const path of event.payload) {
            await useTabStore.getState().openFilePath(path);
          }
        }).then((u) => {
          if (isMounted) unlisten = u;
          else u();
        });
      })
      .catch(() => {});

    const onWindowFocus = () => {
      void useTabStore.getState().checkExternalChanges();
    };
    window.addEventListener("focus", onWindowFocus);

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
      window.removeEventListener("focus", onWindowFocus);
    };
  }, []);

  const activeTheme = resolveTheme(settings.theme, osDark);
  const isDarkTheme = activeTheme.mode === "dark";

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark", "cat");
    root.classList.add(activeTheme.mode);
    if (activeTheme.id === "cat") {
      root.classList.add("cat");
    }
    root.setAttribute("data-theme", activeTheme.id);
  }, [activeTheme.id, activeTheme.mode]);

  const activeTab = tabs.find((t) => t.isActive);
  const activeTabId = activeTab?.id;
  const activeTabDisplayTitle = activeTab ? getTabDisplayTitle(activeTab) : undefined;
  const activeTabDirty = activeTab?.isDirty;

  // Dynamic native window title
  useEffect(() => {
    const title = activeTabDisplayTitle
      ? `${activeTabDirty === 1 ? "• " : ""}${activeTabDisplayTitle} — Linen`
      : "Linen";
    document.title = title;
    import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        getCurrentWindow().setTitle(title).catch(() => {});
      })
      .catch(() => {});
  }, [activeTabDisplayTitle, activeTabDirty]);

  useEffect(() => {
    requestAnimationFrame(() => setFindBarMode(null));
  }, [activeTabId]);

  // Native window close: flush debounced session and protect unsaved files
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let isMounted = true;

    import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        getCurrentWindow()
          .onCloseRequested(async (event) => {
            const canClose = await useTabStore.getState().requestCloseWindow();
            if (!canClose) {
              event.preventDefault();
            }
          })
          .then((u) => {
            if (isMounted) {
              unlisten = u;
            } else {
              u();
            }
          });
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
    };
  }, []);

  // Drag-and-drop file opening routed through unified store action
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let isMounted = true;

    import("@tauri-apps/api/window")
      .then(({ getCurrentWindow }) => {
        getCurrentWindow()
          .onDragDropEvent(async (event) => {
            if (event.payload.type === "drop") {
              for (const path of event.payload.paths) {
                if (isSupportedDocumentPath(path)) {
                  await useTabStore.getState().openFilePath(path);
                }
              }
            }
          })
          .then((u) => {
            if (isMounted) {
              unlisten = u;
            } else {
              u();
            }
          });
      })
      .catch(() => {});

    return () => {
      isMounted = false;
      if (unlisten) unlisten();
    };
  }, []);

  // Global keyboard shortcuts + unified zoom (registered once via store.getState())
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const store = useTabStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;

      const key = e.key.toLowerCase();

      if (e.shiftKey && key === "a") {
        e.preventDefault();
        setShowTabOverview((prev) => !prev);
        return;
      }

      if (e.shiftKey && key === "t") {
        e.preventDefault();
        store.reopenClosedTab();
        return;
      }

      if (e.shiftKey && key === "c") {
        const current = store.tabs.find((t) => t.isActive);
        if (!current) return;
        e.preventDefault();
        const detail = { handled: false };
        window.dispatchEvent(new CustomEvent("copy-formatted-preview", { detail }));
        if (!detail.handled) {
          void copyMarkdownFormattedToClipboard(current.content, {
            tableStyle: store.settings.copyTableStyle,
            filePath: current.filePath,
          }).then((ok) => {
            if (ok) {
              useTabStore.getState().showStatusNotice("Copied formatted");
            }
          });
        }
        return;
      }

      if (e.shiftKey && key === "v") {
        e.preventDefault();
        const idx = ALL_MODES.indexOf(store.settings.viewMode as ViewMode);
        const next = ALL_MODES[(idx + 1) % ALL_MODES.length];
        store.updateSettings({ viewMode: next });
        return;
      }

      if (e.shiftKey && key === "s") {
        e.preventDefault();
        const current = store.tabs.find((t) => t.isActive);
        if (current) store.saveTabAs(current.id);
        return;
      }

      if (!e.shiftKey && key === "s") {
        e.preventDefault();
        const current = store.tabs.find((t) => t.isActive);
        if (current) store.saveTab(current.id);
        return;
      }

      if (!e.shiftKey && key === "o") {
        e.preventDefault();
        store.openFile();
        return;
      }

      if (!e.shiftKey && key === "f") {
        e.preventDefault();
        setFindBarMode("find");
        return;
      }

      if (!e.shiftKey && key === "h") {
        e.preventDefault();
        setFindBarMode("replace");
        return;
      }

      if (!e.shiftKey && key === "n") {
        e.preventDefault();
        store.addTab();
        return;
      }

      if (!e.shiftKey && key === "w") {
        e.preventDefault();
        const current = store.tabs.find((t) => t.isActive);
        if (current) store.requestCloseTab(current.id);
        return;
      }

      if (!e.shiftKey && (e.key === "\\" || e.code === "Backslash")) {
        e.preventDefault();
        setShowSidebar((prev) => !prev);
        return;
      }

      if (e.key === "Tab") {
        e.preventDefault();
        const currentIdx = store.tabs.findIndex((t) => t.isActive);
        if (currentIdx !== -1 && store.tabs.length > 1) {
          const next = e.shiftKey
            ? (currentIdx - 1 + store.tabs.length) % store.tabs.length
            : (currentIdx + 1) % store.tabs.length;
          store.setActiveTab(store.tabs[next].id);
        }
        return;
      }

      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        store.updateSettings({ fontSize: store.settings.fontSize + 1 });
        return;
      }

      if (e.key === "-") {
        e.preventDefault();
        store.updateSettings({ fontSize: store.settings.fontSize - 1 });
        return;
      }

      if (e.key === "0") {
        e.preventDefault();
        store.updateSettings({ fontSize: DEFAULT_FONT_SIZE });
      }
    };

    const handleWheelZoom = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const store = useTabStore.getState();
      if (e.deltaY < 0) {
        store.updateSettings({ fontSize: store.settings.fontSize + 1 });
      } else if (e.deltaY > 0) {
        store.updateSettings({ fontSize: store.settings.fontSize - 1 });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("wheel", handleWheelZoom, { passive: false });
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("wheel", handleWheelZoom);
    };
  }, []);

  if (!isLoaded)
    return (
      <div className="h-screen w-screen flex items-center justify-center bg-background text-foreground">
        Loading...
      </div>
    );

  const previewKey = activeTab?.id ?? "none";
  const viewMode = settings.viewMode as ViewMode;

  return (
    <div className="flex h-screen w-screen bg-background text-foreground overflow-hidden font-sans">
      <PanelGroup
        autoSaveId="main-layout"
        direction="horizontal"
        className="h-full w-full"
      >
        {showSidebar && (
          <>
            <Panel
              id="sidebar-panel"
              order={1}
              defaultSize={20}
              minSize={15}
              maxSize={40}
              className="flex flex-col bg-muted/10 h-full no-print"
            >
              <Sidebar tab={activeTab} onClose={() => setShowSidebar(false)} />
            </Panel>
            <PanelResizeHandle className="w-1 bg-border hover:bg-primary/50 transition-colors cursor-col-resize flex flex-col items-center justify-center h-full no-print" />
          </>
        )}

        <Panel
          id="content-panel"
          order={2}
          className="flex flex-col h-full overflow-hidden min-w-[300px]"
        >
          <div
            id="app-header-bar"
            className="flex items-center justify-between border-b border-border bg-muted/30 pl-2 pr-2 shrink-0 h-10 no-print"
          >
            <div className="flex items-center h-full flex-1 overflow-hidden no-print">
              {!showSidebar && (
                <button
                  onClick={() => setShowSidebar(true)}
                  className="p-1.5 mr-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors no-print"
                  title="Open Sidebar (Ctrl+\)"
                >
                  <PanelLeftOpen size={16} />
                </button>
              )}
              <TabBar onOpenOverview={() => setShowTabOverview(true)} />
            </div>

            <div className="flex items-center gap-1 border-l border-border pl-2 ml-2 py-1 shrink-0 no-print">
              <div className="flex items-center gap-1 mr-2 border-r border-border pr-2 no-print">
                <button
                  onClick={() => openFile()}
                  className="p-1.5 hover:bg-accent text-muted-foreground hover:text-accent-foreground transition-colors rounded no-print"
                  title="Open File (Ctrl+O)"
                >
                  <FolderOpen size={18} />
                </button>
                <button
                  onClick={() => activeTab && saveTab(activeTab.id)}
                  disabled={!activeTab}
                  className="p-1.5 hover:bg-accent text-muted-foreground hover:text-accent-foreground transition-colors rounded disabled:opacity-50 no-print"
                  title="Save File (Ctrl+S) • Save As (Ctrl+Shift+S)"
                >
                  <Save size={18} />
                </button>
              </div>

              <div className="flex items-center bg-muted rounded p-0.5 mr-2 no-print">
                <button
                  onClick={() => updateSettings({ viewMode: "source" })}
                  className={`p-1.5 rounded transition-colors no-print ${viewMode === "source" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  title="Source Mode"
                >
                  <Code size={16} />
                </button>
                <button
                  onClick={() => updateSettings({ viewMode: "split" })}
                  className={`p-1.5 rounded transition-colors no-print ${viewMode === "split" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  title="Split View"
                >
                  <Columns size={16} />
                </button>
                <button
                  onClick={() => updateSettings({ viewMode: "preview" })}
                  className={`p-1.5 rounded transition-colors no-print ${viewMode === "preview" ? "bg-background shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"}`}
                  title="Preview Mode (Ctrl+Shift+V)"
                >
                  <BookOpen size={16} />
                </button>
              </div>

              <button
                onClick={() => setShowSettings(true)}
                className="relative p-1.5 hover:bg-accent text-muted-foreground hover:text-accent-foreground transition-colors rounded no-print cursor-pointer"
                title={
                  hasAvailableUpdate
                    ? `Settings • Update v${availableUpdateVersion} available`
                    : "Settings"
                }
              >
                <Settings size={18} />
                {hasAvailableUpdate && (
                  <span
                    className="absolute top-1 right-1 w-2 h-2 rounded-full bg-primary ring-2 ring-background"
                    aria-label={`Update v${availableUpdateVersion} available`}
                  />
                )}
              </button>
            </div>
          </div>

          {findBarMode !== null && (
            <FindReplaceBar
              onClose={() => setFindBarMode(null)}
              readOnly={viewMode === "preview" && !previewEditMode}
              showReplace={findBarMode === "replace"}
              onToggleReplace={(show) => setFindBarMode(show ? "replace" : "find")}
            />
          )}

          {activeTab?.externallyModified && (
            <div className="flex items-center justify-between gap-3 px-4 py-2 bg-amber-500/10 border-b border-amber-500/30 text-xs text-foreground shrink-0 no-print">
              <div className="flex items-center gap-2 min-w-0">
                <RefreshCw size={13} className="text-amber-500 shrink-0" />
                <span className="truncate">
                  <strong>{activeTabDisplayTitle}</strong> was modified on disk outside Linen.
                </span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => void reloadTabFromDisk(activeTab.id)}
                  className="px-2.5 py-1 rounded-md bg-amber-500 text-white font-medium hover:opacity-90 transition-opacity cursor-pointer"
                >
                  Reload from Disk
                </button>
                <button
                  onClick={() => void dismissExternalChange(activeTab.id)}
                  className="px-2.5 py-1 rounded-md border border-border bg-background hover:bg-muted font-medium transition-colors cursor-pointer"
                >
                  Keep Mine
                </button>
              </div>
            </div>
          )}

          <div
            id="main-content-wrapper"
            className="flex-1 flex overflow-hidden"
          >
            {activeTab ? (
              <PanelGroup
                autoSaveId="editor-layout"
                direction="horizontal"
                className="h-full w-full"
              >
                {viewMode !== "preview" && (
                  <Panel
                    id="editor-panel"
                    order={1}
                    defaultSize={50}
                    minSize={20}
                    className="flex flex-col no-print"
                  >
                    <EditorPane
                      tab={activeTab}
                      resolvedTheme={isDarkTheme ? "dark" : "light"}
                      sourceWrap={settings.sourceWrap}
                      fontSize={settings.fontSize}
                    />
                  </Panel>
                )}

                {viewMode === "split" && (
                  <PanelResizeHandle className="w-1 bg-border hover:bg-primary/50 transition-colors cursor-col-resize flex flex-col items-center justify-center z-10 no-print">
                    <div className="w-0.5 h-8 bg-muted-foreground/30 rounded-full no-print" />
                  </PanelResizeHandle>
                )}

                {viewMode !== "source" && (
                  <Panel
                    id="preview-panel"
                    order={2}
                    defaultSize={50}
                    minSize={40}
                    className="flex flex-col bg-card overflow-hidden"
                  >
                    <PreviewPane
                      key={previewKey}
                      content={activeTab.content}
                      tabId={activeTab.id}
                      resolvedTheme={isDarkTheme ? "dark" : "light"}
                      fontSize={settings.fontSize}
                    />
                  </Panel>
                )}
              </PanelGroup>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center bg-background p-8 text-center animate-in fade-in duration-500">
                <div className="w-20 h-20 bg-muted/50 rounded-2xl flex items-center justify-center mb-6 border border-border/50 shadow-sm group-hover:scale-105 transition-transform duration-300">
                  <FileText size={40} className="text-muted-foreground/40" />
                </div>
                <h3 className="text-xl font-semibold text-foreground mb-2">
                  No active document
                </h3>
                <p className="text-muted-foreground max-w-[320px] mb-8 text-sm leading-relaxed">
                  Start by creating a new document or open an existing Markdown
                  file from your computer.
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    onClick={() => addTab()}
                    className="flex items-center justify-center gap-2 px-6 py-2.5 bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-all font-medium text-sm shadow-sm"
                  >
                    <Plus size={18} />
                    New Document
                  </button>
                  <button
                    onClick={() => openFile()}
                    className="flex items-center justify-center gap-2 px-6 py-2.5 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-all font-medium text-sm border border-border shadow-sm"
                  >
                    <FolderOpen size={18} />
                    Open File
                  </button>
                </div>
                <div className="mt-12 flex items-center gap-6 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground/50">
                  <div className="flex items-center gap-2">
                    <kbd className="px-1.5 py-0.5 bg-muted border border-border rounded text-[10px] text-muted-foreground/80">
                      Ctrl+N
                    </kbd>
                    New
                  </div>
                  <div className="flex items-center gap-2">
                    <kbd className="px-1.5 py-0.5 bg-muted border border-border rounded text-[10px] text-muted-foreground/80">
                      Ctrl+O
                    </kbd>
                    Open
                  </div>
                </div>
              </div>
            )}
          </div>

          <StatusBar tab={activeTab} />
        </Panel>
      </PanelGroup>

      {showSettings && <SettingsPanel onClose={() => setShowSettings(false)} />}
      {showTabOverview && (
        <TabOverviewModal onClose={() => setShowTabOverview(false)} />
      )}
      <ConfirmCloseDialog />
    </div>
  );
}

export default App;
