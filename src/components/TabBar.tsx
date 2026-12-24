import { useTabStore } from '../store/useTabStore'
import { X, Plus, FileText, FolderOpen, Save, LayoutGrid } from 'lucide-react'
import { useState, useRef, useEffect, useCallback } from 'react'
import { cn } from '../lib/utils'

interface Props {
  onOpenOverview: () => void
}

export default function TabBar({ onOpenOverview }: Props) {
  const {
    tabs,
    setActiveTab,
    addTab,
    reorderTabs,
    requestCloseTab,
    requestCloseOthers,
    requestCloseAll,
    revealInExplorer,
    saveTab,
    saveTabAs,
  } = useTabStore()
  const [showMenu, setShowMenu] = useState<string | null>(null)
  const [menuPos, setMenuPos] = useState({ x: 0, y: 0 })
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null)
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })
  const menuRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  const updateScrollEdges = useCallback(() => {
    const el = scrollRef.current
    if (!el) return
    const left = el.scrollLeft > 4
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    setScrollEdges(prev => (prev.left === left && prev.right === right ? prev : { left, right }))
  }, [])

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowMenu(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Track overflow fades on resize and tab count changes
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    updateScrollEdges()
    const observer = new ResizeObserver(() => updateScrollEdges())
    observer.observe(el)
    return () => observer.disconnect()
  }, [tabs.length, updateScrollEdges])

  // Auto-scroll active tab into view
  const activeTabId = tabs.find(t => t.isActive)?.id
  const isLastActiveTab = tabs.length > 0 && tabs[tabs.length - 1]?.id === activeTabId
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const activeTabElement = el.querySelector('[data-active="true"]') as HTMLElement | null
    if (activeTabElement) {
      if (isLastActiveTab) {
        el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' })
      } else {
        activeTabElement.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
      }
    }
    const timer = setTimeout(updateScrollEdges, 220)
    return () => clearTimeout(timer)
  }, [activeTabId, isLastActiveTab, tabs.length, updateScrollEdges])

  const handleWheel = (e: React.WheelEvent) => {
    if (scrollRef.current && Math.abs(e.deltaY) > 0) {
      scrollRef.current.scrollLeft += e.deltaY
      updateScrollEdges()
    }
  }

  const handleContextMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault()
    setMenuPos({ x: e.clientX, y: e.clientY })
    setShowMenu(id)
  }

  return (
    <div className="flex items-center flex-1 min-w-0 overflow-hidden h-full">
      {/* Scrollable dynamic-width tab strip */}
      <div className="relative flex-1 min-w-0 h-full overflow-hidden">
        {scrollEdges.left && (
          <div className="pointer-events-none absolute left-0 top-0 bottom-0 w-5 bg-gradient-to-r from-muted/90 to-transparent z-10" />
        )}
        {scrollEdges.right && (
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-5 bg-gradient-to-l from-muted/90 to-transparent z-10" />
        )}

        <div
          ref={scrollRef}
          onWheel={handleWheel}
          onScroll={updateScrollEdges}
          onDoubleClick={(e) => {
            if (e.target === e.currentTarget) addTab()
          }}
          className="flex items-center w-full overflow-x-auto no-scrollbar h-full select-none"
        >
          {tabs.map((tab, index) => {
            const isDragging = dragIndex === index
            const isDropTarget = dropTargetIndex === index && dragIndex !== null && dragIndex !== index
            return (
              <div
                key={tab.id}
                draggable
                onDragStart={(e) => {
                  setDragIndex(index)
                  e.dataTransfer.effectAllowed = 'move'
                  e.dataTransfer.setData('text/plain', tab.id)
                }}
                onDragOver={(e) => {
                  e.preventDefault()
                  e.dataTransfer.dropEffect = 'move'
                  if (dropTargetIndex !== index) setDropTargetIndex(index)
                }}
                onDragLeave={() => {
                  if (dropTargetIndex === index) setDropTargetIndex(null)
                }}
                onDrop={(e) => {
                  e.preventDefault()
                  if (dragIndex !== null && dragIndex !== index) {
                    reorderTabs(dragIndex, index)
                  }
                  setDragIndex(null)
                  setDropTargetIndex(null)
                }}
                onDragEnd={() => {
                  setDragIndex(null)
                  setDropTargetIndex(null)
                }}
                onClick={() => setActiveTab(tab.id)}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault()
                    requestCloseTab(tab.id)
                  }
                }}
                onContextMenu={(e) => handleContextMenu(e, tab.id)}
                data-active={tab.isActive}
                title={tab.filePath || tab.title}
                className={cn(
                  'group flex items-center gap-1.5 px-2.5 py-2 flex-1 basis-[180px] min-w-[104px] max-w-[220px] cursor-pointer transition-colors text-[13px] h-full relative border-r border-border/50',
                  tab.isActive
                    ? 'bg-background text-foreground shadow-[inset_0_2px_0_0_hsl(var(--primary))]'
                    : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  isDragging && 'opacity-50',
                  isDropTarget && (dragIndex !== null && dragIndex < index
                    ? 'shadow-[inset_-2px_0_0_0_hsl(var(--primary))]'
                    : 'shadow-[inset_2px_0_0_0_hsl(var(--primary))]')
                )}
              >
                <FileText size={13} className={cn('shrink-0', tab.isActive ? 'text-primary' : 'text-muted-foreground/60')} />
                <span className="truncate flex-1 font-medium text-[12.5px]">
                  {tab.title}
                </span>
                {tab.isDirty === 1 && (
                  <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Unsaved changes" />
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation()
                    requestCloseTab(tab.id)
                  }}
                  className={cn(
                    'p-0.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-opacity shrink-0 cursor-pointer',
                    tab.isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                  )}
                  title="Close Tab (Ctrl+W)"
                >
                  <X size={13} />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Pinned controls outside scroll strip: New Tab + Tab Overview */}
      <div className="flex items-center gap-0.5 pl-1 shrink-0 h-full">
        <button
          onClick={() => addTab()}
          className="p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors shrink-0 cursor-pointer"
          title="New Tab (Ctrl+N)"
        >
          <Plus size={15} />
        </button>
        <button
          onClick={onOpenOverview}
          className="flex items-center gap-1 px-1.5 py-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-colors shrink-0 cursor-pointer"
          title="All Tabs Overview (Ctrl+Shift+A)"
        >
          <LayoutGrid size={14} />
          <span className="text-[11px] font-medium tabular-nums">{tabs.length}</span>
        </button>
      </div>

      {showMenu && (() => {
        const menuTab = tabs.find(t => t.id === showMenu)
        const hasFile = Boolean(menuTab?.filePath)
        const isDirty = menuTab?.isDirty === 1
        return (
          <div
            ref={menuRef}
            className="fixed bg-popover text-popover-foreground border border-border rounded-lg shadow-xl z-[100] py-1.5 min-w-[180px] animate-in fade-in zoom-in duration-100"
            style={{ top: menuPos.y, left: menuPos.x }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => { requestCloseTab(showMenu); setShowMenu(null) }}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 cursor-pointer"
            >
              <X size={14} />
              Close Tab
            </button>
            <button
              onClick={() => { requestCloseOthers(showMenu); setShowMenu(null) }}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
            >
              Close Others
            </button>
            <button
              onClick={() => { requestCloseAll(); setShowMenu(null) }}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors cursor-pointer"
            >
              Close All
            </button>
            <div className="h-px bg-border my-1" />
            {hasFile && (
              <button
                onClick={() => { void saveTab(showMenu); setShowMenu(null) }}
                disabled={!isDirty}
                className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 disabled:opacity-50 disabled:hover:bg-transparent cursor-pointer"
                title={isDirty ? 'Save changes (Ctrl+S)' : 'No unsaved changes'}
              >
                <Save size={14} />
                Save
              </button>
            )}
            <button
              onClick={() => { void saveTabAs(showMenu); setShowMenu(null) }}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 cursor-pointer"
            >
              <Save size={14} />
              Save As...
            </button>
            <button
              onClick={() => { revealInExplorer(showMenu); setShowMenu(null) }}
              disabled={!hasFile}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 disabled:opacity-50 disabled:hover:bg-transparent cursor-pointer"
            >
              <FolderOpen size={14} />
              Reveal in Explorer
            </button>
          </div>
        )
      })()}
    </div>
  )
}
