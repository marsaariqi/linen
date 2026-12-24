import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTabStore, isSupportedDocumentPath } from '../store/useTabStore'
import type { TabData } from '../store/useTabStore'
import { extractHeadings } from '../lib/markdown'
import { open } from '@tauri-apps/plugin-dialog'
import { readDir } from '@tauri-apps/plugin-fs'
import { join } from '@tauri-apps/api/path'
import {
  PanelLeftClose,
  List,
  FolderOpen,
  Folder,
  FileText,
  ChevronRight,
  ChevronDown,
  RefreshCw,
  Clock,
  X,
} from 'lucide-react'
import { cn } from '../lib/utils'

interface Props {
  tab?: TabData
  onClose: () => void
}

interface TreeEntry {
  name: string
  path: string
  isDirectory: boolean
  children?: TreeEntry[]
}

const IGNORED_DIRS = new Set(['.git', 'node_modules', 'target', 'dist', '.next', '.vite', 'build'])

async function loadDirectoryEntries(dirPath: string): Promise<TreeEntry[]> {
  try {
    const entries = await readDir(dirPath)
    const mapped: TreeEntry[] = []
    for (const entry of entries) {
      if (!entry.name || entry.name.startsWith('.')) continue
      if (entry.isDirectory && IGNORED_DIRS.has(entry.name)) continue
      if (!entry.isDirectory && !isSupportedDocumentPath(entry.name)) continue
      const fullPath = await join(dirPath, entry.name)
      mapped.push({
        name: entry.name,
        path: fullPath,
        isDirectory: entry.isDirectory,
      })
    }
    return mapped.sort((a, b) => {
      if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1
      return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
    })
  } catch (e) {
    console.error('Failed to read directory:', dirPath, e)
    return []
  }
}

function getFileBaseName(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(idx + 1) : filePath
}

function getCompactParent(filePath: string): string {
  const parts = filePath.replace(/\\/g, '/').split('/')
  parts.pop()
  if (parts.length <= 2) return parts.join('/')
  return `…/${parts.slice(-2).join('/')}`
}

