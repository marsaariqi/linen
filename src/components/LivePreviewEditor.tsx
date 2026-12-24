import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import CodeMirror from '@uiw/react-codemirror'
import type { ReactCodeMirrorRef } from '@uiw/react-codemirror'
import { markdown, markdownLanguage, markdownKeymap } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { EditorView, Decoration, keymap } from '@codemirror/view'
import { StateEffect, StateField } from '@codemirror/state'
import { oneDark } from '@codemirror/theme-one-dark'
import { githubLight } from '@uiw/codemirror-theme-github'
import { createLivePreviewExtensions } from '../lib/livePreview'
import { resolveMarkdownImageSrc, savePastedImage } from '../lib/imageAssets'
import { extractCursorStats } from '../lib/editorStats'
import { useTabStore } from '../store/useTabStore'
import LiveFormattingToolbar from './LiveFormattingToolbar'
import type { FindHighlightsDetail, FindNavigateDetail, HeadingScrollDetail } from '../types'

interface Props {
  content: string
  tabId: string
  filePath: string | null
  resolvedTheme: 'light' | 'dark'
  fontSize: number
  onContentChange: (markdown: string) => void
  onOpenExternalLink: (url: string) => void
}

const setLiveFindHighlights = StateEffect.define<{
  matches: Array<{ from: number; to: number }>
  activeIndex: number
}>()

