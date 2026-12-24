import { serializeGfmTable } from './gfmTable'
import type { TableAlignment } from './gfmTable'
import { renderMarkdownToSanitizedHtml, renderPeleDiagram } from './markdown'
import { resolveMarkdownImageSrc } from './imageAssets'

export type CopyTableStyle = 'html' | 'markdown-codeblock'

const HLJS_LIGHT_COLORS: Record<string, { color: string; fontStyle?: string }> = {
  'hljs-comment': { color: '#6a737d', fontStyle: 'italic' },
  'hljs-quote': { color: '#6a737d', fontStyle: 'italic' },
  'hljs-keyword': { color: '#d73a49' },
  'hljs-selector-tag': { color: '#d73a49' },
  'hljs-string': { color: '#032f62' },
  'hljs-doctag': { color: '#032f62' },
  'hljs-title': { color: '#6f42c1' },
  'hljs-section': { color: '#6f42c1' },
  'hljs-name': { color: '#6f42c1' },
  'hljs-variable': { color: '#e36209' },
  'hljs-template-variable': { color: '#e36209' },
  'hljs-type': { color: '#005cc5' },
  'hljs-built_in': { color: '#005cc5' },
  'hljs-bullet': { color: '#005cc5' },
  'hljs-number': { color: '#005cc5' },
  'hljs-symbol': { color: '#005cc5' },
  'hljs-attr': { color: '#005cc5' },
  'hljs-attribute': { color: '#005cc5' },
  'hljs-link': { color: '#032f62' },
  'hljs-literal': { color: '#005cc5' },
  'hljs-meta': { color: '#005cc5' },
  'hljs-addition': { color: '#22863a' },
  'hljs-deletion': { color: '#b31d28' },
}

const PELE_LIGHT_VARS = [
  '--pele-bg:#ffffff',
  '--pele-fg:#1f2328',
  '--pele-muted:#57606a',
  '--pele-line:#4b5563',
  '--pele-surface:#f6f8fa',
  '--pele-surface-alt:#eaeef2',
  '--pele-border:#d0d7de',
  '--pele-accent:#0969da',
  '--pele-radius:6px',
  '--pele-series-1:#0969da',
  '--pele-series-2:#1a7f37',
  '--pele-series-3:#9a6700',
  '--pele-series-4:#cf222e',
  '--pele-series-5:#8250df',
  '--pele-series-6:#0e8a16',
  '--pele-series-7:#bf3989',
  '--pele-series-8:#0550ae',
].join(';')

const TAG_INLINE_STYLES: Record<string, string> = {
  H1: 'font-size:2em;font-weight:700;line-height:1.25;margin:0.8em 0 0.45em;padding-bottom:0.3em;border-bottom:1px solid #d0d7de;color:#1f2328;',
  H2: 'font-size:1.5em;font-weight:600;line-height:1.3;margin:0.9em 0 0.45em;padding-bottom:0.25em;border-bottom:1px solid #d0d7de;color:#1f2328;',
  H3: 'font-size:1.25em;font-weight:600;line-height:1.35;margin:0.85em 0 0.4em;color:#1f2328;',
  H4: 'font-size:1.05em;font-weight:600;line-height:1.4;margin:0.8em 0 0.35em;color:#1f2328;',
  H5: 'font-size:0.95em;font-weight:600;line-height:1.4;margin:0.75em 0 0.3em;color:#1f2328;',
  H6: 'font-size:0.88em;font-weight:600;line-height:1.4;margin:0.75em 0 0.3em;color:#57606a;',
  P: 'margin:0 0 0.85em;line-height:1.65;color:#1f2328;',
  A: 'color:#0969da;text-decoration:underline;',
  STRONG: 'font-weight:600;color:#1f2328;',
  EM: 'font-style:italic;',
  DEL: 'text-decoration:line-through;color:#57606a;',
  BLOCKQUOTE: 'margin:0.9em 0;padding:0.5em 1em;border-left:4px solid #d0d7de;background-color:#f6f8fa;color:#57606a;',
  UL: 'margin:0 0 0.85em;padding-left:1.75em;color:#1f2328;',
  OL: 'margin:0 0 0.85em;padding-left:1.75em;color:#1f2328;',
  LI: 'margin:0.25em 0;line-height:1.6;color:#1f2328;',
  HR: 'border:none;border-top:1px solid #d0d7de;margin:1.5em 0;',
  TABLE: 'border-collapse:collapse;width:100%;margin:1em 0;font-size:14px;color:#1f2328;',
  TH: 'border:1px solid #d0d7de;padding:8px 12px;background-color:#f6f8fa;font-weight:600;color:#1f2328;text-align:left;',
  TD: 'border:1px solid #d0d7de;padding:8px 12px;color:#1f2328;',
  PRE: 'margin:1em 0;padding:12px 16px;background-color:#f6f8fa;border:1px solid #d0d7de;border-radius:6px;overflow-x:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:13px;line-height:1.55;color:#1f2328;white-space:pre;',
  IMG: 'max-width:100%;height:auto;border-radius:4px;',
}

