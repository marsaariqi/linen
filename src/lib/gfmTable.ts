export type TableAlignment = 'left' | 'center' | 'right' | null

export interface GfmTableData {
  headers: string[]
  alignments: TableAlignment[]
  rows: string[][]
}

/**
 * Splits a single GFM table row into cell strings while respecting escaped pipes (\|)
 * and pipes inside inline code spans (`a | b`).
 */
export function splitTableRow(line: string): string[] {
  let trimmed = line.trim()
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1)

  const cells: string[] = []
  let current = ''
  let inCode = false
  let backtickLen = 0

  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i]

    if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|' && !inCode) {
      current += '|'
      i++
      continue
    }

    if (ch === '`') {
      let run = 1
      while (i + run < trimmed.length && trimmed[i + run] === '`') run++
      if (!inCode) {
        inCode = true
        backtickLen = run
      } else if (run === backtickLen) {
        inCode = false
        backtickLen = 0
      }
      current += '`'.repeat(run)
      i += run - 1
      continue
    }

    if (ch === '|' && !inCode) {
      cells.push(decodeCell(current))
      current = ''
      continue
    }

    current += ch
  }

  cells.push(decodeCell(current))
  return cells
}

function decodeCell(raw: string): string {
  return raw
    .trim()
    .replace(/<br\s*\/?>/gi, '\n')
}

function encodeCell(text: string): string {
  // Replace newlines with <br> so cells stay single-line valid GFM
  const singleLine = text.replace(/\r?\n/g, '<br>').trim()

  // Escape pipes outside inline code spans
  let out = ''
  let inCode = false
  let backtickLen = 0

  for (let i = 0; i < singleLine.length; i++) {
    const ch = singleLine[i]

    if (ch === '`') {
      let run = 1
      while (i + run < singleLine.length && singleLine[i + run] === '`') run++
      if (!inCode) {
        inCode = true
        backtickLen = run
      } else if (run === backtickLen) {
        inCode = false
        backtickLen = 0
      }
      out += '`'.repeat(run)
      i += run - 1
      continue
    }

    if (ch === '|' && !inCode) {
      const prev = i > 0 ? singleLine[i - 1] : ''
      out += prev === '\\' ? '|' : '\\|'
      continue
    }

    out += ch
  }

  return out
}

export function parseAlignmentRow(line: string): TableAlignment[] | null {
  const cells = splitTableRow(line)
  if (cells.length === 0) return null

  const alignments: TableAlignment[] = []
  for (const raw of cells) {
    const cell = raw.trim()
    if (!/^:?-{1,}:?$/.test(cell)) return null
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) alignments.push('center')
    else if (left) alignments.push('left')
    else if (right) alignments.push('right')
    else alignments.push(null)
  }
  return alignments
}

/**
 * Parses raw GFM Markdown table text into structured headers, column alignments, and body rows.
 */
export function parseGfmTable(raw: string): GfmTableData | null {
  const lines = raw
    .split(/\r?\n/)
    .map(l => l.trimEnd())
    .filter(l => l.trim().length > 0)

  if (lines.length < 2) return null

  const alignments = parseAlignmentRow(lines[1])
  if (!alignments) return null

  const rawHeaders = splitTableRow(lines[0])
  const rawRows = lines.slice(2).map(splitTableRow)

  const colCount = Math.max(
    rawHeaders.length,
    alignments.length,
    ...rawRows.map(r => r.length),
    1
  )

  const padRow = (row: string[]): string[] => {
    const copy = row.slice(0, colCount)
    while (copy.length < colCount) copy.push('')
    return copy
  }

  const normalizedAlignments: TableAlignment[] = alignments.slice(0, colCount)
  while (normalizedAlignments.length < colCount) normalizedAlignments.push(null)

  return {
    headers: padRow(rawHeaders),
    alignments: normalizedAlignments,
    rows: rawRows.map(padRow),
  }
}

function formatAlignmentMarker(alignment: TableAlignment, width: number): string {
  const w = Math.max(width, 3)
  if (alignment === 'center') return `:${'-'.repeat(Math.max(1, w - 2))}:`
  if (alignment === 'left') return `:${'-'.repeat(Math.max(2, w - 1))}`
  if (alignment === 'right') return `${'-'.repeat(Math.max(2, w - 1))}:`
  return '-'.repeat(w)
}

