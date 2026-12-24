import type { TabData } from '../store/useTabStore'

const DEFAULT_UNTITLED = 'Untitled.md'
const SUPPORTED_EXT_REGEX = /\.(md|markdown|mdx|txt)$/i

function cleanInlineMarkdown(raw: string): string {
  return raw
    // Replace images with alt text
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    // Replace links with label
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    // Strip leading blockquote / list / task prefixes
    .replace(/^\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
    // Strip trailing ATX heading hashes
    .replace(/\s+#+\s*$/, '')
    // Strip inline code backticks, bold/strike, and asterisks (preserving underscores inside identifiers)
    .replace(/`([^`]*)`/g, '$1')
    .replace(/(\*\*|__|~~)/g, '')
    .replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$|[.,!?;:])/g, '$1$2')
    // Strip common inline HTML tags without eating generic angle-bracket tokens like <v2> or <T>
    .replace(/<\/?(?:a|b|br|code|div|em|h[1-6]|i|img|kbd|mark|p|s|small|span|strong|sub|sup|u)\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function truncateCleanly(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text
  const slice = text.slice(0, maxLength - 1)
  const lastSpace = slice.lastIndexOf(' ')
  if (lastSpace >= Math.floor(maxLength * 0.55)) {
    return `${slice.slice(0, lastSpace).trimEnd()}…`
  }
  return `${slice.trimEnd()}…`
}

/**
 * Derives a concise, human-readable title from unsaved Markdown content.
 * Prefers the first ATX heading outside code fences, falling back to the
 * first non-empty content line. Returns null if the document has no text.
 */
export function deriveSmartTabTitle(content: string, maxLength = 36): string | null {
  if (!content || !content.trim()) return null

  const lines = content.split(/\r?\n/)
  let inFence = false
  let fenceChar = ''
  let fenceLen = 0
  let firstHeading: string | null = null
  let firstLine: string | null = null

  for (const line of lines) {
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

    if (!trimmed) continue
    // Skip horizontal rules and table delimiter rows
    if (/^(?:[-*_]{3,}|\|?(?:\s*:?-+:?\s*\|)+\s*)$/.test(trimmed)) continue

    const headingMatch = /^#{1,6}\s+(.+?)\s*$/.exec(trimmed)
    if (headingMatch) {
      const cleanedHeading = cleanInlineMarkdown(headingMatch[1])
      if (cleanedHeading) {
        firstHeading = cleanedHeading
        break
      }
      continue
    }

    if (!firstLine) {
      const cleaned = cleanInlineMarkdown(trimmed)
      if (cleaned) {
        firstLine = cleaned
      }
    }
  }

  const chosen = firstHeading ?? firstLine
  return chosen ? truncateCleanly(chosen, maxLength) : null
}

/**
 * Resolves the display title for a tab everywhere in the UI.
 * Precedence: saved file name -> user custom title -> non-default title -> derived title -> Untitled.md.
 */
export function getTabDisplayTitle(
  tab: Pick<TabData, 'title' | 'content' | 'filePath' | 'customTitle'>
): string {
  if (tab.filePath) return tab.title
  const custom = tab.customTitle?.trim()
  if (custom) return custom
  if (tab.title && tab.title !== DEFAULT_UNTITLED) return tab.title
  return deriveSmartTabTitle(tab.content) ?? tab.title ?? DEFAULT_UNTITLED
}

/**
 * Produces an OS-safe default filename for Save / Save As dialogs.
 */
export function suggestSaveFileName(
  tab: Pick<TabData, 'title' | 'content' | 'filePath' | 'customTitle'>
): string {
  if (tab.filePath) return tab.filePath

  const base = getTabDisplayTitle(tab)
    .replace(/…+$/, '')
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^\.+|\.+$/g, '')
    .trim()

  if (!base) return DEFAULT_UNTITLED
  if (SUPPORTED_EXT_REGEX.test(base)) return base
  return `${base}.md`
}
