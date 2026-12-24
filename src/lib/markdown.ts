import { marked } from 'marked'
import { markedHighlight } from 'marked-highlight'
import markedKatex from 'marked-katex-extension'
import { gfmHeadingId } from 'marked-gfm-heading-id'
import footnote from 'marked-footnote'
import DOMPurify from 'dompurify'
import hljs from 'highlight.js'
import { render as renderPele } from 'pele'

export interface MarkdownHeading {
  level: number
  text: string
  occurrence: number
  line: number
}

export type PeleRenderOutput =
  | { ok: true; svg: string; width: number; height: number }
  | { ok: false; error: string }

const languageMap: Record<string, string> = {
  javascript: 'js', js: 'js', jsx: 'js',
  typescript: 'ts', ts: 'ts', tsx: 'ts',
  text: 'txt', plaintext: 'txt', txt: 'txt',
  sh: 'bash', shell: 'bash', bash: 'bash',
  py: 'python', python: 'python',
  rb: 'ruby', ruby: 'ruby',
  rs: 'rust', rust: 'rust',
  md: 'markdown', markdown: 'markdown',
  yml: 'yaml', yaml: 'yaml',
}

export function normalizeCodeLanguage(lang: string | undefined): string {
  if (!lang) return 'txt'
  const lower = lang.toLowerCase()
  return languageMap[lower] || lower
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

let markedConfigured = false

function ensureMarkedConfigured() {
  if (markedConfigured) return
  markedConfigured = true

  marked.use(markedHighlight({
    langPrefix: 'hljs language-',
    highlight(code, lang) {
      if (lang?.toLowerCase() === 'mermaid') return code
      const normalized = normalizeCodeLanguage(lang)
      const language = hljs.getLanguage(normalized) ? normalized : 'plaintext'
      return hljs.highlight(code, { language }).value
    }
  }))

  marked.use(markedKatex({
    throwOnError: false,
  }))

  marked.use(gfmHeadingId())
  marked.use(footnote())

  marked.use({
    extensions: [
      {
        name: 'sub',
        level: 'inline',
        start(src) { return src.indexOf('~') },
        tokenizer(src) {
          const cap = /^~(?=[^\s~])([\s\S]*?[^\s~])~(?=[^~]|$)/.exec(src)
          if (cap) {
            return {
              type: 'sub',
              raw: cap[0],
              text: cap[1],
              tokens: this.lexer.inlineTokens(cap[1]),
            }
          }
        },
        renderer(token) {
          return `<sub>${this.parser.parseInline(token.tokens || [])}</sub>`
        }
      },
      {
        name: 'sup',
        level: 'inline',
        start(src) { return src.indexOf('^') },
        tokenizer(src) {
          const cap = /^\^(?=[^\s^])([\s\S]*?[^\s^])\^(?=[^^]|$)/.exec(src)
          if (cap) {
            return {
              type: 'sup',
              raw: cap[0],
              text: cap[1],
              tokens: this.lexer.inlineTokens(cap[1]),
            }
          }
        },
        renderer(token) {
          return `<sup>${this.parser.parseInline(token.tokens || [])}</sup>`
        }
      },
      {
        name: 'del',
        level: 'inline',
        start(src) { return src.indexOf('~~') },
        tokenizer(src) {
          const cap = /^~~(?=[^\s~])([\s\S]*?[^\s~])~~(?=[^~]|$)/.exec(src)
          if (cap) {
            return {
              type: 'del',
              raw: cap[0],
              text: cap[1],
              tokens: this.lexer.inlineTokens(cap[1]),
            }
          }
        },
        renderer(token) {
          return `<del>${this.parser.parseInline(token.tokens || [])}</del>`
        }
      }
    ],
    renderer: {
      code({ text, lang }) {
        const isMermaid = lang?.toLowerCase() === 'mermaid'
        const normalized = normalizeCodeLanguage(lang)
        const className = isMermaid ? 'language-mermaid' : `hljs language-${normalized}`
        const safeLangAttr = escapeHtml(normalized)
        return `<pre data-lang="${safeLangAttr}"><code class="${className}">${text}</code></pre>`
      }
    }
  })
}

const LUCIDE_BACK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-corner-up-left inline-block ml-1 opacity-70 hover:opacity-100 transition-opacity translate-y-[2px]"><polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path></svg>`

/**
 * Parses Markdown into DOMPurify-sanitized HTML ready for preview insertion.
 */
export async function renderMarkdownToSanitizedHtml(markdown: string): Promise<string> {
  ensureMarkedConfigured()
  const rawHtml = await marked.parse(markdown)
  let sanitized = DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
    ADD_ATTR: ['class', 'style', 'target', 'data-lang'],
  })
  sanitized = sanitized
    .replace(/&#8617;&#xFE0E;/g, LUCIDE_BACK_ICON)
    .replace(/↩︎?/g, LUCIDE_BACK_ICON)
  return sanitized
}

