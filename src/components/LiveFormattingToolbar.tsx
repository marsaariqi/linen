import { useEffect, useRef, useState } from 'react'
import type { EditorView } from '@codemirror/view'
import {
  Bold, Italic, Strikethrough, Code, List, ListOrdered, CheckSquare,
  Quote, Undo2, Redo2, Heading1, Heading2, Heading3,
  Table2, Minus, Link, Code2, X, Check,
  Subscript as SubscriptIcon, Superscript as SuperscriptIcon,
} from 'lucide-react'
import {
  getActiveFormattingState,
  insertCodeBlock,
  insertGfmTable,
  insertHorizontalRule,
  insertLink,
  runRedo,
  runUndo,
  toggleHeading,
  toggleInlineWrap,
  toggleLinePrefix,
} from '../lib/livePreview/formattingCommands'

interface Props {
  view: EditorView | null
  selectionTick: number
  showLinkDialog: boolean
  onShowLinkDialogChange: (open: boolean) => void
}

function ToolbarButton({
  onClick,
  active,
  icon: Icon,
  title,
}: {
  onClick: () => void
  active: boolean
  icon: React.ComponentType<{ size: number }>
  title: string
}) {
  return (
    <button
      type="button"
      onMouseDown={(e) => {
        e.preventDefault() // preserve CodeMirror selection
        onClick()
      }}
      title={title}
      className={`p-1.5 rounded transition-colors flex items-center justify-center cursor-pointer ${
        active
          ? 'bg-primary/15 text-primary'
          : 'text-muted-foreground hover:text-foreground hover:bg-muted'
      }`}
    >
      <Icon size={15} />
    </button>
  )
}

function LinkDialog({
  onSubmit,
  onCancel,
}: {
  onSubmit: (url: string) => void
  onCancel: () => void
}) {
  const [url, setUrl] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4 animate-in fade-in duration-150"
      onMouseDown={onCancel}
    >
      <div
        className="bg-card text-card-foreground border border-border rounded-xl shadow-2xl w-full max-w-[400px] overflow-hidden animate-in zoom-in-95 duration-150"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-primary/10 rounded-full text-primary">
              <Link size={22} />
            </div>
            <h3 className="text-lg font-semibold tracking-tight">Insert Link</h3>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed mb-3">
            Enter the URL you want to link to:
          </p>
          <input
            ref={inputRef}
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && url.trim()) onSubmit(url.trim())
              if (e.key === 'Escape') onCancel()
            }}
            placeholder="https://example.com"
            className="w-full bg-background border border-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 text-foreground"
          />
        </div>
        <div className="bg-muted/30 p-4 px-6 flex justify-end gap-3 border-t border-border">
          <button
            onClick={onCancel}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium hover:bg-muted rounded-lg transition-colors cursor-pointer"
          >
            <X size={14} />
            Cancel
          </button>
          <button
            onClick={() => { if (url.trim()) onSubmit(url.trim()) }}
            className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-colors shadow-sm cursor-pointer"
          >
            <Check size={14} />
            Insert Link
          </button>
        </div>
      </div>
    </div>
  )
}

