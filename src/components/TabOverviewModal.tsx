import { useEffect, useMemo, useRef, useState } from 'react'
import { useTabStore } from '../store/useTabStore'
import { extractPlainTextExcerpt } from '../lib/markdown'
import { getTabDisplayTitle } from '../lib/tabTitle'
import { FileText, Search, X, Save, Plus, LayoutGrid, Pin } from 'lucide-react'
import { cn } from '../lib/utils'

interface Props {
  onClose: () => void
}

function getWordAndLineCounts(content: string): { words: number; lines: number } {
  const trimmed = content.trim()
  const words = trimmed ? trimmed.split(/\s+/).length : 0
  const lines = content ? content.split(/\r?\n/).length : 0
  return { words, lines }
}

function formatCompactPath(filePath: string | null): string {
  if (!filePath) return 'Unsaved'
  const parts = filePath.replace(/\\/g, '/').split('/')
  if (parts.length <= 3) return filePath
  return `…/${parts.slice(-3).join('/')}`
}

export default function TabOverviewModal({ onClose }: Props) {
  const { tabs, setActiveTab, requestCloseTab, saveTab, addTab, togglePinTab } = useTabStore()
  const [query, setQuery] = useState('')
  const [selectedIndex, setSelectedIndex] = useState(() => {
    const activeIdx = tabs.findIndex(t => t.isActive)
    return activeIdx >= 0 ? activeIdx : 0
  })
  const searchInputRef = useRef<HTMLInputElement>(null)
  const cardRefs = useRef<Array<HTMLDivElement | null>>([])

  const enrichedTabs = useMemo(() => {
    return tabs.map((tab) => {
      const displayTitle = getTabDisplayTitle(tab)
      const excerpt = extractPlainTextExcerpt(tab.content, 4, 220)
      const counts = getWordAndLineCounts(tab.content)
      return { tab, displayTitle, excerpt, counts }
    })
  }, [tabs])

  const filteredTabs = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return enrichedTabs
    return enrichedTabs.filter(({ tab, displayTitle, excerpt }) =>
      displayTitle.toLowerCase().includes(q) ||
      tab.title.toLowerCase().includes(q) ||
      (tab.filePath?.toLowerCase().includes(q) ?? false) ||
      excerpt.toLowerCase().includes(q) ||
      tab.content.toLowerCase().includes(q)
    )
  }, [enrichedTabs, query])

  const safeSelectedIndex = filteredTabs.length > 0
    ? Math.min(selectedIndex, filteredTabs.length - 1)
    : -1

  useEffect(() => {
    searchInputRef.current?.focus()
  }, [])

  useEffect(() => {
    if (safeSelectedIndex >= 0) {
      cardRefs.current[safeSelectedIndex]?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [safeSelectedIndex])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        if (query) {
          setQuery('')
          setSelectedIndex(0)
        } else {
          onClose()
        }
        return
      }

      if (filteredTabs.length === 0) return

      const getCols = () => {
        if (window.innerWidth >= 1024) return 3
        if (window.innerWidth >= 640) return 2
        return 1
      }

      if (e.key === 'ArrowRight') {
        e.preventDefault()
        setSelectedIndex(prev => (prev + 1) % filteredTabs.length)
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault()
        setSelectedIndex(prev => (prev - 1 + filteredTabs.length) % filteredTabs.length)
      } else if (e.key === 'ArrowDown') {
        e.preventDefault()
        const cols = getCols()
        setSelectedIndex(prev => Math.min(prev + cols, filteredTabs.length - 1))
      } else if (e.key === 'ArrowUp') {
        e.preventDefault()
        const cols = getCols()
        setSelectedIndex(prev => Math.max(prev - cols, 0))
      } else if (e.key === 'Enter' && safeSelectedIndex >= 0) {
        e.preventDefault()
        const chosen = filteredTabs[safeSelectedIndex]
        if (chosen) {
          setActiveTab(chosen.tab.id)
          onClose()
        }
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [filteredTabs, safeSelectedIndex, query, onClose, setActiveTab])

  const handleSelectTab = (id: string) => {
    setActiveTab(id)
    onClose()
  }

  const handleNewTab = () => {
    addTab()
    onClose()
  }

  return (
    <div
      className="fixed inset-0 z-[150] bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4 sm:p-8 animate-in fade-in duration-150 no-print"
      onClick={onClose}
    >
      <div
        className="bg-card text-card-foreground border border-border rounded-2xl shadow-2xl w-full max-w-4xl max-h-[82vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header + Search */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-border bg-muted/30 shrink-0">
          <div className="flex items-center gap-2 text-muted-foreground shrink-0">
            <LayoutGrid size={16} className="text-primary" />
            <span className="text-sm font-semibold text-foreground hidden sm:inline">All Tabs</span>
          </div>

          <div className="flex items-center gap-2 flex-1 bg-background border border-border rounded-lg px-3 py-1.5 focus-within:ring-2 focus-within:ring-primary/40">
            <Search size={14} className="text-muted-foreground shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value)
                setSelectedIndex(0)
              }}
              placeholder="Search tabs by title, path, or content..."
              className="w-full bg-transparent border-none outline-none text-sm text-foreground placeholder:text-muted-foreground/60"
            />
            {query && (
              <button
                onClick={() => { setQuery(''); setSelectedIndex(0); searchInputRef.current?.focus() }}
                className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
                title="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <span className="text-xs font-medium text-muted-foreground tabular-nums shrink-0">
            {filteredTabs.length === tabs.length
              ? `${tabs.length} ${tabs.length === 1 ? 'tab' : 'tabs'}`
              : `${filteredTabs.length} / ${tabs.length}`}
          </span>

          <button
            onClick={handleNewTab}
            className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-opacity shrink-0 cursor-pointer"
            title="New Tab (Ctrl+N)"
          >
            <Plus size={14} />
            <span className="hidden sm:inline">New</span>
          </button>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground hover:text-foreground transition-colors shrink-0 cursor-pointer"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        {/* Card Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {filteredTabs.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
              <FileText size={32} className="mb-3 opacity-30" />
              <p className="text-sm font-medium text-foreground/80">
                {tabs.length === 0 ? 'No open documents' : 'No matching tabs found'}
              </p>
              <p className="text-xs text-muted-foreground mt-1">
                {tabs.length === 0
                  ? 'Create a new document to get started.'
                  : 'Try a different keyword or clear the filter.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredTabs.map(({ tab, displayTitle, excerpt, counts }, idx) => {
                const isSelected = idx === safeSelectedIndex
                return (
                  <div
                    key={tab.id}
                    ref={(el) => { cardRefs.current[idx] = el }}
                    onClick={() => handleSelectTab(tab.id)}
                    onMouseEnter={() => setSelectedIndex(idx)}
                    className={cn(
                      'group relative flex flex-col rounded-xl border p-3.5 cursor-pointer transition-all select-none',
                      tab.isActive
                        ? 'bg-background border-primary/50 shadow-sm'
                        : 'bg-muted/20 border-border hover:bg-background hover:border-border/80',
                      isSelected && 'ring-2 ring-primary/60'
                    )}
                  >
                    {/* Card Header */}
                    <div className="flex items-center gap-2 mb-2.5 min-w-0">
                      {tab.pinned ? (
                        <Pin size={13} className="shrink-0 text-primary" />
                      ) : (
                        <FileText
                          size={14}
                          className={cn('shrink-0', tab.isActive ? 'text-primary' : 'text-muted-foreground/70')}
                        />
                      )}
                      <span className="text-[13px] font-semibold text-foreground truncate flex-1" title={displayTitle}>
                        {displayTitle}
                      </span>
                      {tab.isDirty === 1 && (
                        <span
                          className="w-2 h-2 rounded-full bg-amber-500 shrink-0"
                          title="Unsaved changes"
                        />
                      )}
                      {tab.isActive && (
                        <span className="text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                          Active
                        </span>
                      )}
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            togglePinTab(tab.id)
                          }}
                          className={cn(
                            'p-1 rounded-md hover:bg-muted transition-colors cursor-pointer',
                            tab.pinned ? 'text-primary' : 'text-muted-foreground hover:text-foreground'
                          )}
                          title={tab.pinned ? 'Unpin Tab' : 'Pin Tab'}
                        >
                          <Pin size={12} />
                        </button>
                        {tab.isDirty === 1 && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              void saveTab(tab.id)
                            }}
                            className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-primary transition-colors cursor-pointer"
                            title="Save Tab"
                          >
                            <Save size={13} />
                          </button>
                        )}
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            requestCloseTab(tab.id)
                          }}
                          className="p-1 rounded-md hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors cursor-pointer"
                          title="Close Tab"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Content Preview Box */}
                    <div className="h-[88px] rounded-lg bg-muted/35 border border-border/50 p-2.5 overflow-hidden text-[11.5px] leading-[1.45] text-muted-foreground whitespace-pre-line break-words">
                      {excerpt ? (
                        excerpt
                      ) : (
                        <span className="italic opacity-60">Empty document</span>
                      )}
                    </div>

                    {/* Card Footer */}
                    <div className="flex items-center justify-between gap-2 mt-2.5 pt-2 border-t border-border/40 text-[11px] text-muted-foreground">
                      <span className="shrink-0 tabular-nums">
                        {counts.words}w · {counts.lines}L
                      </span>
                      <span
                        className="truncate opacity-75 text-right"
                        title={tab.filePath || 'Unsaved document'}
                      >
                        {formatCompactPath(tab.filePath)}
                      </span>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>

        {/* Footer Shortcut Hints */}
        <div className="flex items-center justify-between px-4 py-2 border-t border-border bg-muted/20 text-[11px] text-muted-foreground shrink-0">
          <div className="flex items-center gap-4">
            <span><kbd className="px-1 py-0.5 bg-background border border-border rounded text-[10px] mr-1">↑↓←→</kbd>Navigate</span>
            <span><kbd className="px-1 py-0.5 bg-background border border-border rounded text-[10px] mr-1">Enter</kbd>Switch</span>
            <span><kbd className="px-1 py-0.5 bg-background border border-border rounded text-[10px] mr-1">Esc</kbd>Close</span>
          </div>
          <span className="hidden sm:inline opacity-70">Ctrl+Shift+A</span>
        </div>
      </div>
    </div>
  )
}
