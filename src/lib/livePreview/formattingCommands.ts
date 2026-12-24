import type { EditorView } from '@codemirror/view'
import { undo, redo } from '@codemirror/commands'
import { createEmptyGfmTable } from '../gfmTable'

/**
 * Toggles an inline Markdown wrapper (e.g. **, *, ~~, `, ~, ^) around the current selection.
 */
export function toggleInlineWrap(view: EditorView, marker: string): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  const len = marker.length
  const selected = state.sliceDoc(from, to)

  // Check if selection itself is wrapped
  if (selected.length >= len * 2 && selected.startsWith(marker) && selected.endsWith(marker)) {
    const unwrapped = selected.slice(len, selected.length - len)
    view.dispatch({
      changes: { from, to, insert: unwrapped },
      selection: { anchor: from, head: from + unwrapped.length },
    })
    view.focus()
    return true
  }

  // Check if immediately surrounded by markers
  const before = from >= len ? state.sliceDoc(from - len, from) : ''
  const after = to + len <= state.doc.length ? state.sliceDoc(to, to + len) : ''
  if (before === marker && after === marker) {
    view.dispatch({
      changes: [
        { from: from - len, to: from, insert: '' },
        { from: to, to: to + len, insert: '' },
      ],
      selection: { anchor: from - len, head: to - len },
    })
    view.focus()
    return true
  }

  // Wrap selection (or insert pair and place cursor inside)
  const insert = `${marker}${selected}${marker}`
  view.dispatch({
    changes: { from, to, insert },
    selection: selected.length > 0
      ? { anchor: from + len, head: from + len + selected.length }
      : { anchor: from + len },
  })
  view.focus()
  return true
}

/**
 * Toggles or switches an ATX heading prefix (#, ##, ###) on the active line.
 */
export function toggleHeading(view: EditorView, level: 1 | 2 | 3): boolean {
  const { state } = view
  const line = state.doc.lineAt(state.selection.main.from)
  const targetPrefix = `${'#'.repeat(level)} `
  const existing = /^(#{1,6})\s+/.exec(line.text)

  if (existing) {
    if (existing[1].length === level) {
      // Remove heading prefix
      view.dispatch({
        changes: { from: line.from, to: line.from + existing[0].length, insert: '' },
      })
    } else {
      // Replace heading level
      view.dispatch({
        changes: { from: line.from, to: line.from + existing[0].length, insert: targetPrefix },
      })
    }
  } else {
    view.dispatch({
      changes: { from: line.from, to: line.from, insert: targetPrefix },
    })
  }
  view.focus()
  return true
}

/**
 * Toggles a line prefix (e.g. "- ", "1. ", "- [ ] ", "> ") across selected lines.
 */
export function toggleLinePrefix(view: EditorView, prefix: string): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  const startLine = state.doc.lineAt(from).number
  const endLine = state.doc.lineAt(to).number

  const changes: Array<{ from: number; to: number; insert: string }> = []
  let allHavePrefix = true

  for (let n = startLine; n <= endLine; n++) {
    const line = state.doc.line(n)
    if (!line.text.startsWith(prefix)) {
      allHavePrefix = false
      break
    }
  }

  for (let n = startLine; n <= endLine; n++) {
    const line = state.doc.line(n)
    if (allHavePrefix) {
      changes.push({ from: line.from, to: line.from + prefix.length, insert: '' })
    } else {
      const insertPrefix = prefix === '1. ' ? `${n - startLine + 1}. ` : prefix
      changes.push({ from: line.from, to: line.from, insert: insertPrefix })
    }
  }

  view.dispatch({ changes })
  view.focus()
  return true
}

export function insertCodeBlock(view: EditorView, lang = ''): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  const selected = state.sliceDoc(from, to)
  const line = state.doc.lineAt(from)
  const needsLeadingNewline = from > line.from
  const prefix = `${needsLeadingNewline ? '\n' : ''}\`\`\`${lang}\n`
  const suffix = '\n```\n'
  const insert = `${prefix}${selected}${suffix}`

  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + prefix.length, head: from + prefix.length + selected.length },
  })
  view.focus()
  return true
}

export function insertHorizontalRule(view: EditorView): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  const line = state.doc.lineAt(from)
  const prefix = line.text.trim().length > 0 ? '\n\n' : ''
  const insert = `${prefix}---\n\n`
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
  })
  view.focus()
  return true
}

export function insertLink(view: EditorView, url: string, fallbackLabel = 'link'): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  const selected = state.sliceDoc(from, to)
  const label = selected || fallbackLabel
  const insert = `[${label}](${url})`
  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + 1, head: from + 1 + label.length },
  })
  view.focus()
  return true
}

export function insertGfmTable(view: EditorView, rows: number, cols: number): boolean {
  const { state } = view
  const { from, to } = state.selection.main
  const line = state.doc.lineAt(from)
  const prefix = line.text.trim().length > 0 ? '\n\n' : ''
  const tableMd = createEmptyGfmTable(rows, cols)
  const insert = `${prefix}${tableMd}\n\n`

  view.dispatch({
    changes: { from, to, insert },
    selection: { anchor: from + insert.length },
  })
  view.focus()
  return true
}

export function runUndo(view: EditorView): boolean {
  const ok = undo(view)
  view.focus()
  return ok
}

export function runRedo(view: EditorView): boolean {
  const ok = redo(view)
  view.focus()
  return ok
}

export interface ActiveFormattingState {
  h1: boolean
  h2: boolean
  h3: boolean
  bold: boolean
  italic: boolean
  strike: boolean
  code: boolean
  sub: boolean
  sup: boolean
  bulletList: boolean
  orderedList: boolean
  taskList: boolean
  blockquote: boolean
}

export function getActiveFormattingState(view: EditorView | null): ActiveFormattingState {
  const empty: ActiveFormattingState = {
    h1: false,
    h2: false,
    h3: false,
    bold: false,
    italic: false,
    strike: false,
    code: false,
    sub: false,
    sup: false,
    bulletList: false,
    orderedList: false,
    taskList: false,
    blockquote: false,
  }
  if (!view) return empty

  const { state } = view
  const { from, to } = state.selection.main
  const line = state.doc.lineAt(from).text
  const aroundFrom = Math.max(0, from - 2)
  const aroundTo = Math.min(state.doc.length, to + 2)
  const around = state.sliceDoc(aroundFrom, aroundTo)

  return {
    h1: /^#\s+/.test(line),
    h2: /^##\s+/.test(line),
    h3: /^###\s+/.test(line),
    bold: around.startsWith('**') && around.endsWith('**'),
    italic: /^(\*|_)[^*_].*\1$/.test(state.sliceDoc(Math.max(0, from - 1), Math.min(state.doc.length, to + 1))),
    strike: around.startsWith('~~') && around.endsWith('~~'),
    code: state.sliceDoc(Math.max(0, from - 1), Math.min(state.doc.length, to + 1)).startsWith('`'),
    sub: state.sliceDoc(Math.max(0, from - 1), Math.min(state.doc.length, to + 1)).startsWith('~') && !around.startsWith('~~'),
    sup: state.sliceDoc(Math.max(0, from - 1), Math.min(state.doc.length, to + 1)).startsWith('^'),
    bulletList: /^\s*[-*+]\s+(?!\[[ xX]\])/.test(line),
    orderedList: /^\s*\d+\.\s+/.test(line),
    taskList: /^\s*[-*+]\s+\[[ xX]\]\s+/.test(line),
    blockquote: /^\s*>\s?/.test(line),
  }
}
