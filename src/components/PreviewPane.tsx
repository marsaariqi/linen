import { useEffect, useRef, useState, useCallback } from 'react'
import { useTabStore } from '../store/useTabStore'
import {
  escapeHtml,
  renderMarkdownToSanitizedHtml,
  renderPeleDiagram,
  toggleMarkdownTaskCheckbox,
} from '../lib/markdown'
import {
  copyPlainTextToClipboard,
  copyRichElementToClipboard,
} from '../lib/richCopy'
import { resolveMarkdownImageSrc } from '../lib/imageAssets'
import { suggestSaveFileName } from '../lib/tabTitle'
import type { CopyFormattedDetail, FindHighlightsDetail, FindNavigateDetail, HeadingScrollDetail } from '../types'
import { Lock, Unlock, FileDown, FileCode, Printer, Link as LinkIcon, Unlink, Copy, Check, ChevronDown } from 'lucide-react'
import LivePreviewEditor from './LivePreviewEditor'
import ExternalLinkDialog from './ExternalLinkDialog'
import { save } from '@tauri-apps/plugin-dialog'
import { writeTextFile } from '@tauri-apps/plugin-fs'
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener'

interface Props {
  content: string
  tabId: string
  resolvedTheme: 'light' | 'dark'
  fontSize: number
}

let previewSyncBlocked = false
let previewSyncTimer: ReturnType<typeof setTimeout> | null = null

const PREVIEW_DEBOUNCE_MS = 120

const COPY_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>`
const CHECK_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>`

