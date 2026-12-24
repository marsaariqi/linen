export interface MarkdownHeading {
  level: number
  text: string
  occurrence: number
  line: number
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
 * Strips fenced code blocks, inline code spans, and autolinks before checking
 * whether a Markdown document contains raw HTML tags.
 */
export function hasRawHtmlTags(markdown: string): boolean {
  if (!markdown) return false

  // Remove fenced code blocks line-by-line
  const lines = markdown.split(/\r?\n/)
  const nonCodeLines: string[] = []
  let inFence = false
  let fenceChar = ''
  let fenceLen = 0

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
      nonCodeLines.push(line)
    } else {
      const closeRegex = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`)
      if (closeRegex.test(trimmed)) {
        inFence = false
        fenceChar = ''
        fenceLen = 0
      }
    }
  }

  let stripped = nonCodeLines.join('\n')
  // Remove inline code spans (single or multi-backtick)
  stripped = stripped.replace(/(`+)([\s\S]*?)\1/g, '')
  // Remove standard Markdown autolinks (<https://...>, <http://...>, <mailto:...>, <user@domain>)
  stripped = stripped.replace(/<(?:https?:\/\/|mailto:)[^>]+>/gi, '')
  stripped = stripped.replace(/<[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)+>/g, '')

  return /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s[^>]*)?\/?>/.test(stripped)
}