/**
 * Synchronously renders a Mermaid diagram into themeable SVG using obsidianmd/pele.
 */
export function renderPeleDiagram(source: string, idPrefix?: string): PeleRenderOutput {
  const trimmed = source.trim()
  if (!trimmed) {
    return { ok: false, error: 'Empty Mermaid diagram block.' }
  }
  try {
    const result = renderPele(trimmed, {
      idPrefix,
      responsive: true,
      fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      fontFamilyMono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      linkSchemes: ['https', 'http', 'mailto'],
    })
    return {
      ok: true,
      svg: result.svg,
      width: result.width,
      height: result.height,
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    return { ok: false, error: message }
  }
}

/**
 * Extracts ATX Markdown headings while skipping fenced code blocks (``` or ~~~).
 * Tracks occurrence index per (level, text) pair so duplicate headings scroll accurately.
 */
export function extractHeadings(markdown: string): MarkdownHeading[] {
  if (!markdown) return []

  const lines = markdown.split(/\r?\n/)
  const headings: MarkdownHeading[] = []
  const seen = new Map<string, number>()

  let inFence = false
  let fenceChar = ''
  let fenceLen = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trimStart()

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

    const headingMatch = /^(#{1,6})\s+(.+?)\s*$/.exec(line)
    if (headingMatch) {
      const level = headingMatch[1].length
      const text = headingMatch[2].replace(/\s+#+\s*$/, '').trim()
      if (!text) continue

      const key = `${level}:${text}`
      const occurrence = seen.get(key) ?? 0
      seen.set(key, occurrence + 1)

      headings.push({
        level,
        text,
        occurrence,
        line: i + 1,
      })
    }
  }

  return headings
}

/**
 * Toggles the N-th GFM task list checkbox outside fenced code blocks.
 * Returns the original string if the index is out of bounds.
 */
export function toggleMarkdownTaskCheckbox(
  markdown: string,
  checkboxIndex: number,
  checked: boolean
): string {
  if (checkboxIndex < 0 || !markdown) return markdown

  const lineEnding = markdown.includes('\r\n') ? '\r\n' : '\n'
  const lines = markdown.split(/\r?\n/)

  let inFence = false
  let fenceChar = ''
  let fenceLen = 0
  let currentIndex = 0

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const trimmed = line.trimStart()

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

    const taskMatch = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+)\[([ xX])\](?=\s)/.exec(line)
    if (taskMatch) {
      if (currentIndex === checkboxIndex) {
        const prefix = taskMatch[1]
        const mark = checked ? 'x' : ' '
        lines[i] = `${prefix}[${mark}]${line.slice(prefix.length + 3)}`
        return lines.join(lineEnding)
      }
      currentIndex++
    }
  }

  return markdown
}

/**
 * Produces a concise plain-text excerpt from Markdown for Tab Overview cards,
 * stripping syntax noise, HTML tags, code fences, and long data URIs.
 */
export function extractPlainTextExcerpt(markdown: string, maxLines = 4, maxChars = 240): string {
  if (!markdown.trim()) return ''

  const cleaned = markdown
    // Strip data-URI images and regular markdown images to readable placeholder
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, (_, alt: string) => (alt ? `[Image: ${alt}]` : '[Image]'))
    // Replace markdown links with just their label
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    // Strip fenced code markers while keeping snippet text
    .replace(/^\s*(?:```|~~~)[^\n]*$/gm, '')
    // Strip raw HTML tags
    .replace(/<[^>]+>/g, ' ')
    // Strip heading / blockquote / list prefixes
    .replace(/^\s*(?:#{1,6}\s+|>\s*|[-*+]\s+(?:\[[ xX]\]\s+)?|\d+\.\s+)/gm, '')
    // Strip horizontal rules and table separator rows
    .replace(/^\s*(?:[-*_]{3,}|\|?(?:\s*:?-+:?\s*\|)+\s*)$/gm, '')
    // Strip emphasis/code delimiters
    .replace(/(\*\*|__|~~|`)/g, '')

  const lines = cleaned
    .split(/\r?\n/)
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(l => l.length > 0)
    .slice(0, maxLines)

  const joined = lines.join('\n')
  if (joined.length <= maxChars) return joined
  return joined.slice(0, maxChars - 1).trimEnd() + '…'
}
