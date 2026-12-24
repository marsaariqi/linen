import { useTabStore } from '../store/useTabStore'
import { X, Plus, FileText, FolderOpen, Save } from 'lucide-react'
import { useState, useRef, useEffect } from 'react'
import { cn } from '../lib/utils'

export default function TabBar() {
  const {
    tabs,
    setActiveTab,
    addTab,
    requestCloseTab,
    requestCloseOthers,
    requestCloseAll,
    revealInExplorer,
    saveTabAs,
  } = useTabStore()
  const [showMenu, setShowMenu] = useState<string | null>(null)
  const [menuPos, setMenuPos] = useState({ x: 0, y: 0 })
  const menuRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowMenu(null)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Auto-scroll to active tab
  const activeTabId = tabs.find(t => t.isActive)?.id
  const isLastActiveTab = tabs.length > 0 && tabs[tabs.length - 1]?.id === activeTabId
  useEffect(() => {
    if (scrollRef.current) {
      const activeTabElement = scrollRef.current.querySelector('[data-active="true"]') as HTMLElement
      if (activeTabElement) {
        if (isLastActiveTab) {
          scrollRef.current.scrollTo({
            left: scrollRef.current.scrollWidth,
            behavior: 'smooth'
          })
        } else {
          activeTabElement.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
        }
      }
    }
  }, [activeTabId, isLastActiveTab, tabs.length])

  const handleWheel = (e: React.WheelEvent) => {
    if (scrollRef.current) {
      scrollRef.current.scrollLeft += e.deltaY
    }
  }

  const handleContextMenu = (e: React.MouseEvent, id: string) => {
    e.preventDefault()
    setMenuPos({ x: e.clientX, y: e.clientY })
    setShowMenu(id)
  }

  return (
    <div className="flex items-center flex-1 overflow-hidden h-full">
      <div
        ref={scrollRef}
        onWheel={handleWheel}
        className="flex items-center flex-1 overflow-x-auto no-scrollbar h-full select-none"
      >
        {tabs.map((tab) => (
          <div
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            onContextMenu={(e) => handleContextMenu(e, tab.id)}
            data-active={tab.isActive}
            className={cn(
              'group flex items-center gap-2 px-4 py-2 min-w-[140px] max-w-[220px] cursor-pointer transition-all text-[13px] h-full relative shrink-0 border-r border-border/50',
              tab.isActive
                ? 'bg-background text-foreground shadow-[inset_0_2px_0_0_hsl(var(--primary))]'
                : 'text-muted-foreground hover:bg-muted/50 hover:text-foreground'
            )}
          >
            <FileText size={14} className={cn('shrink-0', tab.isActive ? 'text-primary' : 'text-muted-foreground/60')} />
            <span className="truncate flex-1 font-medium">
              {tab.title}
            </span>
            {tab.isDirty === 1 && (
              <div className="w-2 h-2 rounded-full bg-primary/40 shrink-0" />
            )}
            <button
              onClick={(e) => {
                e.stopPropagation()
                requestCloseTab(tab.id)
              }}
              className={cn(
                'p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-all ml-1',
                tab.isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
              )}
              title="Close Tab (Ctrl+W)"
            >
              <X size={14} />
            </button>
          </div>
        ))}

        <button
          onClick={() => addTab()}
          className="p-2 mx-1 text-muted-foreground hover:text-foreground hover:bg-muted rounded-md transition-all shrink-0"
          title="New Tab (Ctrl+N)"
        >
          <Plus size={16} />
        </button>
      </div>

      {showMenu && (
        <div
          ref={menuRef}
          className="fixed bg-popover text-popover-foreground border border-border rounded-lg shadow-xl z-[100] py-1.5 min-w-[180px] animate-in fade-in zoom-in duration-100"
          style={{ top: menuPos.y, left: menuPos.x }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => { requestCloseTab(showMenu); setShowMenu(null) }}
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2"
          >
            <X size={14} />
            Close Tab
          </button>
          <button
            onClick={() => { requestCloseOthers(showMenu); setShowMenu(null) }}
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            Close Others
          </button>
          <button
            onClick={() => { requestCloseAll(); setShowMenu(null) }}
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors"
          >
            Close All
          </button>
          <div className="h-px bg-border my-1" />
          <button
            onClick={() => { saveTabAs(showMenu); setShowMenu(null) }}
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2"
          >
            <Save size={14} />
            Save As...
          </button>
          <button
            onClick={() => { revealInExplorer(showMenu); setShowMenu(null) }}
            disabled={!tabs.find(t => t.id === showMenu)?.filePath}
            className="w-full text-left px-3 py-1.5 text-sm hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 disabled:opacity-50 disabled:hover:bg-transparent"
          >
            <FolderOpen size={14} />
            Reveal in Explorer
          </button>
        </div>
      )}
    </div>
  )
}