function FolderNode({
  entry,
  depth,
  activeFilePath,
  onOpenFile,
}: {
  entry: TreeEntry
  depth: number
  activeFilePath: string | null
  onOpenFile: (path: string) => void
}) {
  const [expanded, setExpanded] = useState(false)
  const [children, setChildren] = useState<TreeEntry[] | null>(null)
  const [loading, setLoading] = useState(false)

  const handleToggle = async () => {
    if (!entry.isDirectory) {
      onOpenFile(entry.path)
      return
    }
    const next = !expanded
    setExpanded(next)
    if (next && children === null) {
      setLoading(true)
      const loaded = await loadDirectoryEntries(entry.path)
      setChildren(loaded)
      setLoading(false)
    }
  }

  const isActive =
    !entry.isDirectory &&
    activeFilePath !== null &&
    entry.path.replace(/\\/g, '/').toLowerCase() === activeFilePath.replace(/\\/g, '/').toLowerCase()

  return (
    <div>
      <div
        onClick={() => void handleToggle()}
        className={cn(
          'flex items-center gap-1.5 py-1 px-2 rounded-md cursor-pointer text-[12.5px] transition-colors truncate',
          isActive
            ? 'bg-primary/12 text-primary font-medium'
            : 'text-foreground/75 hover:text-foreground hover:bg-muted'
        )}
        style={{ paddingLeft: `${depth * 12 + 8}px` }}
        title={entry.path}
      >
        {entry.isDirectory ? (
          <>
            {expanded ? <ChevronDown size={13} className="shrink-0 opacity-60" /> : <ChevronRight size={13} className="shrink-0 opacity-60" />}
            <Folder size={13} className="shrink-0 text-primary/70" />
          </>
        ) : (
          <>
            <span className="w-[13px] shrink-0" />
            <FileText size={13} className={cn('shrink-0', isActive ? 'text-primary' : 'text-muted-foreground/70')} />
          </>
        )}
        <span className="truncate">{entry.name}</span>
      </div>

      {entry.isDirectory && expanded && (
        <div>
          {loading ? (
            <div
              className="text-[11px] text-muted-foreground/60 py-1 italic"
              style={{ paddingLeft: `${(depth + 1) * 12 + 24}px` }}
            >
              Loading...
            </div>
          ) : children && children.length > 0 ? (
            children.map((child) => (
              <FolderNode
                key={child.path}
                entry={child}
                depth={depth + 1}
                activeFilePath={activeFilePath}
                onOpenFile={onOpenFile}
              />
            ))
          ) : (
            <div
              className="text-[11px] text-muted-foreground/50 py-1 italic"
              style={{ paddingLeft: `${(depth + 1) * 12 + 24}px` }}
            >
              Empty
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function Sidebar({ tab, onClose }: Props) {
  const {
    workspaceDir,
    setWorkspaceDir,
    recentFiles,
    clearRecentFiles,
    removeRecentFile,
    openFilePath,
  } = useTabStore()
  const [sidebarTab, setSidebarTab] = useState<'outline' | 'files'>('outline')
  const [rootEntries, setRootEntries] = useState<TreeEntry[]>([])
  const [loadingRoot, setLoadingRoot] = useState(false)

  const headings = useMemo(() => (tab ? extractHeadings(tab.content) : []), [tab])

  const refreshWorkspace = useCallback(async (dir: string | null) => {
    if (!dir) {
      setRootEntries([])
      return
    }
    setLoadingRoot(true)
    const entries = await loadDirectoryEntries(dir)
    setRootEntries(entries)
    setLoadingRoot(false)
  }, [])

  useEffect(() => {
    if (sidebarTab === 'files' && workspaceDir) {
      const id = setTimeout(() => { void refreshWorkspace(workspaceDir) }, 0)
      return () => clearTimeout(id)
    }
  }, [sidebarTab, workspaceDir, refreshWorkspace])

  const handleOpenFolder = async () => {
    try {
      const selected = await open({ directory: true, multiple: false })
      if (typeof selected === 'string') {
        setWorkspaceDir(selected)
        setSidebarTab('files')
        await refreshWorkspace(selected)
      }
    } catch (e) {
      console.error('Failed to select workspace folder', e)
    }
  }

  return (
    <div className="flex flex-col h-full overflow-hidden select-none bg-muted/20 border-r border-border/50">
      {/* Segmented Header: Outline | Files */}
      <div className="h-10 px-2.5 border-b border-border bg-background/50 backdrop-blur-sm flex items-center justify-between gap-1 shrink-0">
        <div className="flex items-center bg-muted/70 rounded-md p-0.5 gap-0.5">
          <button
            onClick={() => setSidebarTab('outline')}
            className={cn(
              'flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer',
              sidebarTab === 'outline'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <List size={12} />
            Outline
          </button>
          <button
            onClick={() => setSidebarTab('files')}
            className={cn(
              'flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold uppercase tracking-wider transition-colors cursor-pointer',
              sidebarTab === 'files'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            <FolderOpen size={12} />
            Files
          </button>
        </div>

        <button
          onClick={onClose}
          className="p-1.5 hover:bg-muted rounded-md text-muted-foreground hover:text-foreground transition-all cursor-pointer"
          title="Close Sidebar (Ctrl+\)"
        >
          <PanelLeftClose size={14} />
        </button>
      </div>

      {/* Tab Body */}
      {sidebarTab === 'outline' ? (
        <div className="flex-1 overflow-y-auto p-3 no-scrollbar space-y-0.5">
          {!tab ? (
            <div className="text-[13px] text-muted-foreground/60 italic p-4 text-center mt-4">
              No active document.
            </div>
          ) : headings.length === 0 ? (
            <div className="text-[13px] text-muted-foreground/60 italic p-4 text-center">
              No headings found in this document.
            </div>
          ) : (
            headings.map((h) => (
              <div
                key={`${h.line}-${h.level}-${h.occurrence}`}
                onClick={() =>
                  window.dispatchEvent(
                    new CustomEvent('scroll-to-heading', {
                      detail: { text: h.text, level: h.level, occurrence: h.occurrence },
                    })
                  )
                }
                className="text-[13px] py-1.5 px-3 hover:bg-muted text-foreground/70 hover:text-foreground cursor-pointer rounded-md truncate transition-all border border-transparent hover:border-border/50"
                style={{ paddingLeft: `${(h.level - 1) * 12 + 12}px` }}
                title={h.text}
              >
                {h.text}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-2.5 no-scrollbar flex flex-col gap-4">
          {/* Workspace Folder Tree */}
          <div>
            <div className="flex items-center justify-between px-1.5 mb-1.5">
              <span className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground truncate">
                {workspaceDir ? getFileBaseName(workspaceDir) : 'Workspace'}
              </span>
              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  onClick={() => void handleOpenFolder()}
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                  title="Open Folder"
                >
                  <FolderOpen size={13} />
                </button>
                {workspaceDir && (
                  <>
                    <button
                      onClick={() => void refreshWorkspace(workspaceDir)}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      title="Refresh Folder"
                    >
                      <RefreshCw size={12} className={loadingRoot ? 'animate-spin' : ''} />
                    </button>
                    <button
                      onClick={() => setWorkspaceDir(null)}
                      className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                      title="Close Folder"
                    >
                      <X size={13} />
                    </button>
                  </>
                )}
              </div>
            </div>

            {!workspaceDir ? (
              <button
                onClick={() => void handleOpenFolder()}
                className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-dashed border-border hover:border-primary/40 hover:bg-muted/50 text-xs font-medium text-muted-foreground hover:text-foreground transition-all cursor-pointer"
              >
                <FolderOpen size={14} />
                Open Folder
              </button>
            ) : loadingRoot ? (
              <div className="text-xs text-muted-foreground/60 italic px-2 py-3 text-center">
                Reading folder...
              </div>
            ) : rootEntries.length === 0 ? (
              <div className="text-xs text-muted-foreground/60 italic px-2 py-3 text-center">
                No Markdown or text files found.
              </div>
            ) : (
              <div className="space-y-0.5">
                {rootEntries.map((entry) => (
                  <FolderNode
                    key={entry.path}
                    entry={entry}
                    depth={0}
                    activeFilePath={tab?.filePath ?? null}
                    onOpenFile={(p) => void openFilePath(p)}
                  />
                ))}
              </div>
            )}
          </div>

          {/* Recent Files */}
          <div className="border-t border-border/50 pt-3">
            <div className="flex items-center justify-between px-1.5 mb-1.5">
              <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                <Clock size={11} />
                Recent Files
              </div>
              {recentFiles.length > 0 && (
                <button
                  onClick={clearRecentFiles}
                  className="text-[10.5px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {recentFiles.length === 0 ? (
              <div className="text-xs text-muted-foreground/60 italic px-2 py-2">
                No recent files yet.
              </div>
            ) : (
              <div className="space-y-0.5">
                {recentFiles.map((path) => (
                  <div
                    key={path}
                    onClick={() => void openFilePath(path)}
                    className="w-full text-left px-2 py-1.5 rounded-md hover:bg-muted transition-colors group cursor-pointer flex items-center gap-1"
                    title={path}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[12.5px] text-foreground/80 group-hover:text-foreground truncate">
                        <FileText size={12} className="shrink-0 text-muted-foreground/70" />
                        <span className="truncate font-medium">{getFileBaseName(path)}</span>
                      </div>
                      <div className="text-[10.5px] text-muted-foreground/60 truncate pl-[18px]">
                        {getCompactParent(path)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        removeRecentFile(path)
                      }}
                      className="p-1 rounded hover:bg-background/80 text-muted-foreground hover:text-foreground opacity-0 group-hover:opacity-100 transition-opacity shrink-0 cursor-pointer"
                      title="Remove from recent"
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
