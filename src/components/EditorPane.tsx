import { useCallback, useEffect, useRef, useMemo, memo, useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { EditorView, Decoration, keymap } from '@codemirror/view'
import { StateEffect, StateField } from '@codemirror/state'
import { oneDark } from '@codemirror/theme-one-dark'
import { githubLight } from '@uiw/codemirror-theme-github'
import { Copy, Check, WrapText, Sparkles } from 'lucide-react'
import { useTabStore } from '../store/useTabStore'
import type { TabData } from '../store/useTabStore'
import { copyPlainTextToClipboard } from '../lib/richCopy'
import { resolveMarkdownImageSrc, savePastedImage } from '../lib/imageAssets'
import { createLivePreviewExtensions, toggleInlineWrap } from '../lib/livePreview'
import ExternalLinkDialog from './ExternalLinkDialog'
import type { FindHighlightsDetail, FindNavigateDetail, HeadingScrollDetail } from '../types'

interface Props {
  tab: TabData
  resolvedTheme: 'light' | 'dark'
  sourceWrap?: boolean
  fontSize: number
}

let editorSyncBlocked = false
let editorSyncTimer: ReturnType<typeof setTimeout> | null = null

const setFindHighlights = StateEffect.define<{
  matches: Array<{ from: number; to: number }>
  activeIndex: number
}>()

const findHighlightField = StateField.define({
  create() { return Decoration.none },
  update(decos, tr) {
    const mapped = decos.map(tr.changes)
    for (const e of tr.effects) {
      if (e.is(setFindHighlights)) {
        const { matches, activeIndex } = e.value
        return Decoration.set(
          matches.map(({ from, to }, idx) =>
            Decoration.mark({
              class: idx === activeIndex ? 'cm-findMatch cm-findMatchActive' : 'cm-findMatch',
            }).range(from, to)
          ),
          true
        )
      }
    }
    return mapped
  },
  provide: f => EditorView.decorations.from(f),
})

function EditorPane({ tab, resolvedTheme, sourceWrap, fontSize }: Props) {
  const { updateTabContent, updateSettings, settings } = useTabStore()
  const editorLivePreview = settings.editorLivePreview
  const editorRef = useRef<ReactCodeMirrorRef>(null)
  const userTyping = useRef(false)
  const [copied, setCopied] = useState(false)
  const [linkDialogUrl, setLinkDialogUrl] = useState<string | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const handleOpenExternalLink = useCallback(async () => {
    if (!linkDialogUrl) return
    try {
      const { openUrl } = await import('@tauri-apps/plugin-opener')
      await openUrl(linkDialogUrl)
    } catch {
      window.open(linkDialogUrl, '_blank')
    }
    setLinkDialogUrl(null)
  }, [linkDialogUrl])

  const handleCopyMarkdown = useCallback(async () => {
    const ok = await copyPlainTextToClipboard(tab.content)
    if (ok) {
      setCopied(true)
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => setCopied(false), 1800)
    }
  }, [tab.content])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const onChange = useCallback((value: string) => {
    userTyping.current = true
    updateTabContent(tab.id, value)
  }, [tab.id, updateTabContent])

  // Sync external content changes without re-creating editor
  useEffect(() => {
    if (userTyping.current) { userTyping.current = false; return }
    const view = editorRef.current?.view
    if (!view) return
    const currentDoc = view.state.doc.toString()
    if (tab.content === currentDoc) return
    const st = view.scrollDOM.scrollTop
    view.dispatch({
      changes: { from: 0, to: currentDoc.length, insert: tab.content },
    })
    requestAnimationFrame(() => { view.scrollDOM.scrollTop = st })
  }, [tab.content])

  useEffect(() => {
    const handleScrollToHeading = (e: Event) => {
      const event = e as CustomEvent<HeadingScrollDetail>
      const { text, level, occurrence = 0 } = event.detail
      const view = editorRef.current?.view
      if (!view) return

      const doc = view.state.doc
      let inFence = false
      let fenceChar = ''
      let fenceLen = 0
      let matched = 0

      for (let i = 1; i <= doc.lines; i++) {
        const line = doc.line(i)
        const trimmed = line.text.trimStart()

        if (!inFence) {
          const openMatch = /^(`{3,}|~{3,})/.exec(trimmed)
          if (openMatch) {
            inFence = true
            fenceChar = openMatch[1][0]
            fenceLen = openMatch[1].length
            continue
          }
        } else {
          const closeRegex = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`)
          if (closeRegex.test(trimmed)) {
            inFence = false
            fenceChar = ''
            fenceLen = 0
          }
          continue
        }

        const headingMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(line.text)
        if (headingMatch && headingMatch[1].length === level) {
          const headingText = headingMatch[2].replace(/\s+#+\s*$/, '').trim()
          if (headingText === text.trim()) {
            if (matched === occurrence) {
              const coords = view.coordsAtPos(line.from)
              if (coords) {
                const scroller = view.scrollDOM
                const top = coords.top - scroller.getBoundingClientRect().top + scroller.scrollTop - 40
                window.isExternalScrollSync = true
                scroller.scrollTo({ top, behavior: 'smooth' })
                setTimeout(() => { window.isExternalScrollSync = false }, 500)
              }
              break
            }
            matched++
          }
        }
      }
    }

    const handleSyncScroll = (e: Event) => {
      const event = e as CustomEvent<{ source: string; percentage: number }>
      if (event.detail.source === 'editor' || window.isExternalScrollSync || !useTabStore.getState().settings.syncScroll) return
      const view = editorRef.current?.view
      if (view) {
        const scroller = view.scrollDOM
        if (scroller) {
          editorSyncBlocked = true
          if (editorSyncTimer) clearTimeout(editorSyncTimer)
          scroller.scrollTop = event.detail.percentage * (scroller.scrollHeight - scroller.clientHeight)
          editorSyncTimer = setTimeout(() => { editorSyncBlocked = false }, 50)
        }
      }
    }

    const handleFindNavigate = (e: Event) => {
      const event = e as CustomEvent<FindNavigateDetail>
      const view = editorRef.current?.view
      if (view) {
        const { offset, length } = event.detail
        const docLen = view.state.doc.length
        const from = Math.min(offset, docLen)
        const to = Math.min(offset + length, docLen)
        view.dispatch({
          selection: { anchor: from, head: to },
          effects: EditorView.scrollIntoView(from, { y: 'center' }),
        })
      }
    }

    const handleFindHighlights = (e: Event) => {
      const event = e as CustomEvent<FindHighlightsDetail>
      const view = editorRef.current?.view
      if (view) {
        const docLen = view.state.doc.length
        const safeMatches = event.detail.matches
          .filter(m => m.from >= 0 && m.to <= docLen && m.from < m.to)
        view.dispatch({
          effects: setFindHighlights.of({
            matches: safeMatches,
            activeIndex: event.detail.activeIndex,
          }),
        })
      }
    }

    const handleClearFindHighlights = () => {
      const view = editorRef.current?.view
      if (view) {
        view.dispatch({ effects: setFindHighlights.of({ matches: [], activeIndex: -1 }) })
      }
    }

    window.addEventListener('scroll-to-heading', handleScrollToHeading)
    window.addEventListener('sync-scroll', handleSyncScroll)
    window.addEventListener('find-navigate', handleFindNavigate)
    window.addEventListener('find-highlights', handleFindHighlights as EventListener)
    window.addEventListener('find-clear', handleClearFindHighlights)

    return () => {
      window.removeEventListener('scroll-to-heading', handleScrollToHeading)
      window.removeEventListener('sync-scroll', handleSyncScroll)
      window.removeEventListener('find-navigate', handleFindNavigate)
      window.removeEventListener('find-highlights', handleFindHighlights as EventListener)
      window.removeEventListener('find-clear', handleClearFindHighlights)
    }
  }, [])

  // Handle image paste in source editor (saves to ./assets/ or temp-images)
  useEffect(() => {
    const view = editorRef.current?.view
    if (!view) return
    const dom = view.dom
    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items
      if (!items) return
      const imgItem = Array.from(items).find(item => item.type.startsWith('image/'))
      if (!imgItem) return
      const hasHtml = Array.from(items).some(item => item.type === 'text/html')
      if (hasHtml) return
      e.preventDefault()
      e.stopPropagation()
      const file = imgItem.getAsFile()
      if (!file) return
      void savePastedImage(file, tab.filePath).then((imagePath) => {
        const cv = editorRef.current?.view
        if (cv && imagePath) {
          cv.dispatch(cv.state.replaceSelection(`![image](${imagePath})`))
        }
      })
    }
    dom.addEventListener('paste', handlePaste)
    return () => dom.removeEventListener('paste', handlePaste)
  }, [tab.id, tab.filePath])

  const extensions = useMemo(() => [
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    keymap.of([
      ...markdownKeymap,
      { key: 'Mod-b', run: (view) => toggleInlineWrap(view, '**') },
      { key: 'Mod-i', run: (view) => toggleInlineWrap(view, '*') },
    ]),
    findHighlightField,
    ...(editorLivePreview
      ? createLivePreviewExtensions({
          onOpenExternalLink: (url) => setLinkDialogUrl(url),
          resolveImageUrl: (src) => resolveMarkdownImageSrc(src, tab.filePath),
        })
      : sourceWrap
        ? [EditorView.lineWrapping]
        : []),
    EditorView.theme({
      '&': {
        fontSize: `${editorLivePreview ? fontSize + 1 : fontSize}px`
      }
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) {
        let insertedNewline = false
        update.changes.iterChanges((_fromA, _toA, _fromB, _toB, inserted) => {
          if (inserted.toString().includes('\n')) {
            insertedNewline = true
          }
        })
        if (insertedNewline) {
          requestAnimationFrame(() => {
            if (update.view.scrollDOM) {
              update.view.scrollDOM.scrollLeft = 0
            }
          })
        }
      }
    }),
    EditorView.domEventHandlers({
      scroll: (event) => {
        if (editorSyncBlocked) return
        const scroller = event.target as HTMLElement
        const percentage = scroller.scrollTop / (scroller.scrollHeight - scroller.clientHeight || 1)
        window.dispatchEvent(new CustomEvent('sync-scroll', { detail: { source: 'editor', percentage } }))
      }
    }),
  ], [sourceWrap, editorLivePreview, fontSize, tab.filePath])

  return (
    <div className="flex flex-col h-full w-full overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-1 bg-muted/20 border-b border-border shrink-0 select-none no-print">
        <div className="flex items-center gap-2 shrink-0">
          <div className={`w-2 h-2 rounded-full ${editorLivePreview ? 'bg-green-500' : 'bg-primary/50'}`} />
          <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            {editorLivePreview ? 'Live' : 'Source'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={() => updateSettings({ editorLivePreview: !editorLivePreview })}
            className={`px-2 py-1 text-[11px] font-medium rounded-md transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
              editorLivePreview
                ? 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20'
                : 'bg-muted text-muted-foreground border-border hover:bg-muted/80 hover:text-foreground'
            }`}
            title={editorLivePreview ? 'Switch to raw Markdown source' : 'Enable inline Live Preview'}
          >
            <Sparkles size={12} />
            Live
          </button>
          {!editorLivePreview && (
            <button
              onClick={() => updateSettings({ sourceWrap: !sourceWrap })}
              className={`px-2 py-1 text-[11px] font-medium rounded-md transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                sourceWrap
                  ? 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20'
                  : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
              }`}
              title={sourceWrap ? 'Disable Word Wrap' : 'Enable Word Wrap'}
            >
              <WrapText size={12} />
              Wrap
            </button>
          )}
          <button
            onClick={handleCopyMarkdown}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
              copied
                ? 'bg-green-500/10 text-green-600 dark:text-green-400 border-green-500/30'
                : 'bg-muted text-muted-foreground border-border hover:bg-muted/80 hover:text-foreground'
            }`}
            title="Copy raw Markdown to clipboard"
          >
            {copied ? <Check size={12} /> : <Copy size={12} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
      </div>

      <div className={`flex-1 overflow-auto editor-container ${editorLivePreview ? 'cm-live-preview-host' : ''}`}>
        <CodeMirror
          ref={editorRef}
          value={tab.content}
          height="100%"
          extensions={extensions}
          onChange={onChange}
          theme={resolvedTheme === 'dark' ? oneDark : githubLight}
          className={`h-full ${editorLivePreview ? 'cm-live-preview cm-live-preview-inline' : 'font-mono'}`}
          basicSetup={{
            lineNumbers: !editorLivePreview,
            foldGutter: !editorLivePreview,
            highlightActiveLine: !editorLivePreview,
            bracketMatching: true,
            searchKeymap: false,
          }}
        />
      </div>

      {linkDialogUrl && (
        <ExternalLinkDialog
          url={linkDialogUrl}
          onConfirm={handleOpenExternalLink}
          onCancel={() => setLinkDialogUrl(null)}
        />
      )}
    </div>
  )
}

export default memo(EditorPane, (prev, next) =>
  prev.tab.content === next.tab.content &&
  prev.tab.id === next.tab.id &&
  prev.tab.filePath === next.tab.filePath &&
  prev.resolvedTheme === next.resolvedTheme &&
  prev.sourceWrap === next.sourceWrap &&
  prev.fontSize === next.fontSize
)