const liveFindHighlightField = StateField.define({
  create() { return Decoration.none },
  update(decos, tr) {
    const mapped = decos.map(tr.changes)
    for (const e of tr.effects) {
      if (e.is(setLiveFindHighlights)) {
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

let liveSyncBlocked = false
let liveSyncTimer: ReturnType<typeof setTimeout> | null = null

export default function LivePreviewEditor({
  content,
  tabId,
  filePath,
  resolvedTheme,
  fontSize,
  onContentChange,
  onOpenExternalLink,
}: Props) {
  const editorRef = useRef<ReactCodeMirrorRef>(null)
  const [editorView, setEditorView] = useState<EditorView | null>(null)
  const [selectionTick, setSelectionTick] = useState(0)
  const [showLinkDialog, setShowLinkDialog] = useState(false)
  const userTyping = useRef(false)
  const lastEditTime = useRef(0)

  const isDark = resolvedTheme === 'dark'

  const handleChange = useCallback((value: string) => {
    userTyping.current = true
    lastEditTime.current = Date.now()
    onContentChange(value)
  }, [onContentChange])

  // Sync external edits (e.g., from Source pane in Split mode) cleanly without losing scroll
  useEffect(() => {
    if (userTyping.current) {
      userTyping.current = false
      return
    }
    const view = editorRef.current?.view
    if (!view) return
    const currentDoc = view.state.doc.toString()
    if (content === currentDoc) return
    const st = view.scrollDOM.scrollTop
    liveSyncBlocked = true
    if (liveSyncTimer) clearTimeout(liveSyncTimer)
    view.dispatch({
      changes: { from: 0, to: currentDoc.length, insert: content },
    })
    requestAnimationFrame(() => {
      view.scrollDOM.scrollTop = st
      liveSyncTimer = setTimeout(() => { liveSyncBlocked = false }, 120)
    })
  }, [content])

  // Handle clipboard image paste (saves to ./assets/ or temp-images)
  useEffect(() => {
    if (!editorView) return
    const dom = editorView.dom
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
      void savePastedImage(file, filePath).then((imagePath) => {
        const cv = editorRef.current?.view
        if (cv && imagePath) {
          cv.dispatch(cv.state.replaceSelection(`![image](${imagePath})`))
        }
      })
    }
    dom.addEventListener('paste', handlePaste)
    return () => dom.removeEventListener('paste', handlePaste)
  }, [editorView, tabId, filePath])

  // Heading scroll, sync scroll, and CodeMirror-native find highlights
  useEffect(() => {
    const recentlyEdited = () => Date.now() - lastEditTime.current < 250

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
                const top = coords.top - scroller.getBoundingClientRect().top + scroller.scrollTop - 32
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
      if (event.detail.source === 'preview' || window.isExternalScrollSync || recentlyEdited() || !useTabStore.getState().settings.syncScroll) return
      const view = editorRef.current?.view
      if (view) {
        const scroller = view.scrollDOM
        liveSyncBlocked = true
        if (liveSyncTimer) clearTimeout(liveSyncTimer)
        scroller.scrollTop = event.detail.percentage * (scroller.scrollHeight - scroller.clientHeight)
        liveSyncTimer = setTimeout(() => { liveSyncBlocked = false }, 50)
      }
    }

    const handleFindNavigate = (e: Event) => {
      const event = e as CustomEvent<FindNavigateDetail>
      const view = editorRef.current?.view
      if (!view) return
      const docLen = view.state.doc.length
      const from = Math.min(event.detail.offset, docLen)
      const to = Math.min(event.detail.offset + event.detail.length, docLen)
      view.dispatch({
        selection: { anchor: from, head: to },
        effects: EditorView.scrollIntoView(from, { y: 'center' }),
      })
    }

    const handleFindHighlights = (e: Event) => {
      const event = e as CustomEvent<FindHighlightsDetail>
      const view = editorRef.current?.view
      if (!view) return
      const docLen = view.state.doc.length
      const safeMatches = event.detail.matches.filter(m => m.from >= 0 && m.to <= docLen && m.from < m.to)
      view.dispatch({
        effects: setLiveFindHighlights.of({
          matches: safeMatches,
          activeIndex: event.detail.activeIndex,
        }),
      })
    }

    const handleFindClear = () => {
      const view = editorRef.current?.view
      if (view) {
        view.dispatch({ effects: setLiveFindHighlights.of({ matches: [], activeIndex: -1 }) })
      }
    }

    window.addEventListener('scroll-to-heading', handleScrollToHeading)
    window.addEventListener('sync-scroll', handleSyncScroll)
    window.addEventListener('find-navigate', handleFindNavigate)
    window.addEventListener('find-highlights', handleFindHighlights as EventListener)
    window.addEventListener('find-clear', handleFindClear)

    return () => {
      window.removeEventListener('scroll-to-heading', handleScrollToHeading)
      window.removeEventListener('sync-scroll', handleSyncScroll)
      window.removeEventListener('find-navigate', handleFindNavigate)
      window.removeEventListener('find-highlights', handleFindHighlights as EventListener)
      window.removeEventListener('find-clear', handleFindClear)
    }
  }, [])

  const extensions = useMemo(() => [
    markdown({ base: markdownLanguage, codeLanguages: languages }),
    keymap.of(markdownKeymap),
    liveFindHighlightField,
    ...createLivePreviewExtensions({
      onOpenExternalLink,
      resolveImageUrl: (src) => resolveMarkdownImageSrc(src, filePath),
      onOpenLinkDialog: () => setShowLinkDialog(true),
    }),
    EditorView.theme({
      '&': {
        fontSize: `${fontSize + 2}px`,
      },
    }),
    EditorView.updateListener.of((update) => {
      if (update.selectionSet || update.docChanged) {
        setSelectionTick((n) => n + 1)
        useTabStore.getState().setCursorStats(extractCursorStats(update.state))
      }
    }),
    EditorView.domEventHandlers({
      scroll: (event) => {
        if (liveSyncBlocked || window.isExternalScrollSync || !useTabStore.getState().settings.syncScroll) return
        const scroller = event.target as HTMLElement
        const percentage = scroller.scrollTop / (scroller.scrollHeight - scroller.clientHeight || 1)
        window.dispatchEvent(new CustomEvent('sync-scroll', { detail: { source: 'preview', percentage } }))
      },
    }),
  ], [fontSize, onOpenExternalLink, filePath])

  useEffect(() => {
    return () => {
      useTabStore.getState().setCursorStats(null)
    }
  }, [])

  return (
    <div className="flex-1 min-h-0 w-full flex flex-col overflow-hidden">
      <LiveFormattingToolbar
        view={editorView}
        selectionTick={selectionTick}
        showLinkDialog={showLinkDialog}
        onShowLinkDialogChange={setShowLinkDialog}
      />
      <div className="flex-1 min-h-0 overflow-hidden cm-live-preview-host">
        <CodeMirror
          ref={editorRef}
          value={content}
          height="100%"
          extensions={extensions}
          onChange={handleChange}
          onCreateEditor={(view) => setEditorView(view)}
          theme={isDark ? oneDark : githubLight}
          className="h-full cm-live-preview"
          basicSetup={{
            lineNumbers: false,
            foldGutter: false,
            highlightActiveLine: false,
            highlightActiveLineGutter: false,
            bracketMatching: true,
            searchKeymap: false,
          }}
        />
      </div>
    </div>
  )
}