/**
 * Serializes a GfmTableData object into clean, column-aligned GFM Markdown.
 * Never produces raw <table> HTML.
 */
export function serializeGfmTable(table: GfmTableData): string {
  const colCount = Math.max(table.headers.length, 1)
  const encodedHeaders = Array.from({ length: colCount }, (_, c) => encodeCell(table.headers[c] ?? ''))
  const encodedRows = table.rows.map(row =>
    Array.from({ length: colCount }, (_, c) => encodeCell(row[c] ?? ''))
  )

  // Compute comfortable column widths (clamped to keep wide cells readable)
  const widths = Array.from({ length: colCount }, (_, c) => {
    const maxLen = Math.max(
      3,
      encodedHeaders[c].length,
      ...encodedRows.map(r => r[c].length)
    )
    return Math.min(maxLen, 36)
  })

  const formatRow = (cells: string[]) =>
    `| ${cells.map((cell, c) => cell.padEnd(widths[c], ' ')).join(' | ')} |`

  const delimiterLine = `| ${widths
    .map((w, c) => formatAlignmentMarker(table.alignments[c] ?? null, w))
    .join(' | ')} |`

  return [
    formatRow(encodedHeaders),
    delimiterLine,
    ...encodedRows.map(formatRow),
  ].join('\n')
}

export function createEmptyGfmTable(rows: number, cols: number): string {
  const safeCols = Math.max(1, cols)
  const safeBodyRows = Math.max(1, rows - 1)
  const headers = Array.from({ length: safeCols }, (_, i) => `Header ${i + 1}`)
  const alignments: TableAlignment[] = Array.from({ length: safeCols }, () => null)
  const bodyRows = Array.from({ length: safeBodyRows }, () =>
    Array.from({ length: safeCols }, () => '')
  )
  return serializeGfmTable({ headers, alignments, rows: bodyRows })
}

export function addTableRow(table: GfmTableData, afterRowIndex?: number): GfmTableData {
  const newRow = Array.from({ length: table.headers.length }, () => '')
  const rows = [...table.rows]
  const insertAt = afterRowIndex !== undefined && afterRowIndex >= 0
    ? Math.min(afterRowIndex + 1, rows.length)
    : rows.length
  rows.splice(insertAt, 0, newRow)
  return { ...table, rows }
}

export function deleteTableRow(table: GfmTableData, rowIndex: number): GfmTableData {
  if (rowIndex < 0 || rowIndex >= table.rows.length) return table
  return {
    ...table,
    rows: table.rows.filter((_, idx) => idx !== rowIndex),
  }
}

export function addTableColumn(table: GfmTableData, afterColIndex?: number): GfmTableData {
  const insertAt = afterColIndex !== undefined && afterColIndex >= 0
    ? Math.min(afterColIndex + 1, table.headers.length)
    : table.headers.length
  const headers = [...table.headers]
  headers.splice(insertAt, 0, `Column ${headers.length + 1}`)
  const alignments = [...table.alignments]
  alignments.splice(insertAt, 0, null)
  const rows = table.rows.map(r => {
    const copy = [...r]
    copy.splice(insertAt, 0, '')
    return copy
  })
  return { headers, alignments, rows }
}

export function deleteTableColumn(table: GfmTableData, colIndex: number): GfmTableData {
  if (table.headers.length <= 1 || colIndex < 0 || colIndex >= table.headers.length) return table
  return {
    headers: table.headers.filter((_, idx) => idx !== colIndex),
    alignments: table.alignments.filter((_, idx) => idx !== colIndex),
    rows: table.rows.map(r => r.filter((_, idx) => idx !== colIndex)),
  }
}

export function setTableColumnAlignment(
  table: GfmTableData,
  colIndex: number,
  alignment: TableAlignment
): GfmTableData {
  if (colIndex < 0 || colIndex >= table.alignments.length) return table
  const alignments = [...table.alignments]
  alignments[colIndex] = alignments[colIndex] === alignment ? null : alignment
  return { ...table, alignments }
}