function TableSelector({
  onSelect,
  onCancel,
}: {
  onSelect: (rows: number, cols: number) => void
  onCancel: () => void
}) {
  const [hovered, setHovered] = useState({ r: 0, c: 0 })
  const [alignRight, setAlignRight] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const maxRows = 10
  const maxCols = 10

  useEffect(() => {
    if (ref.current) {
      const rect = ref.current.getBoundingClientRect()
      if (rect.right > window.innerWidth - 20) {
        setAlignRight(true)
      }
    }
    const handleDocClick = () => onCancel()
    document.addEventListener('mousedown', handleDocClick)
    return () => document.removeEventListener('mousedown', handleDocClick)
  }, [onCancel])

  return (
    <div
      ref={ref}
      className={`absolute top-full mt-1 bg-card border border-border rounded-lg shadow-xl p-3 z-50 animate-in fade-in zoom-in-95 duration-100 ${
        alignRight ? 'right-0' : 'left-0'
      }`}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="text-xs text-muted-foreground font-medium mb-2 text-center select-none">
        {hovered.r > 0 && hovered.c > 0 ? `${hovered.c} × ${hovered.r} Table` : 'Insert GFM Table'}
      </div>
      <div className="flex flex-col gap-1" onMouseLeave={() => setHovered({ r: 0, c: 0 })}>
        {Array.from({ length: maxRows }).map((_, r) => (
          <div key={r} className="flex gap-1">
            {Array.from({ length: maxCols }).map((_, c) => {
              const isHighlighted = r < hovered.r && c < hovered.c
              return (
                <div
                  key={c}
                  onMouseEnter={() => setHovered({ r: r + 1, c: c + 1 })}
                  onClick={() => onSelect(r + 1, c + 1)}
                  className={`w-4 h-4 border rounded-[2px] cursor-pointer transition-colors ${
                    isHighlighted ? 'bg-primary/40 border-primary' : 'border-border bg-muted/30'
                  }`}
                />
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function LiveFormattingToolbar({
  view,
  selectionTick,
  showLinkDialog,
  onShowLinkDialogChange,
}: Props) {
  const [showTableSelector, setShowTableSelector] = useState(false)
  // selectionTick forces active state recomputation whenever cursor moves
  void selectionTick
  const active = getActiveFormattingState(view)

  const handleLinkSubmit = (url: string) => {
    if (view && url) insertLink(view, url)
    onShowLinkDialogChange(false)
  }

  const handleTableSelect = (rows: number, cols: number) => {
    if (view) insertGfmTable(view, Math.max(2, rows), cols)
    setShowTableSelector(false)
  }

  return (
    <div className="flex items-center gap-0.5 px-4 py-1.5 border-b border-border bg-background shrink-0 flex-wrap relative select-none no-print">
      <ToolbarButton onClick={() => view && runUndo(view)} active={false} icon={Undo2} title="Undo (Ctrl+Z)" />
      <ToolbarButton onClick={() => view && runRedo(view)} active={false} icon={Redo2} title="Redo (Ctrl+Y)" />
      <div className="w-px h-4 bg-border mx-1" />
      <ToolbarButton onClick={() => view && toggleHeading(view, 1)} active={active.h1} icon={Heading1} title="Heading 1" />
      <ToolbarButton onClick={() => view && toggleHeading(view, 2)} active={active.h2} icon={Heading2} title="Heading 2" />
      <ToolbarButton onClick={() => view && toggleHeading(view, 3)} active={active.h3} icon={Heading3} title="Heading 3" />
      <div className="w-px h-4 bg-border mx-1" />
      <ToolbarButton onClick={() => view && toggleInlineWrap(view, '**')} active={active.bold} icon={Bold} title="Bold (Ctrl+B)" />
      <ToolbarButton onClick={() => view && toggleInlineWrap(view, '*')} active={active.italic} icon={Italic} title="Italic (Ctrl+I)" />
      <ToolbarButton onClick={() => view && toggleInlineWrap(view, '~~')} active={active.strike} icon={Strikethrough} title="Strikethrough" />
      <ToolbarButton onClick={() => view && toggleInlineWrap(view, '~')} active={active.sub} icon={SubscriptIcon} title="Subscript" />
      <ToolbarButton onClick={() => view && toggleInlineWrap(view, '^')} active={active.sup} icon={SuperscriptIcon} title="Superscript" />
      <ToolbarButton onClick={() => view && toggleInlineWrap(view, '`')} active={active.code} icon={Code} title="Inline Code" />
      <div className="w-px h-4 bg-border mx-1" />
      <ToolbarButton onClick={() => view && toggleLinePrefix(view, '- ')} active={active.bulletList} icon={List} title="Bullet List" />
      <ToolbarButton onClick={() => view && toggleLinePrefix(view, '1. ')} active={active.orderedList} icon={ListOrdered} title="Numbered List" />
      <ToolbarButton onClick={() => view && toggleLinePrefix(view, '- [ ] ')} active={active.taskList} icon={CheckSquare} title="Task List" />
      <ToolbarButton onClick={() => view && toggleLinePrefix(view, '> ')} active={active.blockquote} icon={Quote} title="Blockquote" />
      <ToolbarButton onClick={() => view && insertCodeBlock(view)} active={false} icon={Code2} title="Code Block" />
      <div className="w-px h-4 bg-border mx-1" />
      <ToolbarButton onClick={() => onShowLinkDialogChange(true)} active={false} icon={Link} title="Insert Link (Ctrl+K)" />
      <div className="relative">
        <ToolbarButton
          onClick={() => setShowTableSelector((prev) => !prev)}
          active={showTableSelector}
          icon={Table2}
          title="Insert Table"
        />
        {showTableSelector && (
          <TableSelector
            onSelect={handleTableSelect}
            onCancel={() => setShowTableSelector(false)}
          />
        )}
      </div>
      <ToolbarButton onClick={() => view && insertHorizontalRule(view)} active={false} icon={Minus} title="Horizontal Rule" />

      {showLinkDialog && (
        <LinkDialog
          onSubmit={handleLinkSubmit}
          onCancel={() => onShowLinkDialogChange(false)}
        />
      )}
    </div>
  )
}