function appendStyle(el: HTMLElement, css: string) {
  const existing = el.getAttribute('style')
  el.setAttribute('style', existing ? `${css}${existing}` : css)
}

function parseSvgDimensions(svg: SVGElement): { width: number; height: number } {
  const attrW = parseFloat(svg.getAttribute('width') || '')
  const attrH = parseFloat(svg.getAttribute('height') || '')
  if (attrW > 0 && attrH > 0) return { width: attrW, height: attrH }

  const viewBox = svg.getAttribute('viewBox')
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
      return { width: parts[2], height: parts[3] }
    }
  }
  return { width: 640, height: 320 }
}

/**
 * Rasterizes an inline pele SVG to a crisp 2x light-theme PNG data URL
 * so paste targets like Feishu/Lark/Docs preserve diagrams instead of stripping <svg>.
 */
async function rasterizeSvgToPng(svg: SVGElement): Promise<{ dataUrl: string; width: number; height: number } | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof XMLSerializer === 'undefined') {
    return null
  }
  try {
    const { width, height } = parseSvgDimensions(svg)
    const svgClone = svg.cloneNode(true) as SVGElement
    svgClone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    svgClone.setAttribute('width', String(width))
    svgClone.setAttribute('height', String(height))

    const existingStyle = svgClone.getAttribute('style') || ''
    svgClone.setAttribute('style', `${PELE_LIGHT_VARS};${existingStyle}`)

    const svgText = new XMLSerializer().serializeToString(svgClone)
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)

    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const image = new Image()
        image.onload = () => resolve(image)
        image.onerror = (err) => reject(err)
        image.src = url
      })

      const maxDim = 2400
      const baseScale = 2
      const scale = Math.min(baseScale, maxDim / Math.max(width, height, 1))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(width * scale))
      canvas.height = Math.max(1, Math.round(height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) return null

      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.scale(scale, scale)
      ctx.drawImage(img, 0, 0, width, height)

      return {
        dataUrl: canvas.toDataURL('image/png'),
        width: Math.round(width),
        height: Math.round(height),
      }
    } finally {
      URL.revokeObjectURL(url)
    }
  } catch {
    return null
  }
}

export interface PreparedRichCopy {
  html: string
  plainText: string
}

function readCellAlignment(cell: Element): TableAlignment {
  const inlineAlign = (cell as HTMLElement).style?.textAlign?.toLowerCase()
  const attrAlign = cell.getAttribute('align')?.toLowerCase()
  const raw = inlineAlign || attrAlign || ''
  if (raw === 'left' || raw === 'center' || raw === 'right') return raw
  return null
}

function readCellText(cell: Element): string {
  const clone = cell.cloneNode(true) as HTMLElement
  clone.querySelectorAll('br').forEach(br => br.replaceWith('\n'))
  return (clone.textContent || '').replace(/\u00a0/g, ' ').trim()
}

/**
 * Converts a rendered HTML <table> into a clean, column-aligned GFM Markdown table string.
 */
export function htmlTableToGfmMarkdown(tableEl: HTMLTableElement): string {
  const headRows = Array.from(tableEl.querySelectorAll('thead tr'))
  const bodyRows = Array.from(tableEl.querySelectorAll('tbody tr'))
  const allRows = headRows.length > 0 || bodyRows.length > 0
    ? [...headRows, ...bodyRows]
    : Array.from(tableEl.querySelectorAll('tr'))

  if (allRows.length === 0) return ''

  const firstRowCells = Array.from(allRows[0].querySelectorAll('th, td'))
  const headers = firstRowCells.map(readCellText)
  const alignments = firstRowCells.map(readCellAlignment)
  const rows = allRows.slice(1).map(tr =>
    Array.from(tr.querySelectorAll('th, td')).map(readCellText)
  )

  return serializeGfmTable({ headers, alignments, rows })
}

