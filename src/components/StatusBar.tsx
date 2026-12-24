import { DEFAULT_FONT_SIZE, useTabStore } from '../store/useTabStore'
import type { TabData } from '../store/useTabStore'
import { Info, FileCode, Clock, Check } from 'lucide-react'

interface Props {
  tab?: TabData
}

export default function StatusBar({ tab }: Props) {
  const { settings, updateSettings, cursorStats, statusNotice } = useTabStore()
  const words = tab ? tab.content.trim().split(/\s+/).filter(w => w.length > 0).length : 0
  const lines = tab ? tab.content.split(/\r?\n/).length : 0
  const readingMinutes = words > 0 ? Math.max(1, Math.ceil(words / 200)) : 0
  const hasSelection = Boolean(cursorStats && cursorStats.selectedChars > 0)

  return (
    <div className="flex items-center justify-between px-4 h-7 text-[11px] bg-background border-t border-border text-muted-foreground select-none shrink-0 font-medium no-print gap-4">
      <div className="flex items-center gap-4 min-w-0 overflow-hidden no-print">
        <div className="flex items-center gap-1.5 hover:text-foreground transition-colors cursor-default shrink-0 tabular-nums no-print">
          <Info size={12} className="text-primary/60" />
          <span>
            {hasSelection && cursorStats
              ? `${cursorStats.selectedWords} / ${words} Words`
              : `${words} Words`}
          </span>
        </div>
        <div className="flex items-center gap-1.5 hover:text-foreground transition-colors cursor-default shrink-0 tabular-nums no-print">
          <FileCode size={12} className="text-primary/60" />
          <span>{lines} Lines</span>
        </div>
        {readingMinutes > 0 && (
          <div className="hidden sm:flex items-center gap-1.5 hover:text-foreground transition-colors cursor-default shrink-0 tabular-nums no-print">
            <Clock size={12} className="text-primary/60" />
            <span>~{readingMinutes} min read</span>
          </div>
        )}
        {cursorStats && (
          <div className="hidden md:flex items-center gap-1.5 hover:text-foreground transition-colors cursor-default shrink-0 tabular-nums no-print">
            <span>
              Ln {cursorStats.line}, Col {cursorStats.col}
              {hasSelection ? ` (${cursorStats.selectedChars} selected)` : ''}
            </span>
          </div>
        )}
        {settings.fontSize !== DEFAULT_FONT_SIZE && (
          <button
            onClick={() => updateSettings({ fontSize: DEFAULT_FONT_SIZE })}
            className="px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-[10px] text-foreground/80 transition-colors cursor-pointer shrink-0 tabular-nums"
            title="Click or press Ctrl+0 to reset zoom"
          >
            {settings.fontSize}px
          </button>
        )}
        {statusNotice && (
          <div className="flex items-center gap-1 px-2 py-0.5 rounded bg-success/12 text-success border border-success/30 text-[10.5px] shrink-0 animate-in fade-in duration-150">
            <Check size={11} />
            <span>{statusNotice}</span>
          </div>
        )}
      </div>
      <div className="flex items-center gap-2 max-w-[40%] shrink-0 no-print">
        <span className="truncate opacity-60 hover:opacity-100 transition-opacity cursor-default no-print" title={tab?.filePath || 'Unsaved Document'}>
          {tab?.filePath || 'Unsaved Document'}
        </span>
      </div>
    </div>
  )
}
