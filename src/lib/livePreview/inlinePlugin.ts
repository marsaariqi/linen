import { ViewPlugin, Decoration, WidgetType } from '@codemirror/view'
import type { DecorationSet, EditorView, ViewUpdate } from '@codemirror/view'
import type { EditorState, Range } from '@codemirror/state'
import { syntaxTree } from '@codemirror/language'
import katex from 'katex'
import { livePreviewCallbacksFacet } from './blockField'

function selectionIntersects(state: EditorState, from: number, to: number): boolean {
  for (const r of state.selection.ranges) {
    if (r.from <= to && r.to >= from) return true
  }
  return false
}

function cursorOnLine(state: EditorState, lineFrom: number, lineTo: number): boolean {
  for (const r of state.selection.ranges) {
    if (r.from <= lineTo && r.to >= lineFrom) return true
  }
  return false
}

class CheckboxWidget extends WidgetType {
  readonly checked: boolean
  readonly from: number
  readonly to: number

  constructor(checked: boolean, from: number, to: number) {
    super()
    this.checked = checked
    this.from = from
    this.to = to
  }

  eq(other: CheckboxWidget): boolean {
    return other.checked === this.checked && other.from === this.from && other.to === this.to
  }

  ignoreEvent(): boolean {
    return false
  }

  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = this.checked
    input.className = 'cm-lp-checkbox'
    input.setAttribute('aria-label', this.checked ? 'Mark task incomplete' : 'Mark task complete')
    input.addEventListener('mousedown', (e) => {
      e.preventDefault()
      e.stopPropagation()
      const next = this.checked ? '[ ]' : '[x]'
      view.dispatch({
        changes: { from: this.from, to: this.to, insert: next },
      })
    })
    return input
  }
}

class InlineMathWidget extends WidgetType {
  readonly latex: string

  constructor(latex: string) {
    super()
    this.latex = latex
  }

  eq(other: InlineMathWidget): boolean {
    return other.latex === this.latex
  }

  toDOM(): HTMLElement {
    const span = document.createElement('span')
    span.className = 'cm-lp-math-inline'
    try {
      span.innerHTML = katex.renderToString(this.latex, {
        displayMode: false,
        throwOnError: false,
      })
    } catch {
      span.textContent = `$${this.latex}$`
    }
    return span
  }
}

const hideDecoration = Decoration.replace({})

const HEADING_CLASSES: Record<string, string> = {
  ATXHeading1: 'cm-lp-h1',
  ATXHeading2: 'cm-lp-h2',
  ATXHeading3: 'cm-lp-h3',
  ATXHeading4: 'cm-lp-h4',
  ATXHeading5: 'cm-lp-h5',
  ATXHeading6: 'cm-lp-h6',
}