/**
 * Clones a rendered preview DOM node and prepares self-contained, light-theme
 * inline-styled HTML suitable for pasting into Feishu, Lark, Notion, or Docs.
 */
export async function prepareRichHtmlForClipboard(
  sourceEl: HTMLElement,
  options?: { rasterizeDiagrams?: boolean; tableStyle?: CopyTableStyle }
): Promise<PreparedRichCopy> {
  const rasterize = options?.rasterizeDiagrams ?? true
  const tableStyle = options?.tableStyle ?? 'html'
  const clone = sourceEl.cloneNode(true) as HTMLElement

  // Strip KaTeX accessibility duplicates and Linen interactive UI chrome (copy buttons, etc.)
  clone.querySelectorAll('.katex-mathml, .linen-ui-only, [data-copy-ignore="true"]').forEach(el => el.remove())

  // Normalize any find highlights left in DOM
  clone.querySelectorAll('span.find-match-highlight').forEach(el => {
    el.replaceWith(document.createTextNode(el.textContent || ''))
  })

  // Build clean plainText clone where tables always become aligned GFM Markdown
  const plainClone = clone.cloneNode(true) as HTMLElement
  plainClone.querySelectorAll('table').forEach((tbl) => {
    const gfm = htmlTableToGfmMarkdown(tbl as HTMLTableElement)
    const pre = document.createElement('pre')
    pre.textContent = `\n${gfm}\n`
    tbl.replaceWith(pre)
  })

  // Optional mode: replace HTML tables with GFM Markdown code blocks (ideal for Feishu/Slack/Chat)
  if (tableStyle === 'markdown-codeblock') {
    clone.querySelectorAll('table').forEach((tbl) => {
      const gfm = htmlTableToGfmMarkdown(tbl as HTMLTableElement)
      const pre = document.createElement('pre')
      const code = document.createElement('code')
      code.textContent = gfm
      pre.appendChild(code)
      tbl.replaceWith(pre)
    })
  }

  // Rasterize Pele/Mermaid SVG diagrams into crisp PNG images for Feishu compatibility
  const diagramContainers = Array.from(clone.querySelectorAll('.pele-diagram, .mermaid'))
  for (const container of diagramContainers) {
    const svg = container.querySelector('svg')
    if (!svg) continue
    if (rasterize) {
      const png = await rasterizeSvgToPng(svg)
      if (png) {
        const img = document.createElement('img')
        img.src = png.dataUrl
        img.alt = 'Diagram'
        img.width = png.width
        img.height = png.height
        img.setAttribute('style', 'max-width:100%;height:auto;display:block;margin:12px auto;')
        container.replaceWith(img)
        continue
      }
    }
    // Fallback: stamp explicit light-theme variables onto inline SVG
    const existingStyle = svg.getAttribute('style') || ''
    svg.setAttribute('style', `${PELE_LIGHT_VARS};${existingStyle}`)
    container.setAttribute('style', 'text-align:center;margin:16px 0;padding:12px;background-color:#ffffff;border:1px solid #d0d7de;border-radius:8px;')
  }

  // Inline semantic light-theme styles on every element
  const allElements = Array.from(clone.querySelectorAll('*'))
  for (const node of allElements) {
    if (!(node instanceof HTMLElement)) continue
    const tag = node.tagName.toUpperCase()

    if (tag === 'CODE') {
      const insidePre = node.closest('pre') !== null
      if (insidePre) {
        appendStyle(node, 'background-color:transparent;border:none;padding:0;font-family:inherit;font-size:inherit;color:#1f2328;')
      } else {
        appendStyle(node, 'background-color:#eff1f3;color:#1f2328;padding:2px 5px;border-radius:4px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:0.9em;')
      }
    } else if (TAG_INLINE_STYLES[tag]) {
      appendStyle(node, TAG_INLINE_STYLES[tag])
    }

    // Inline highlight.js syntax colors so code blocks stay colorful in Feishu/Docs
    if (node.classList.length > 0) {
      for (const cls of Array.from(node.classList)) {
        const tokenStyle = HLJS_LIGHT_COLORS[cls]
        if (tokenStyle) {
          const css = `color:${tokenStyle.color};${tokenStyle.fontStyle ? `font-style:${tokenStyle.fontStyle};` : ''}`
          appendStyle(node, css)
          break
        }
      }
    }
  }

  // Replace any remaining CSS custom properties with safe light-theme hex values
  let innerHtml = clone.innerHTML
  innerHtml = innerHtml
    .replace(/var\(--background\)/g, '#ffffff')
    .replace(/var\(--foreground\)/g, '#1f2328')
    .replace(/var\(--muted\)/g, '#f6f8fa')
    .replace(/var\(--muted-foreground\)/g, '#57606a')
    .replace(/var\(--border\)/g, '#d0d7de')
    .replace(/var\(--primary\)/g, '#0969da')

  const html = `<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;font-size:15px;line-height:1.65;color:#1f2328;background-color:#ffffff;">${innerHtml}</div>`
  const plainText = (plainClone.innerText || plainClone.textContent || '').trim()

  return { html, plainText }
}

