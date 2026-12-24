import { DEFAULT_FONT_SIZE, useTabStore } from '../store/useTabStore'
import type { TabData } from '../store/useTabStore'
import { Info, FileCode } from 'lucide-react'

interface Props {
  tab?: TabData
}

export default function StatusBar({ tab }: Props) {
  const { settings, updateSettings } = useTabStore()
  const words = tab ? tab.content.trim().split(/\s+/).filter(w => w.length > 0).length : 0
  const lines = tab ? tab.content.split(/\r?\n/).length : 0

  return (
    <div className="flex items-center justify-between px-4 h-7 text-[11px] bg-background border-t border-border text-muted-foreground select-none shrink-0 font-medium no-print">
      <div className="flex items-center gap-5 no-print">
        <div className="flex items-center gap-1.5 hover:text-foreground transition-colors cursor-default no-print">
          <Info size={12} className="text-primary/60" />
          <span>{words} Words</span>
        </div>
        <div className="flex items-center gap-1.5 hover:text-foreground transition-colors cursor-default no-print">
          <FileCode size={12} className="text-primary/60" />
          <span>{lines} Lines</span>
        </div>
        {settings.fontSize !== DEFAULT_FONT_SIZE && (
          <button
            onClick={() => updateSettings({ fontSize: DEFAULT_FONT_SIZE })}
            className="px-1.5 py-0.5 rounded bg-muted hover:bg-muted/80 text-[10px] text-foreground/80 transition-colors cursor-pointer tabular-nums"
            title="Click or press Ctrl+0 to reset zoom"
          >
            {settings.fontSize}px
          </button>
        )}
      </div>
      <div className="flex items-center gap-2 max-w-[50%] no-print">
        <span className="truncate opacity-60 hover:opacity-100 transition-opacity cursor-default no-print" title={tab?.filePath || 'Unsaved Document'}>
          {tab?.filePath || 'Unsaved Document'}
        </span>
      </div>
    </div>
  )
}