function buildInlineDecorations(view: EditorView): DecorationSet {
  const { state } = view
  const decos: Array<Range<Decoration>> = []
  const skipInlineRanges: Array<{ from: number; to: number }> = []

  const isInsideSkipped = (from: number, to: number) =>
    skipInlineRanges.some(r => from >= r.from && to <= r.to)

  for (const { from: visFrom, to: visTo } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from: visFrom,
      to: visTo,
      enter(node) {
        const name = node.name

        // Skip tables handled by blockField when cursor is outside
        if (name === 'Table') {
          const lineStart = state.doc.lineAt(node.from).from
          const lineEnd = state.doc.lineAt(node.to).to
          if (!selectionIntersects(state, lineStart, lineEnd)) {
            skipInlineRanges.push({ from: lineStart, to: lineEnd })
            return false
          }
          return
        }

        // Style non-mermaid fenced code blocks cleanly while keeping direct CodeMirror editing
        if (name === 'FencedCode') {
          const lineStart = state.doc.lineAt(node.from).from
          const lineEnd = state.doc.lineAt(node.to).to
          skipInlineRanges.push({ from: lineStart, to: lineEnd })

          const infoNode = node.node.getChild('CodeInfo')
          const lang = infoNode ? state.sliceDoc(infoNode.from, infoNode.to).trim().toLowerCase() : ''
          if (lang === 'mermaid' && !selectionIntersects(state, lineStart, lineEnd)) {
            return false
          }

          const firstLine = state.doc.lineAt(node.from).number
          const lastLine = state.doc.lineAt(node.to).number
          for (let ln = firstLine; ln <= lastLine; ln++) {
            const line = state.doc.line(ln)
            const classes = ['cm-lp-codeblock-line']
            if (ln === firstLine) classes.push('cm-lp-codeblock-first')
            if (ln === lastLine) classes.push('cm-lp-codeblock-last')
            decos.push(Decoration.line({ class: classes.join(' ') }).range(line.from))
          }
          return false
        }

        // Headings
        if (name in HEADING_CLASSES) {
          const line = state.doc.lineAt(node.from)
          decos.push(Decoration.line({ class: HEADING_CLASSES[name] }).range(line.from))
          if (!cursorOnLine(state, line.from, line.to)) {
            const mark = node.node.getChild('HeaderMark')
            if (mark) {
              const hideTo = state.sliceDoc(mark.to, mark.to + 1) === ' ' ? mark.to + 1 : mark.to
              if (hideTo > mark.from) {
                decos.push(hideDecoration.range(mark.from, hideTo))
              }
            }
          }
          return
        }

        // Blockquotes
        if (name === 'Blockquote') {
          const firstLine = state.doc.lineAt(node.from).number
          const lastLine = state.doc.lineAt(node.to).number
          for (let ln = firstLine; ln <= lastLine; ln++) {
            const line = state.doc.line(ln)
            decos.push(Decoration.line({ class: 'cm-lp-blockquote' }).range(line.from))
          }
          return
        }

        if (name === 'QuoteMark') {
          const line = state.doc.lineAt(node.from)
          if (!cursorOnLine(state, line.from, line.to)) {
            const hideTo = state.sliceDoc(node.to, node.to + 1) === ' ' ? node.to + 1 : node.to
            decos.push(hideDecoration.range(node.from, hideTo))
          }
          return
        }

        // Task list checkboxes: always interactive!
        if (name === 'TaskMarker') {
          const text = state.sliceDoc(node.from, node.to)
          const checked = text === '[x]' || text === '[X]'
          const line = state.doc.lineAt(node.from)
          decos.push(
            Decoration.replace({
              widget: new CheckboxWidget(checked, node.from, node.to),
            }).range(node.from, node.to)
          )
          if (checked && node.to + 1 < line.to) {
            decos.push(Decoration.mark({ class: 'cm-lp-task-done' }).range(node.to + 1, line.to))
          }
          return
        }

        // Bold (**...**)
        if (name === 'StrongEmphasis') {
          decos.push(Decoration.mark({ class: 'cm-lp-bold' }).range(node.from, node.to))
          if (!selectionIntersects(state, node.from, node.to)) {
            const marks = node.node.getChildren('EmphasisMark')
            for (const mk of marks) {
              decos.push(hideDecoration.range(mk.from, mk.to))
            }
          }
          return
        }

        // Italic (*...*)
        if (name === 'Emphasis') {
          decos.push(Decoration.mark({ class: 'cm-lp-italic' }).range(node.from, node.to))
          if (!selectionIntersects(state, node.from, node.to)) {
            const marks = node.node.getChildren('EmphasisMark')
            for (const mk of marks) {
              decos.push(hideDecoration.range(mk.from, mk.to))
            }
          }
          return
        }

        // Strikethrough (~~...~~)
        if (name === 'Strikethrough') {
          decos.push(Decoration.mark({ class: 'cm-lp-strike' }).range(node.from, node.to))
          if (!selectionIntersects(state, node.from, node.to)) {
            const marks = node.node.getChildren('StrikethroughMark')
            for (const mk of marks) {
              decos.push(hideDecoration.range(mk.from, mk.to))
            }
          }
          return
        }

        // Inline Code (`...`)
        if (name === 'InlineCode') {
          skipInlineRanges.push({ from: node.from, to: node.to })
          decos.push(Decoration.mark({ class: 'cm-lp-code' }).range(node.from, node.to))
          if (!selectionIntersects(state, node.from, node.to)) {
            const marks = node.node.getChildren('CodeMark')
            for (const mk of marks) {
              decos.push(hideDecoration.range(mk.from, mk.to))
            }
          }
          return
        }

        // Markdown Links ([label](url))
        if (name === 'Link') {
          const urlNode = node.node.getChild('URL')
          const url = urlNode ? state.sliceDoc(urlNode.from, urlNode.to) : ''
          const marks = node.node.getChildren('LinkMark')
          if (marks.length >= 2 && urlNode) {
            const openBracket = marks[0]
            const closeBracket = marks[1]
            if (closeBracket.from > openBracket.to) {
              decos.push(
                Decoration.mark({
                  class: 'cm-lp-link',
                  attributes: {
                    'data-href': url,
                    title: `${url} (Click to open)`,
                  },
                }).range(openBracket.to, closeBracket.from)
              )
            }
            if (!selectionIntersects(state, node.from, node.to)) {
              decos.push(hideDecoration.range(openBracket.from, openBracket.to))
              decos.push(hideDecoration.range(closeBracket.from, node.to))
            }
          }
        }
      },
    })

    // Lightweight inline regex pass on visible lines for $math$, ~sub~, ^sup^
    const firstLine = state.doc.lineAt(visFrom).number
    const lastLine = state.doc.lineAt(visTo).number

    for (let ln = firstLine; ln <= lastLine; ln++) {
      const line = state.doc.line(ln)
      if (isInsideSkipped(line.from, line.to)) continue
      const text = line.text

      // Inline LaTeX: $...$ (single dollar, no leading/trailing space)
      const inlineMathRe = /(?<!\$)\$(?!\$|\s)([^$\n]+?)(?<!\s)\$(?!\$)/g
      let m: RegExpExecArray | null
      while ((m = inlineMathRe.exec(text)) !== null) {
        const from = line.from + m.index
        const to = from + m[0].length
        if (isInsideSkipped(from, to) || selectionIntersects(state, from, to)) continue
        decos.push(
          Decoration.replace({
            widget: new InlineMathWidget(m[1]),
          }).range(from, to)
        )
        skipInlineRanges.push({ from, to })
      }

      // Subscript (~text~, excluding ~~strikethrough~~)
      const subRe = /(?<!~)~(?!~|\s)([^~\n]+?)(?<!\s)~(?!~)/g
      while ((m = subRe.exec(text)) !== null) {
        const from = line.from + m.index
        const to = from + m[0].length
        if (isInsideSkipped(from, to)) continue
        decos.push(Decoration.mark({ class: 'cm-lp-sub' }).range(from, to))
        if (!selectionIntersects(state, from, to)) {
          decos.push(hideDecoration.range(from, from + 1))
          decos.push(hideDecoration.range(to - 1, to))
        }
      }

      // Superscript (^text^)
      const supRe = /(?<!\^)\^(?!\^|\s)([^^\n]+?)(?<!\s)\^(?!\^)/g
      while ((m = supRe.exec(text)) !== null) {
        const from = line.from + m.index
        const to = from + m[0].length
        if (isInsideSkipped(from, to)) continue
        decos.push(Decoration.mark({ class: 'cm-lp-sup' }).range(from, to))
        if (!selectionIntersects(state, from, to)) {
          decos.push(hideDecoration.range(from, from + 1))
          decos.push(hideDecoration.range(to - 1, to))
        }
      }
    }
  }

  return Decoration.set(decos, true)
}

export const livePreviewInlinePlugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet

    constructor(view: EditorView) {
      this.decorations = buildInlineDecorations(view)
    }

    update(update: ViewUpdate) {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildInlineDecorations(update.view)
      }
    }
  },
  {
    decorations: (v) => v.decorations,
    eventHandlers: {
      mousedown(event, view) {
        const target = event.target as HTMLElement | null
        const linkEl = target?.closest('.cm-lp-link') as HTMLElement | null
        if (!linkEl) return false
        const href = linkEl.getAttribute('data-href')
        if (!href) return false
        if ((href.startsWith('http://') || href.startsWith('https://')) && (event.ctrlKey || event.metaKey || event.detail === 1)) {
          // Only open external link if user holds Ctrl/Cmd OR clicks a collapsed link cleanly
          if (event.ctrlKey || event.metaKey) {
            event.preventDefault()
            const callbacks = view.state.facet(livePreviewCallbacksFacet)
            callbacks.onOpenExternalLink?.(href)
            return true
          }
        }
        return false
      },
    },
  }
)