/**
 * Copies rich HTML + plain text from a rendered Preview element to the system clipboard.
 */
export async function copyRichElementToClipboard(
  sourceEl: HTMLElement,
  options?: { tableStyle?: CopyTableStyle }
): Promise<boolean> {
  const { html, plainText } = await prepareRichHtmlForClipboard(sourceEl, {
    rasterizeDiagrams: true,
    tableStyle: options?.tableStyle ?? 'html',
  })

  // Strategy 1: Modern Async Clipboard API with HTML + Plain Text
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plainText], { type: 'text/plain' }),
      })
      await navigator.clipboard.write([item])
      return true
    } catch {
      // Fall through to legacy selection copy
    }
  }

  // Strategy 2: Offscreen selection copy fallback (works cleanly in strict WebViews)
  try {
    const temp = document.createElement('div')
    temp.setAttribute('contenteditable', 'true')
    temp.style.position = 'fixed'
    temp.style.left = '-99999px'
    temp.style.top = '0'
    temp.style.opacity = '0'
    temp.innerHTML = html
    document.body.appendChild(temp)

    const range = document.createRange()
    range.selectNodeContents(temp)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)

    const ok = document.execCommand('copy')
    selection?.removeAllRanges()
    document.body.removeChild(temp)
    return ok
  } catch {
    return false
  }
}

/**
 * Renders raw Markdown offscreen (including Pele diagrams and local images)
 * and copies it as rich HTML + plain text. Used by Ctrl+Shift+C when the
 * rendered Preview pane isn't currently mounted (e.g. Source-only or Live Edit).
 */
export async function copyMarkdownFormattedToClipboard(
  markdown: string,
  options?: { tableStyle?: CopyTableStyle; filePath?: string | null }
): Promise<boolean> {
  if (typeof document === 'undefined') return false
  const container = document.createElement('div')
  container.innerHTML = await renderMarkdownToSanitizedHtml(markdown)

  container.querySelectorAll('img').forEach((img) => {
    const rawSrc = img.getAttribute('src')
    if (!rawSrc) return
    const resolved = resolveMarkdownImageSrc(rawSrc, options?.filePath ?? null)
    if (resolved !== rawSrc) {
      img.setAttribute('src', resolved)
    }
  })

  container.querySelectorAll('code.language-mermaid').forEach((el, idx) => {
    const parent = el.parentElement
    if (!parent || parent.tagName !== 'PRE') return
    const res = renderPeleDiagram(el.textContent || '', `pele-copy-${idx}`)
    if (res.ok) {
      const wrapper = document.createElement('div')
      wrapper.className = 'pele-diagram'
      wrapper.innerHTML = res.svg
      parent.replaceWith(wrapper)
    }
  })

  return copyRichElementToClipboard(container, {
    tableStyle: options?.tableStyle ?? 'html',
  })
}

/**
 * Copies plain text (e.g., raw Markdown or a code snippet) to the clipboard with fallback.
 */
export async function copyPlainTextToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fall through to textarea fallback
    }
  }

  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.left = '-99999px'
    ta.style.top = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}