export default function PreviewPane({ content, tabId, resolvedTheme, fontSize }: Props) {
  const viewRef = useRef<HTMLDivElement>(null)
  const scrollContainerRef = useRef<HTMLDivElement>(null)
  const { updateTabContent, setPreviewEditMode, tabs, settings, updateSettings } = useTabStore()
  const [isEditable, setIsEditable] = useState(false)
  const [linkDialogUrl, setLinkDialogUrl] = useState<string | null>(null)
  const [exportSuccessPath, setExportSuccessPath] = useState<string | null>(null)
  const [copiedRich, setCopiedRich] = useState(false)
  const [isCopyingRich, setIsCopyingRich] = useState(false)
  const [exportMenuPos, setExportMenuPos] = useState<{ top: number; left: number } | null>(null)
  const exportBtnRef = useRef<HTMLButtonElement>(null)
  const exportMenuRef = useRef<HTMLDivElement>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const preserveScrollTopRef = useRef<number | null>(null)
  const previewScrollLockUntilRef = useRef(0)
  const latestContentRef = useRef(content)
  useEffect(() => {
    latestContentRef.current = content
  }, [content])
  const lastRenderContextRef = useRef<{ tabId: string; isEditable: boolean }>({
    tabId: '',
    isEditable: false,
  })

  const currentTab = tabs.find(t => t.id === tabId)
  const currentFilePath = currentTab?.filePath ?? null
  const defaultFileName = currentTab
    ? (currentTab.filePath ? currentTab.title : suggestSaveFileName(currentTab)).replace(/\.[^/.]+$/, '')
    : 'export'

  const toggleEditMode = useCallback(() => {
    setIsEditable(prev => !prev)
  }, [])

  const handleCopyFormatted = useCallback(async () => {
    if (!viewRef.current || isCopyingRich) return
    setIsCopyingRich(true)
    try {
      const ok = await copyRichElementToClipboard(viewRef.current, {
        tableStyle: settings.copyTableStyle,
      })
      if (ok) {
        setCopiedRich(true)
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
        copyTimerRef.current = setTimeout(() => setCopiedRich(false), 1800)
      }
    } finally {
      setIsCopyingRich(false)
    }
  }, [isCopyingRich, settings.copyTableStyle])

  const toggleExportMenu = useCallback(() => {
    if (exportMenuPos) {
      setExportMenuPos(null)
      return
    }
    const rect = exportBtnRef.current?.getBoundingClientRect()
    if (!rect) return
    const menuWidth = 172
    const left = Math.min(rect.left, window.innerWidth - menuWidth - 12)
    setExportMenuPos({ top: rect.bottom + 6, left: Math.max(8, left) })
  }, [exportMenuPos])

  useEffect(() => {
    if (!exportMenuPos) return
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(target) &&
        exportBtnRef.current &&
        !exportBtnRef.current.contains(target)
      ) {
        setExportMenuPos(null)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportMenuPos(null)
    }
    document.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [exportMenuPos])

  useEffect(() => {
    const onCopyFormattedEvent = (e: Event) => {
      if (isEditable || !viewRef.current) return
      const event = e as CustomEvent<CopyFormattedDetail>
      event.detail.handled = true
      void handleCopyFormatted()
    }
    window.addEventListener('copy-formatted-preview', onCopyFormattedEvent)
    return () => window.removeEventListener('copy-formatted-preview', onCopyFormattedEvent)
  }, [isEditable, handleCopyFormatted])

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current)
    }
  }, [])

  const getCleanedHTML = () => {
    if (!viewRef.current) return ''
    const clone = viewRef.current.cloneNode(true) as HTMLElement
    clone.querySelectorAll('.katex-mathml, .linen-ui-only, [data-copy-ignore="true"]').forEach(el => el.remove())
    clone.querySelectorAll('span.find-match-highlight').forEach(el => {
      el.replaceWith(document.createTextNode(el.textContent || ''))
    })
    let htmlStr = clone.innerHTML

    htmlStr = htmlStr.replace(/var\(--background\)/g, '#ffffff')
    htmlStr = htmlStr.replace(/var\(--foreground\)/g, '#000000')
    htmlStr = htmlStr.replace(/var\(--card\)/g, '#ffffff')
    htmlStr = htmlStr.replace(/var\(--card-foreground\)/g, '#000000')
    htmlStr = htmlStr.replace(/var\(--popover\)/g, '#ffffff')
    htmlStr = htmlStr.replace(/var\(--popover-foreground\)/g, '#000000')
    htmlStr = htmlStr.replace(/var\(--primary\)/g, '#000000')
    htmlStr = htmlStr.replace(/var\(--primary-foreground\)/g, '#ffffff')
    htmlStr = htmlStr.replace(/var\(--secondary\)/g, '#f4f4f4')
    htmlStr = htmlStr.replace(/var\(--secondary-foreground\)/g, '#000000')
    htmlStr = htmlStr.replace(/var\(--muted\)/g, '#f4f4f4')
    htmlStr = htmlStr.replace(/var\(--muted-foreground\)/g, '#666666')
    htmlStr = htmlStr.replace(/var\(--accent\)/g, '#f4f4f4')
    htmlStr = htmlStr.replace(/var\(--accent-foreground\)/g, '#000000')
    htmlStr = htmlStr.replace(/var\(--destructive\)/g, '#ff0000')
    htmlStr = htmlStr.replace(/var\(--border\)/g, '#dddddd')
    htmlStr = htmlStr.replace(/oklab\([^)]+\)/g, '#ffffff').replace(/oklch\([^)]+\)/g, '#ffffff')

    return htmlStr
  }

  const handleExportPDF = () => {
    try {
      window.print()
    } catch (err) {
      console.error('Print failed', err)
    }
  }

  const handleExportHTML = async () => {
    try {
      const filePath = await save({
        filters: [{ name: 'HTML', extensions: ['html'] }],
        defaultPath: `${defaultFileName}.html`
      })
      if (filePath && viewRef.current) {
        const cleanHtml = getCleanedHTML()
        const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(defaultFileName)}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.45/dist/katex.min.css" crossorigin="anonymous">
<style>
  :root {
    --pele-bg: #ffffff;
    --pele-fg: #1f2328;
    --pele-muted: #57606a;
    --pele-line: #4b5563;
    --pele-surface: #f6f8fa;
    --pele-surface-alt: #eaeef2;
    --pele-border: #d0d7de;
    --pele-accent: #0969da;
    --pele-radius: 6px;
  }
  body { font-family: system-ui, -apple-system, sans-serif; line-height: 1.65; max-width: 900px; margin: 0 auto; padding: 2rem; color: #24292e; background: #fff; }
  pre { background: #f6f8fa; padding: 1rem; border-radius: 8px; overflow-x: auto; border: 1px solid #e1e4e8; }
  code { font-family: ui-monospace, monospace; background: rgba(175,184,193,0.2); padding: 0.2rem 0.4rem; border-radius: 4px; }
  pre code { background: transparent; padding: 0; }
  blockquote { border-left: 4px solid #dfe2e5; margin-left: 0; padding-left: 1rem; color: #666; }
  table { border-collapse: collapse; width: 100%; margin-bottom: 1rem; }
  th, td { border: 1px solid #ddd; padding: 0.5rem; text-align: left; }
  th { background-color: #f9f9f9; }
  img { max-width: 100%; height: auto; border-radius: 4px; }
  .pele-diagram { text-align: center; margin: 1.5rem 0; padding: 1rem; border: 1px solid #e1e4e8; border-radius: 10px; background: #fafbfc; overflow-x: auto; }
  .pele-diagram svg { max-width: 100%; height: auto; }
  h1, h2, h3 { border-bottom: 1px solid #eee; padding-bottom: 0.3rem; }
  .hljs-comment, .hljs-quote { color: #6a737d; font-style: italic; }
  .hljs-keyword, .hljs-selector-tag { color: #d73a49; }
  .hljs-string, .hljs-doctag { color: #032f62; }
  .hljs-title, .hljs-section, .hljs-name { color: #6f42c1; }
  .hljs-variable, .hljs-template-variable { color: #e36209; }
  .hljs-type, .hljs-built_in, .hljs-bullet, .hljs-number, .hljs-symbol, .hljs-attr, .hljs-attribute { color: #005cc5; }
</style>
</head>
<body>
${cleanHtml}
</body>
</html>`
        await writeTextFile(filePath, html)
        setExportSuccessPath(filePath)
      }
    } catch (err) {
      console.error('Export to HTML failed', err)
    }
  }

  const handleOpenExportFolder = async () => {
    if (exportSuccessPath) {
      try {
        await revealItemInDir(exportSuccessPath)
      } catch (err) {
        console.error('Failed to open export folder', err)
      }
    }
    setExportSuccessPath(null)
  }

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault()
        toggleEditMode()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [toggleEditMode])

  // Sync edit mode to store (for find bar replace button visibility)
  useEffect(() => {
    setPreviewEditMode(isEditable)
  }, [isEditable, setPreviewEditMode])

  // Debounced, race-safe Markdown + synchronous Pele diagram rendering
  useEffect(() => {
    if (isEditable || !viewRef.current) return

    let cancelled = false
    const immediate =
      lastRenderContextRef.current.tabId !== tabId ||
      lastRenderContextRef.current.isEditable !== isEditable ||
      preserveScrollTopRef.current !== null
    lastRenderContextRef.current = { tabId, isEditable }

    const renderPreview = async () => {
      try {
        const sanitizedContent = await renderMarkdownToSanitizedHtml(content)
        if (cancelled || !viewRef.current) return

        viewRef.current.innerHTML = sanitizedContent

        // Resolve local relative/absolute image paths via Tauri asset protocol
        viewRef.current.querySelectorAll('img').forEach((img) => {
          const rawSrc = img.getAttribute('src')
          if (!rawSrc) return
          const resolved = resolveMarkdownImageSrc(rawSrc, currentFilePath)
          if (resolved !== rawSrc) {
            img.setAttribute('src', resolved)
          }
        })

        // Synchronously render all Mermaid diagrams using obsidianmd/pele
        const mermaidCodes = viewRef.current.querySelectorAll('code.language-mermaid')
        mermaidCodes.forEach((el, idx) => {
          const code = el.textContent || ''
          const parent = el.parentElement
          if (!parent || parent.tagName !== 'PRE') return

          const wrapper = document.createElement('div')
          wrapper.className = 'pele-diagram flex justify-center my-6 overflow-x-auto bg-muted/30 rounded-xl p-6 border border-border shadow-sm'

          const res = renderPeleDiagram(code, `pele-${tabId.slice(0, 8)}-${idx}`)
          if (res.ok) {
            wrapper.innerHTML = res.svg
          } else {
            wrapper.innerHTML = `<div class="w-full text-destructive bg-destructive/5 p-4 rounded-lg border border-destructive/20 text-xs font-mono whitespace-pre-wrap"><div class="font-semibold mb-1">Diagram render error</div><div>${escapeHtml(res.error)}</div></div>`
          }
          parent.replaceWith(wrapper)
        })

        // Make rendered GFM task list checkboxes interactive
        const checkboxes = viewRef.current.querySelectorAll<HTMLInputElement>('li input[type="checkbox"]')
        checkboxes.forEach((cb, idx) => {
          cb.disabled = false
          cb.classList.add('preview-task-checkbox')
          cb.setAttribute('data-task-index', String(idx))
          cb.addEventListener('change', () => {
            const nextMarkdown = toggleMarkdownTaskCheckbox(latestContentRef.current, idx, cb.checked)
            if (nextMarkdown !== latestContentRef.current) {
              if (scrollContainerRef.current) {
                preserveScrollTopRef.current = scrollContainerRef.current.scrollTop
              }
              previewScrollLockUntilRef.current = Date.now() + 650
              latestContentRef.current = nextMarkdown
              updateTabContent(tabId, nextMarkdown)
            }
          })
        })

        // Inject language badge + hover Copy button into non-diagram code blocks
        const preBlocks = viewRef.current.querySelectorAll('pre')
        preBlocks.forEach((pre) => {
          const codeEl = pre.querySelector('code')
          if (!codeEl) return

          const actions = document.createElement('div')
          actions.className = 'code-block-actions linen-ui-only'
          actions.setAttribute('data-copy-ignore', 'true')

          const btn = document.createElement('button')
          btn.type = 'button'
          btn.className = 'code-copy-btn'
          btn.setAttribute('title', 'Copy code')
          btn.innerHTML = `${COPY_ICON_SVG}<span>Copy</span>`
          btn.addEventListener('click', async (ev) => {
            ev.preventDefault()
            ev.stopPropagation()
            const ok = await copyPlainTextToClipboard(codeEl.textContent || '')
            if (ok) {
              btn.setAttribute('data-copied', 'true')
              btn.innerHTML = `${CHECK_ICON_SVG}<span>Copied</span>`
              setTimeout(() => {
                btn.removeAttribute('data-copied')
                btn.innerHTML = `${COPY_ICON_SVG}<span>Copy</span>`
              }, 1600)
            }
          })
          actions.appendChild(btn)

          const rawLang = (pre.getAttribute('data-lang') || '').trim().toLowerCase()
          if (rawLang && rawLang !== 'txt' && rawLang !== 'plaintext') {
            const badge = document.createElement('span')
            badge.className = 'code-lang-badge'
            badge.textContent = rawLang
            actions.appendChild(badge)
          }

          pre.appendChild(actions)
        })

        // Keep Preview viewport pinned in place after interactive Preview edits (e.g. checkbox toggle)
        if (preserveScrollTopRef.current !== null && scrollContainerRef.current) {
          const targetTop = preserveScrollTopRef.current
          preserveScrollTopRef.current = null
          previewScrollLockUntilRef.current = Date.now() + 400
          scrollContainerRef.current.scrollTop = targetTop
          requestAnimationFrame(() => {
            if (scrollContainerRef.current) {
              scrollContainerRef.current.scrollTop = targetTop
            }
          })
        }
      } catch (err) {
        console.error('Markdown parse error', err)
      }
    }

    if (immediate) {
      void renderPreview()
      return () => { cancelled = true }
    }

    const timer = setTimeout(() => { void renderPreview() }, PREVIEW_DEBOUNCE_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [content, tabId, isEditable, currentFilePath, updateTabContent])

  // Handle anchor clicks (footnotes, headers, external links)
  useEffect(() => {
    const container = scrollContainerRef.current
    if (!container) return

    const onClick = async (e: MouseEvent) => {
      const target = e.target as HTMLElement
      const anchor = target.closest('a')
      if (!anchor) return

      const href = anchor.getAttribute('href') || ''

      if (href.startsWith('http://') || href.startsWith('https://')) {
        e.preventDefault()
        e.stopPropagation()
        setLinkDialogUrl(href)
        return
      }

      if (href.startsWith('#')) {
        e.preventDefault()
        e.stopPropagation()

        const id = decodeURIComponent(href.slice(1))

        let element = viewRef.current?.querySelector(`[id="${CSS.escape(id)}"]`) as HTMLElement | null
        if (!element) {
          element = viewRef.current?.querySelector(`a[name="${CSS.escape(id)}"]`) as HTMLElement | null
        }

        if (element && scrollContainerRef.current && viewRef.current) {
          const scroller = scrollContainerRef.current
          const body = viewRef.current
          const targetRect = element.getBoundingClientRect()
          const contentRect = body.getBoundingClientRect()
          const relativeTop = targetRect.top - contentRect.top

          scroller.scrollTo({
            top: relativeTop - 20,
            behavior: 'smooth'
          })

          element.focus({ preventScroll: true })
        }
      }
    }

    container.addEventListener('click', onClick, true)
    return () => container.removeEventListener('click', onClick, true)
  }, [content, isEditable])

  useEffect(() => {
    const clearPreviewHighlights = (body: HTMLElement) => {
      body.querySelectorAll('span.find-match-highlight').forEach(el => {
        el.replaceWith(document.createTextNode(el.textContent || ''))
      })
      body.normalize()
    }

    const highlightPreviewMatches = (
      body: HTMLElement,
      query: string,
      matchCase: boolean,
      matchWholeWord: boolean,
      activeIndex: number,
    ): HTMLElement | null => {
      clearPreviewHighlights(body)
      if (!query) return null

      const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const pattern = matchWholeWord ? `\\b${escaped}\\b` : escaped
      const regex = new RegExp(pattern, matchCase ? 'g' : 'gi')

      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT)
      const nodes: Text[] = []
      let node: Text | null
      while ((node = walker.nextNode() as Text | null)) {
        if (node.parentElement?.closest('[data-copy-ignore="true"], .pele-diagram')) continue
        nodes.push(node)
      }

      const matchesPerNode: Array<{ node: Text; ranges: Array<{ start: number; end: number; occ: number }> }> = []
      let globalOcc = 0
      for (const n of nodes) {
        const text = n.textContent || ''
        regex.lastIndex = 0
        const ranges: Array<{ start: number; end: number; occ: number }> = []
        let m: RegExpExecArray | null
        while ((m = regex.exec(text)) !== null) {
          ranges.push({ start: m.index, end: m.index + m[0].length, occ: globalOcc++ })
          if (m.index === regex.lastIndex) regex.lastIndex++
        }
        if (ranges.length > 0) matchesPerNode.push({ node: n, ranges })
      }

      let activeSpan: HTMLElement | null = null
      for (const { node: n, ranges } of matchesPerNode) {
        for (let i = ranges.length - 1; i >= 0; i--) {
          const { start, end, occ } = ranges[i]
          const parent = n.parentNode
          if (!parent) continue
          void n.splitText(end)
          const matchNode = n.splitText(start)
          const span = document.createElement('span')
          const isActive = occ === activeIndex
          span.className = isActive ? 'find-match-highlight find-match-active' : 'find-match-highlight'
          span.textContent = matchNode.textContent
          parent.replaceChild(span, matchNode)
          if (isActive) activeSpan = span
        }
      }
      return activeSpan
    }

    const handleScrollToHeading = (e: Event) => {
      if (isEditable) return
      const event = e as CustomEvent<HeadingScrollDetail>
      const { text, level, occurrence = 0 } = event.detail
      const container = viewRef.current
      const scroller = scrollContainerRef.current

      if (container && scroller) {
        const tag = `H${level}`
        const headings = Array.from(container.querySelectorAll(tag))
        const matching = headings.filter(h => h.textContent?.trim() === text.trim())
        const target = matching[occurrence] ?? matching[0]

        if (target) {
          window.isExternalScrollSync = true

          const targetRect = target.getBoundingClientRect()
          const containerRect = scroller.getBoundingClientRect()
          const relativeTop = targetRect.top - containerRect.top + scroller.scrollTop

          scroller.scrollTo({
            top: relativeTop - 20,
            behavior: 'smooth'
          })

          setTimeout(() => { window.isExternalScrollSync = false }, 500)
        }
      }
    }

    const handleSyncScroll = (e: Event) => {
      const event = e as CustomEvent<{ source: string; percentage: number }>
      if (
        event.detail.source === 'preview' ||
        window.isExternalScrollSync ||
        Date.now() < previewScrollLockUntilRef.current ||
        !useTabStore.getState().settings.syncScroll
      ) {
        return
      }
      const scroller = scrollContainerRef.current
      if (scroller) {
        previewSyncBlocked = true
        if (previewSyncTimer) clearTimeout(previewSyncTimer)
        scroller.scrollTop = event.detail.percentage * (scroller.scrollHeight - scroller.clientHeight)
        previewSyncTimer = setTimeout(() => { previewSyncBlocked = false }, 50)
      }
    }

    const handleFindNavigate = (e: Event) => {
      const event = e as CustomEvent<FindNavigateDetail>
      if (isEditable || !viewRef.current) return
      const { query, matchCase, matchWholeWord, occurrence } = event.detail
      const activeSpan = highlightPreviewMatches(viewRef.current, query, matchCase, matchWholeWord, occurrence ?? 0)
      activeSpan?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }

    const handleFindHighlights = (e: Event) => {
      const event = e as CustomEvent<FindHighlightsDetail>
      if (isEditable || !viewRef.current) return
      const { query, matchCase, matchWholeWord, activeIndex, matches } = event.detail
      if (matches.length === 0) {
        clearPreviewHighlights(viewRef.current)
        return
      }
      highlightPreviewMatches(viewRef.current, query, matchCase, matchWholeWord, activeIndex)
    }

    const handleFindClear = () => {
      if (viewRef.current) {
        clearPreviewHighlights(viewRef.current)
      }
      window.getSelection()?.removeAllRanges()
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
  }, [isEditable])

  const onScroll = () => {
    if (previewSyncBlocked || window.isExternalScrollSync || Date.now() < previewScrollLockUntilRef.current) return
    const scroller = scrollContainerRef.current
    if (scroller) {
      const percentage = scroller.scrollTop / (scroller.scrollHeight - scroller.clientHeight || 1)
      window.dispatchEvent(new CustomEvent('sync-scroll', { detail: { source: 'preview', percentage } }))
    }
  }

  const handleLivePreviewChange = useCallback((md: string) => {
    updateTabContent(tabId, md)
  }, [tabId, updateTabContent])

  const handleRequestExternalLink = useCallback((url: string) => {
    setLinkDialogUrl(url)
  }, [])

  const handleOpenLink = async () => {
    if (!linkDialogUrl) return
    try {
      await openUrl(linkDialogUrl)
    } catch {
      window.open(linkDialogUrl, '_blank')
    }
    setLinkDialogUrl(null)
  }

  return (
    <div id="preview-pane-root" className="h-full w-full flex flex-col">
      <div className="preview-pane-toolbar flex items-center gap-3 px-3 py-1 bg-muted/20 border-b border-border shrink-0 select-none sticky top-0 z-10">
        <div className="flex items-center gap-2 shrink-0">
          <div className={`w-2 h-2 rounded-full ${isEditable ? 'bg-success' : 'bg-muted-foreground/40'}`} />
          <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
            {isEditable ? 'Live Edit' : 'Preview'}
          </span>
        </div>

        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto no-scrollbar whitespace-nowrap scroll-smooth py-0.5">
          {settings.viewMode === 'split' && (
            <>
              <button
                onClick={() => updateSettings({ syncScroll: !settings.syncScroll })}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                  settings.syncScroll
                    ? 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20'
                    : 'bg-muted text-muted-foreground border-border hover:bg-muted/80'
                }`}
                title={settings.syncScroll ? 'Disable Sync Scroll' : 'Enable Sync Scroll'}
              >
                {settings.syncScroll ? <LinkIcon size={12} /> : <Unlink size={12} />}
                Sync Scroll
              </button>
              <div className="w-px h-4 bg-border mx-1 shrink-0" />
            </>
          )}
          {!isEditable && (
            <>
              <button
                onClick={handleCopyFormatted}
                disabled={isCopyingRich}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer disabled:opacity-60 ${
                  copiedRich
                    ? 'bg-success/12 text-success border-success/30'
                    : 'bg-muted text-muted-foreground border-border hover:bg-muted/80 hover:text-foreground'
                }`}
                title="Copy formatted content for Feishu, Lark, Docs (Ctrl+Shift+C)"
              >
                {copiedRich ? <Check size={12} /> : <Copy size={12} />}
                {copiedRich ? 'Copied' : isCopyingRich ? 'Copying...' : 'Copy'}
              </button>
              <button
                ref={exportBtnRef}
                onClick={toggleExportMenu}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
                  exportMenuPos
                    ? 'bg-primary/10 text-primary border-primary/20'
                    : 'bg-muted text-muted-foreground border-border hover:bg-muted/80 hover:text-foreground'
                }`}
                title="Export document"
              >
                <FileDown size={12} />
                Export
                <ChevronDown size={11} className={`transition-transform ${exportMenuPos ? 'rotate-180' : ''}`} />
              </button>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 ml-auto">
          <span className="text-[10px] text-muted-foreground/50 hidden sm:inline">Ctrl+E</span>
          <button
            onClick={toggleEditMode}
            className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-all flex items-center gap-1.5 border shrink-0 cursor-pointer ${
              isEditable
                ? 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20'
                : 'bg-muted text-muted-foreground border-border hover:bg-muted/80 hover:text-foreground'
            }`}
            title={isEditable ? 'Lock preview (Ctrl+E)' : 'Unlock Live Preview editor (Ctrl+E)'}
          >
            {isEditable ? <Unlock size={12} /> : <Lock size={12} />}
            {isEditable ? 'Lock' : 'Edit'}
          </button>
        </div>
      </div>
      {isEditable ? (
        <LivePreviewEditor
          content={content}
          tabId={tabId}
          filePath={currentFilePath}
          resolvedTheme={resolvedTheme}
          fontSize={fontSize}
          onContentChange={handleLivePreviewChange}
          onOpenExternalLink={handleRequestExternalLink}
        />
      ) : (
        <div id="preview-scroll-container" className="h-full w-full overflow-y-auto flex-1" ref={scrollContainerRef} onScroll={onScroll}>
          <div
            ref={viewRef}
            className="prose dark:prose-invert cat:prose-invert max-w-none p-8 md:p-12 pb-40 markdown-body mx-auto"
            style={{ fontSize: `${fontSize + 2}px` }}
          />
        </div>
      )}
      {exportMenuPos && (
        <div
          ref={exportMenuRef}
          className="fixed z-[120] min-w-[172px] bg-popover text-popover-foreground border border-border rounded-lg shadow-xl py-1.5 animate-in fade-in zoom-in-95 duration-100 no-print"
          style={{ top: exportMenuPos.top, left: exportMenuPos.left }}
        >
          <button
            onClick={() => {
              setExportMenuPos(null)
              void handleExportHTML()
            }}
            className="w-full text-left px-3 py-1.5 text-xs font-medium hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 cursor-pointer"
          >
            <FileCode size={13} />
            Export as HTML
          </button>
          <button
            onClick={() => {
              setExportMenuPos(null)
              handleExportPDF()
            }}
            className="w-full text-left px-3 py-1.5 text-xs font-medium hover:bg-accent hover:text-accent-foreground transition-colors flex items-center gap-2 cursor-pointer"
          >
            <Printer size={13} />
            Export as PDF
          </button>
        </div>
      )}
      {linkDialogUrl && (
        <ExternalLinkDialog url={linkDialogUrl} onConfirm={handleOpenLink} onCancel={() => setLinkDialogUrl(null)} />
      )}
      {exportSuccessPath && (
        <div className="export-success-modal fixed top-10 bottom-0 left-0 right-0 z-[200] flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4 animate-in fade-in duration-150" onClick={() => setExportSuccessPath(null)}>
          <div className="bg-card text-card-foreground border border-border rounded-xl shadow-2xl w-full max-w-[420px] overflow-hidden animate-in zoom-in-95 duration-150" onClick={e => e.stopPropagation()}>
            <div className="p-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="p-2 bg-success/12 rounded-full text-success">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>
                </div>
                <h3 className="text-lg font-semibold tracking-tight">Export Successful</h3>
              </div>
              <p className="text-sm text-muted-foreground leading-relaxed">
                Successfully saved to:
              </p>
              <div className="mt-3 p-3 bg-muted/50 rounded-lg border border-border text-sm font-mono text-foreground/80 overflow-x-auto whitespace-nowrap scrollbar-thin">
                {exportSuccessPath}
              </div>
            </div>
            <div className="bg-muted/30 p-4 px-6 flex justify-end gap-3 border-t border-border">
              <button onClick={() => setExportSuccessPath(null)} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium hover:bg-muted rounded-lg transition-colors cursor-pointer border border-border">
                Close
              </button>
              <button onClick={handleOpenExportFolder} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-colors shadow-sm cursor-pointer">
                Open Folder
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
