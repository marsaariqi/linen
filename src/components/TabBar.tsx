import { useTabStore } from '../store/useTabStore'
import { getTabDisplayTitle } from '../lib/tabTitle'
import { X, Plus, FileText, FolderOpen, Save, LayoutGrid, Pin, PinOff, Pencil, CopyPlus, RotateCcw } from 'lucide-react'
import { useState, useRef, useEffect, useCallback } from 'react'
import { cn } from '../lib/utils'

interface Props {
  onOpenOverview: () => void
}

export default function TabBar({ onOpenOverview }: Props) {
  const {
    tabs,
    closedTabs,
    setActiveTab,
    addTab,
    reorderTabs,
    requestCloseTab,
    requestCloseOthers,
    requestCloseAll,
    revealInExplorer,
    saveTab,
    saveTabAs,
    renameTab,
    togglePinTab,
    duplicateTab,
    reopenClosedTab,
  } = useTabStore()
  const [showMenu, setShowMenu] = useState<string | null>(null)
  const [menuPos, setMenuPos] = useState({ x: 0, y: 0 })
  const [editingTabId, setEditingTabId] = useState<string | null>(null)
  const [renameDraft, setRenameDraft] = useState('')
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropTargetIndex, setDropTargetIndex] = useState<number | null>(null)
  const [dragGhost, setDragGhost] = useState<{
    displayTitle: string
    pinned: boolean
    isDirty: number
    top: number
    height: number
    width: number
    initialX: number
  } | null>(null)
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })
  const menuRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const justDraggedRef = useRef(false)
  const dragCleanupRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.()
    }
  }, [])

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

  useEffect(() => {
    if (editingTabId) {
      requestAnimationFrame(() => {
        renameInputRef.current?.focus()
        renameInputRef.current?.select()
      })
    }
  }, [editingTabId])

  const startRename = useCallback((id: string) => {
    const target = tabs.find(t => t.id === id)
    if (!target || target.filePath) return
    setRenameDraft(target.customTitle?.trim() || getTabDisplayTitle(target))
    setEditingTabId(id)
  }, [tabs])

  const commitRename = useCallback(() => {
    if (!editingTabId) return
    renameTab(editingTabId, renameDraft)
    setEditingTabId(null)
  }, [editingTabId, renameDraft, renameTab])

  const cancelRename = useCallback(() => {
    setEditingTabId(null)
  }, [])

  const startPointerDrag = useCallback((
    e: React.PointerEvent,
    fromIndex: number,
    isPinned: boolean,
    displayTitle: string,
    isDirty: number
  ) => {
    if (e.button !== 0 || editingTabId !== null) return
    const target = e.target as HTMLElement
    if (target.closest('button, input')) return

    dragCleanupRef.current?.()

    const tabEl = e.currentTarget as HTMLElement
    const initialTabRect = tabEl.getBoundingClientRect()
    const grabOffsetX = e.clientX - initialTabRect.left
    const startX = e.clientX
    let active = false
    let targetIndex = fromIndex
    let lastClientX = e.clientX
    let autoScrollRaf: number | null = null

    const computeGhostX = (clientX: number): number => {
      const stripRect = scrollRef.current?.getBoundingClientRect()
      const rawX = clientX - grabOffsetX
      if (!stripRect) return rawX
      const minX = stripRect.left - 4
      const maxX = Math.max(minX, stripRect.right - initialTabRect.width + 4)
      return Math.min(maxX, Math.max(minX, rawX))
    }

    const updateGhostPosition = (clientX: number) => {
      if (!ghostRef.current) return
      const x = computeGhostX(clientX)
      ghostRef.current.style.transform = `translate3d(${x}px, 0, 0) scale(1.02)`
    }

    const computeTargetIndex = (clientX: number): number => {
      const container = scrollRef.current
      if (!container) return fromIndex
      const tabEls = Array.from(container.querySelectorAll<HTMLElement>('[data-tab-index]'))
        .filter((el) => (el.dataset.tabPinned === 'true') === isPinned)

      if (tabEls.length === 0) return fromIndex

      const firstRect = tabEls[0].getBoundingClientRect()
      if (clientX <= firstRect.left) {
        return Number(tabEls[0].dataset.tabIndex)
      }

      for (const el of tabEls) {
        const rect = el.getBoundingClientRect()
        if (clientX >= rect.left && clientX <= rect.right) {
          return Number(el.dataset.tabIndex)
        }
      }

      return Number(tabEls[tabEls.length - 1].dataset.tabIndex)
    }

    const stopAutoScroll = () => {
      if (autoScrollRaf !== null) {
        cancelAnimationFrame(autoScrollRaf)
        autoScrollRaf = null
      }
    }

    const stepAutoScroll = () => {
      const container = scrollRef.current
      if (!active || !container) {
        autoScrollRaf = null
        return
      }
      const rect = container.getBoundingClientRect()
      const edgeZone = 36
      let delta = 0
      if (lastClientX < rect.left + edgeZone) {
        delta = -Math.max(4, Math.round((rect.left + edgeZone - lastClientX) * 0.45))
      } else if (lastClientX > rect.right - edgeZone) {
        delta = Math.max(4, Math.round((lastClientX - (rect.right - edgeZone)) * 0.45))
      }

      if (delta !== 0) {
        container.scrollLeft += delta
        updateScrollEdges()
        const nextIdx = computeTargetIndex(lastClientX)
        if (nextIdx !== targetIndex) {
          targetIndex = nextIdx
          setDropTargetIndex(nextIdx)
        }
        autoScrollRaf = requestAnimationFrame(stepAutoScroll)
      } else {
        autoScrollRaf = null
      }
    }

    const cleanup = () => {
      stopAutoScroll()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      window.removeEventListener('pointercancel', onPointerCancel)
      window.removeEventListener('keydown', onKeyDown)
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
      dragCleanupRef.current = null
    }

    const onPointerMove = (ev: PointerEvent) => {
      lastClientX = ev.clientX
      if (!active) {
        if (Math.abs(ev.clientX - startX) < 6) return
        active = true
        setDragIndex(fromIndex)
        setDropTargetIndex(fromIndex)
        setDragGhost({
          displayTitle,
          pinned: isPinned,
          isDirty,
          top: initialTabRect.top,
          height: initialTabRect.height,
          width: initialTabRect.width,
          initialX: computeGhostX(ev.clientX),
        })
        document.body.style.cursor = 'grabbing'
        document.body.style.userSelect = 'none'
      } else {
        updateGhostPosition(ev.clientX)
      }

      const nextIdx = computeTargetIndex(ev.clientX)
      if (nextIdx !== targetIndex) {
        targetIndex = nextIdx
        setDropTargetIndex(nextIdx)
      }

      if (autoScrollRaf === null) {
        const container = scrollRef.current
        if (container) {
          const rect = container.getBoundingClientRect()
          if (ev.clientX < rect.left + 36 || ev.clientX > rect.right - 36) {
            autoScrollRaf = requestAnimationFrame(stepAutoScroll)
          }
        }
      }
    }

    const finishDrag = (commit: boolean) => {
      const wasActive = active
      const finalTarget = targetIndex
      cleanup()
      setDragIndex(null)
      setDropTargetIndex(null)
      setDragGhost(null)

      if (wasActive) {
        justDraggedRef.current = true
        requestAnimationFrame(() => { justDraggedRef.current = false })
        if (commit && finalTarget !== fromIndex) {
          reorderTabs(fromIndex, finalTarget)
        }
      }
    }

    const onPointerUp = () => finishDrag(true)
    const onPointerCancel = () => finishDrag(false)
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        finishDrag(false)
      }
    }

    dragCleanupRef.current = cleanup
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
    window.addEventListener('pointercancel', onPointerCancel)
    window.addEventListener('keydown', onKeyDown)
  }, [editingTabId, reorderTabs, updateScrollEdges])

  const handleWheel = (e: React.WheelEvent) => {
    if (scrollRef.current && Math.abs(e.deltaY) > 0) {
      scrollRef.current.scrollLeft += e.deltaY
      updateScrollEdges()
    }
  }

  const handleContextMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault()
    const menuWidth = 210
    const menuHeight = 320
    const x = Math.min(e.clientX, window.innerWidth - menuWidth - 8)
    const y = Math.min(e.clientY, window.innerHeight - menuHeight - 8)
    setMenuPos({ x: Math.max(8, x), y: Math.max(8, y) })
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
            const displayTitle = getTabDisplayTitle(tab)
            const isEditing = editingTabId === tab.id
            const isDragging = dragIndex === index
            const dragSourcePinned = dragIndex !== null ? Boolean(tabs[dragIndex]?.pinned) : false
            const canDropHere = dragIndex !== null && dragIndex !== index && dragSourcePinned === Boolean(tab.pinned)
            const isDropTarget = dropTargetIndex === index && canDropHere
            return (
              <div
                key={tab.id}
                data-tab-index={index}
                data-tab-pinned={tab.pinned ? 'true' : 'false'}
                onPointerDown={(e) => startPointerDrag(e, index, Boolean(tab.pinned), displayTitle, tab.isDirty)}
                onClick={() => {
                  if (justDraggedRef.current) return
                  setActiveTab(tab.id)
                }}
                onMouseDown={(e) => {
                  if (e.button === 1) {
                    e.preventDefault()
                    requestCloseTab(tab.id)
                  }
                }}
                onContextMenu={(e) => handleContextMenu(e, tab.id)}
                data-active={tab.isActive}
                title={tab.filePath ? `${displayTitle}\n${tab.filePath}` : `${displayTitle}${tab.pinned ? ' (Pinned)' : ''}`}
                className={cn(
                  'group flex items-center gap-1.5 px-2.5 py-2 cursor-pointer transition-colors text-[13px] h-full relative border-r border-border/50',
                  tab.pinned
                    ? 'flex-none min-w-[84px] max-w-[156px]'
                    : 'flex-1 basis-[180px] min-w-[104px] max-w-[220px]',
                  tab.isActive
                    ? 'bg-background text-foreground shadow-[inset_0_2px_0_0_hsl(var(--primary))]'
                    : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground',
                  isDragging && 'opacity-30 bg-muted/40',
                  isDropTarget && (dragIndex !== null && dragIndex < index
                    ? 'shadow-[inset_-3px_0_0_0_hsl(var(--primary))]'
                    : 'shadow-[inset_3px_0_0_0_hsl(var(--primary))]')
                )}
              >
                {tab.pinned ? (
                  <Pin size={12} className={cn('shrink-0', tab.isActive ? 'text-primary' : 'text-primary/70')} />
                ) : (
                  <FileText size={13} className={cn('shrink-0', tab.isActive ? 'text-primary' : 'text-muted-foreground/60')} />
                )}
                {isEditing ? (
                  <input
                    ref={renameInputRef}
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    onBlur={commitRename}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => e.stopPropagation()}
                    onKeyDown={(e) => {
                      e.stopPropagation()
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        commitRename()
                      } else if (e.key === 'Escape') {
                        e.preventDefault()
                        cancelRename()
                      }
                    }}
                    placeholder="Tab name..."
                    className="min-w-0 flex-1 bg-muted/70 text-foreground text-[12px] font-medium px-1.5 py-0.5 rounded border border-primary/50 outline-none"
                  />
                ) : (
                  <span
                    onDoubleClick={(e) => {
                      if (!tab.filePath) {
                        e.stopPropagation()
                        startRename(tab.id)
                      }
                    }}
                    className="truncate flex-1 font-medium text-[12.5px]"
                  >
                    {displayTitle}
                  </span>
                )}
                {tab.isDirty === 1 && (
                  <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" title="Unsaved changes" />
                )}
                {!tab.pinned && !isEditing && (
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
                )}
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

      {dragGhost && (
        <div
          ref={ghostRef}
          className="fixed left-0 z-[140] pointer-events-none flex items-center gap-1.5 px-2.5 rounded-md border border-primary/60 bg-background/95 text-foreground shadow-lg ring-1 ring-primary/25 select-none"
          style={{
            top: dragGhost.top,
            height: dragGhost.height,
            width: dragGhost.width,
            transform: `translate3d(${dragGhost.initialX}px, 0, 0) scale(1.02)`,
            willChange: 'transform',
          }}
        >
          {dragGhost.pinned ? (
            <Pin size={12} className="shrink-0 text-primary" />
          ) : (
            <FileText size={13} className="shrink-0 text-primary" />
          )}
          <span className="truncate flex-1 font-medium text-[12.5px]">
            {dragGhost.displayTitle}
          </span>
          {dragGhost.isDirty === 1 && (
            <div className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
          )}
        </div>
      )}

      {showMenu && (() => {
        const menuTab = tabs.find(t => t.id === showMenu)
        const hasFile = Boolean(menuTab?.filePath)
        const isDirty = menuTab?.isDirty === 1
        const isPinned = Boolean(menuTab?.pinned)
        return (
          <div
            ref={menuRef}
            className="fixed bg-popover text-popover-foreground border border-border rounded-lg shadow-xl z-[100] py-1.5 min-w-[205px] animate-in fade-in zoom-in duration-100"
            style={{ top: menuPos.y, left: menuPos.x }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              onClick={() => { togglePinTab(showMenu); setShowMenu(null) }}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 cursor-pointer"
            >
              {isPinned ? <PinOff size={14} /> : <Pin size={14} />}
              {isPinned ? 'Unpin Tab' : 'Pin Tab'}
            </button>
            {!hasFile && (
              <button
                onClick={() => { const id = showMenu; setShowMenu(null); startRename(id) }}
                className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 cursor-pointer"
              >
                <Pencil size={14} />
                Rename Tab
              </button>
            )}
            <button
              onClick={() => { duplicateTab(showMenu); setShowMenu(null) }}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 cursor-pointer"
            >
              <CopyPlus size={14} />
              Duplicate Tab
            </button>
            <button
              onClick={() => { reopenClosedTab(); setShowMenu(null) }}
              disabled={closedTabs.length === 0}
              className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center justify-between gap-2 disabled:opacity-45 disabled:hover:bg-transparent cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <RotateCcw size={14} />
                Reopen Closed
              </span>
              <span className="text-[10px] text-muted-foreground">Ctrl+Shift+T</span>
            </button>
            <div className="h-px bg-border my-1" />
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
