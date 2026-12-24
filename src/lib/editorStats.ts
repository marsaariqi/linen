import type { EditorState } from '@codemirror/state'
import type { CursorStats } from '../store/useTabStore'

export function extractCursorStats(state: EditorState): CursorStats {
  const head = state.selection.main.head
  const line = state.doc.lineAt(head)

  let selectedChars = 0
  let selectedWords = 0

  for (const range of state.selection.ranges) {
    if (range.empty) continue
    selectedChars += range.to - range.from
    const slice = state.doc.sliceString(range.from, range.to).trim()
    if (slice) {
      selectedWords += slice.split(/\s+/).length
    }
  }

  return {
    line: line.number,
    col: head - line.from + 1,
    selectedWords,
    selectedChars,
  }
}
