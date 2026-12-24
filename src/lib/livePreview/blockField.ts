import { StateField, RangeSetBuilder, Facet } from '@codemirror/state'
import type { EditorState, Range } from '@codemirror/state'
import { Decoration, EditorView, WidgetType } from '@codemirror/view'
import type { DecorationSet } from '@codemirror/view'
import { syntaxTree } from '@codemirror/language'
import katex from 'katex'
import { escapeHtml, renderPeleDiagram } from '../markdown'
import {
  addTableColumn,
  addTableRow,
  deleteTableColumn,
  deleteTableRow,
  parseGfmTable,
  serializeGfmTable,
  setTableColumnAlignment,
} from '../gfmTable'
import type { GfmTableData, TableAlignment } from '../gfmTable'

export interface LivePreviewCallbacks {
  onOpenExternalLink?: (url: string) => void
  resolveImageUrl?: (src: string) => string
}

export const livePreviewCallbacksFacet = Facet.define<LivePreviewCallbacks, LivePreviewCallbacks>({
  combine: (values) => values[values.length - 1] ?? {},
})

let pendingTableFocus: { from: number; row: number; col: number } | null = null

function selectionIntersects(state: EditorState, from: number, to: number): boolean {
  for (const r of state.selection.ranges) {
    if (r.from <= to && r.to >= from) return true
  }
  return false
}

function autoResizeTextarea(ta: HTMLTextAreaElement) {
  ta.style.height = 'auto'
  ta.style.height = `${Math.max(22, ta.scrollHeight)}px`
}

class TableWidget extends WidgetType {
  readonly rawText: string
  readonly from: number
  readonly to: number

  constructor(rawText: string, from: number, to: number) {
    super()
    this.rawText = rawText
    this.from = from
    this.to = to
  }

  eq(other: TableWidget): boolean {
    return other.rawText === this.rawText && other.from === this.from && other.to === this.to
  }

  ignoreEvent(event: Event): boolean {
    const type = event.type
    return (
      type === 'mousedown' ||
      type === 'mouseup' ||
      type === 'click' ||
      type === 'dblclick' ||
      type === 'keydown' ||
      type === 'keyup' ||
      type === 'keypress' ||
      type === 'input' ||
      type === 'focus' ||
      type === 'blur' ||
      type === 'paste' ||
      type === 'cut' ||
      type === 'copy'
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const parsed = parseGfmTable(this.rawText)
    const wrapper = document.createElement('div')
    wrapper.className = 'cm-lp-table-wrapper'

    if (!parsed) {
      wrapper.textContent = this.rawText
      return wrapper
    }

    let working: GfmTableData = {
      headers: [...parsed.headers],
      alignments: [...parsed.alignments],
      rows: parsed.rows.map(r => [...r]),
    }

    let activeCell = { row: -1, col: 0 }
    let currentRaw = this.rawText
    const rangeFrom = this.from
    const rangeTo = this.to

    const commit = (nextData: GfmTableData, focusTarget?: { row: number; col: number }) => {
      const nextMd = serializeGfmTable(nextData)
      if (focusTarget) {
        pendingTableFocus = { from: rangeFrom, row: focusTarget.row, col: focusTarget.col }
      }
      if (nextMd === currentRaw) {
        if (focusTarget) {
          const targetEl = wrapper.querySelector<HTMLTextAreaElement>(
            `textarea[data-row="${focusTarget.row}"][data-col="${focusTarget.col}"]`
          )
          targetEl?.focus()
          pendingTableFocus = null
        }
        return
      }
      // Compute live document range via posAtDOM so edits stay accurate even if lines above changed
      const docLen = view.state.doc.length
      let liveFrom = Math.min(rangeFrom, docLen)
      try {
        const domPos = view.posAtDOM(wrapper)
        if (domPos >= 0 && domPos + currentRaw.length <= docLen) {
          if (view.state.sliceDoc(domPos, domPos + currentRaw.length) === currentRaw) {
            liveFrom = domPos
          }
        }
      } catch {
        // Fallback to captured rangeFrom
      }
      const liveTo = Math.min(liveFrom + currentRaw.length, docLen)
      if (focusTarget) {
        pendingTableFocus = { from: liveFrom, row: focusTarget.row, col: focusTarget.col }
      }
      currentRaw = nextMd
      view.dispatch({
        changes: { from: liveFrom, to: liveTo, insert: nextMd },
      })
    }

    // Toolbar above the table
    const toolbar = document.createElement('div')
    toolbar.className = 'cm-lp-table-toolbar'

    const makeBtn = (label: string, title: string, onClick: () => void, isActive = false) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = isActive ? 'cm-lp-table-btn is-active' : 'cm-lp-table-btn'
      btn.textContent = label
      btn.title = title
      btn.addEventListener('mousedown', (e) => {
        e.preventDefault() // keep current cell state clean before committing
        e.stopPropagation()
        onClick()
      })
      return btn
    }

    const alignButtons: Record<'left' | 'center' | 'right', HTMLButtonElement> = {
      left: makeBtn('L', 'Align column left', () => {
        working = setTableColumnAlignment(working, activeCell.col, 'left')
        commit(working, activeCell)
      }),
      center: makeBtn('C', 'Align column center', () => {
        working = setTableColumnAlignment(working, activeCell.col, 'center')
        commit(working, activeCell)
      }),
      right: makeBtn('R', 'Align column right', () => {
        working = setTableColumnAlignment(working, activeCell.col, 'right')
        commit(working, activeCell)
      }),
    }

    const syncAlignHighlights = () => {
      const colAlign: TableAlignment = working.alignments[activeCell.col] ?? null
      alignButtons.left.classList.toggle('is-active', colAlign === 'left')
      alignButtons.center.classList.toggle('is-active', colAlign === 'center')
      alignButtons.right.classList.toggle('is-active', colAlign === 'right')
    }

    toolbar.appendChild(makeBtn('+ Row', 'Add row below', () => {
      const insertAfter = activeCell.row >= 0 ? activeCell.row : working.rows.length - 1
      working = addTableRow(working, insertAfter)
      const nextRow = Math.min(insertAfter + 1, working.rows.length - 1)
      commit(working, { row: nextRow, col: activeCell.col })
    }))

    toolbar.appendChild(makeBtn('− Row', 'Delete active row', () => {
      if (working.rows.length === 0) return
      const targetRow = activeCell.row >= 0 ? activeCell.row : working.rows.length - 1
      working = deleteTableRow(working, targetRow)
      commit(working, { row: Math.min(targetRow, working.rows.length - 1), col: activeCell.col })
    }))

    const sep1 = document.createElement('span')
    sep1.className = 'cm-lp-table-sep'
    toolbar.appendChild(sep1)

    toolbar.appendChild(makeBtn('+ Col', 'Add column to the right', () => {
      working = addTableColumn(working, activeCell.col)
      commit(working, { row: activeCell.row, col: activeCell.col + 1 })
    }))

    toolbar.appendChild(makeBtn('− Col', 'Delete active column', () => {
      if (working.headers.length <= 1) return
      working = deleteTableColumn(working, activeCell.col)
      commit(working, { row: activeCell.row, col: Math.max(0, activeCell.col - 1) })
    }))

    const sep2 = document.createElement('span')
    sep2.className = 'cm-lp-table-sep'
    toolbar.appendChild(sep2)

    toolbar.appendChild(alignButtons.left)
    toolbar.appendChild(alignButtons.center)
    toolbar.appendChild(alignButtons.right)

    const spacer = document.createElement('span')
    spacer.style.flex = '1'
    toolbar.appendChild(spacer)

    toolbar.appendChild(makeBtn('</> Raw', 'Edit raw Markdown table syntax', () => {
      commit(working)
      requestAnimationFrame(() => {
        const pos = Math.min(rangeFrom + 2, view.state.doc.length)
        view.dispatch({ selection: { anchor: pos } })
        view.focus()
      })
    }))

    wrapper.appendChild(toolbar)

    // Scrollable HTML table container
    const scrollBox = document.createElement('div')
    scrollBox.className = 'cm-lp-table-scroll'

    const tableEl = document.createElement('table')
    tableEl.className = 'cm-lp-table'

    const createCellTextarea = (
      initialValue: string,
      rowIdx: number,
      colIdx: number,
      alignment: TableAlignment
    ) => {
      const ta = document.createElement('textarea')
      ta.rows = 1
      ta.value = initialValue
      ta.className = 'cm-lp-table-input'
      ta.dataset.row = String(rowIdx)
      ta.dataset.col = String(colIdx)
      ta.placeholder = rowIdx === -1 ? `Header ${colIdx + 1}` : ''
      if (alignment) ta.style.textAlign = alignment

      ta.addEventListener('focus', () => {
        activeCell = { row: rowIdx, col: colIdx }
        wrapper.classList.add('is-focused')
        syncAlignHighlights()
        autoResizeTextarea(ta)
      })

      ta.addEventListener('input', () => {
        if (rowIdx === -1) {
          working.headers[colIdx] = ta.value
        } else {
          working.rows[rowIdx][colIdx] = ta.value
        }
        autoResizeTextarea(ta)
      })

      ta.addEventListener('blur', () => {
        // Delay slightly so toolbar mousedown or intra-table focus moves settle cleanly
        requestAnimationFrame(() => {
          if (!wrapper.contains(document.activeElement)) {
            wrapper.classList.remove('is-focused')
            commit(working)
          }
        })
      })

      ta.addEventListener('keydown', (e) => {
        const mod = e.ctrlKey || e.metaKey
        if (mod && e.key.toLowerCase() === 's') {
          // Commit pending cell edit before global Ctrl+S saves to disk
          commit(working)
          return
        }

        if (e.key === 'Escape') {
          e.preventDefault()
          commit(working)
          const exitPos = Math.min(rangeTo + 1, view.state.doc.length)
          view.dispatch({ selection: { anchor: exitPos } })
          view.focus()
          return
        }

        if (e.key === 'Tab') {
          e.preventDefault()
          const totalCols = working.headers.length
          const totalBodyRows = working.rows.length
          let nextRow = rowIdx
          let nextCol = e.shiftKey ? colIdx - 1 : colIdx + 1

          if (nextCol >= totalCols) {
            nextCol = 0
            nextRow = rowIdx + 1
          } else if (nextCol < 0) {
            nextCol = totalCols - 1
            nextRow = rowIdx - 1
          }

          if (nextRow < -1) {
            commit(working)
            view.dispatch({ selection: { anchor: Math.max(0, rangeFrom - 1) } })
            view.focus()
            return
          }

          if (nextRow >= totalBodyRows) {
            // Auto-append a new row on Tab past last cell
            working = addTableRow(working)
            commit(working, { row: working.rows.length - 1, col: 0 })
            return
          }

          const nextEl = wrapper.querySelector<HTMLTextAreaElement>(
            `textarea[data-row="${nextRow}"][data-col="${nextCol}"]`
          )
          if (nextEl) {
            nextEl.focus()
            nextEl.select()
          }
          return
        }

        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          const nextRow = rowIdx + 1
          if (nextRow >= working.rows.length) {
            working = addTableRow(working)
            commit(working, { row: working.rows.length - 1, col: colIdx })
            return
          }
          const nextEl = wrapper.querySelector<HTMLTextAreaElement>(
            `textarea[data-row="${nextRow}"][data-col="${colIdx}"]`
          )
          if (nextEl) {
            nextEl.focus()
          }
        }
        // Shift+Enter naturally inserts '\n' inside textarea, which serializes cleanly to '<br>'!
      })

      requestAnimationFrame(() => autoResizeTextarea(ta))
      return ta
    }

    // Header row
    const thead = document.createElement('thead')
    const headTr = document.createElement('tr')
    working.headers.forEach((cellVal, colIdx) => {
      const th = document.createElement('th')
      const align = working.alignments[colIdx]
      if (align) th.style.textAlign = align
      th.appendChild(createCellTextarea(cellVal, -1, colIdx, align))
      headTr.appendChild(th)
    })
    thead.appendChild(headTr)
    tableEl.appendChild(thead)

    // Body rows
    const tbody = document.createElement('tbody')
    working.rows.forEach((row, rowIdx) => {
      const tr = document.createElement('tr')
      row.forEach((cellVal, colIdx) => {
        const td = document.createElement('td')
        const align = working.alignments[colIdx]
        if (align) td.style.textAlign = align
        td.appendChild(createCellTextarea(cellVal, rowIdx, colIdx, align))
        tr.appendChild(td)
      })
      tbody.appendChild(tr)
    })
    tableEl.appendChild(tbody)

    scrollBox.appendChild(tableEl)
    wrapper.appendChild(scrollBox)
    syncAlignHighlights()

    // Restore cell focus after a structural commit (e.g. + Row, + Col, Tab append)
    if (pendingTableFocus && pendingTableFocus.from === rangeFrom) {
      const target = pendingTableFocus
      pendingTableFocus = null
      requestAnimationFrame(() => {
        const el = wrapper.querySelector<HTMLTextAreaElement>(
          `textarea[data-row="${target.row}"][data-col="${target.col}"]`
        )
        el?.focus()
      })
    }

    return wrapper
  }
}

class PeleDiagramWidget extends WidgetType {
  readonly code: string
  readonly blockFrom: number
  readonly isLivePreviewBelow: boolean

  constructor(code: string, blockFrom: number, isLivePreviewBelow = false) {
    super()
    this.code = code
    this.blockFrom = blockFrom
    this.isLivePreviewBelow = isLivePreviewBelow
  }

  eq(other: PeleDiagramWidget): boolean {
    return (
      other.code === this.code &&
      other.blockFrom === this.blockFrom &&
      other.isLivePreviewBelow === this.isLivePreviewBelow
    )
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement('div')
    wrapper.className = this.isLivePreviewBelow
      ? 'cm-lp-diagram cm-lp-diagram-live pele-diagram'
      : 'cm-lp-diagram pele-diagram'

    const rendered = renderPeleDiagram(this.code, `lp-pele-${this.blockFrom}`)
    if (rendered.ok) {
      wrapper.innerHTML = rendered.svg
    } else {
      wrapper.innerHTML = `<div class="cm-lp-diagram-error"><strong>Diagram error:</strong> ${escapeHtml(rendered.error)}</div>`
    }

    if (!this.isLivePreviewBelow) {
      const editBtn = document.createElement('button')
      editBtn.type = 'button'
      editBtn.className = 'cm-lp-widget-edit-btn'
      editBtn.textContent = '</> Edit'
      editBtn.title = 'Edit Mermaid diagram source'
      editBtn.addEventListener('mousedown', (e) => {
        e.preventDefault()
        e.stopPropagation()
        const pos = Math.min(this.blockFrom + 3, view.state.doc.length)
        view.dispatch({ selection: { anchor: pos } })
        view.focus()
      })
      wrapper.appendChild(editBtn)
    }

    return wrapper
  }
}

class MathBlockWidget extends WidgetType {
  readonly latex: string
  readonly from: number

  constructor(latex: string, from: number) {
    super()
    this.latex = latex
    this.from = from
  }

  eq(other: MathBlockWidget): boolean {
    return other.latex === this.latex && other.from === this.from
  }

  toDOM(view: EditorView): HTMLElement {
    const wrapper = document.createElement('div')
    wrapper.className = 'cm-lp-math-block'
    try {
      wrapper.innerHTML = katex.renderToString(this.latex.trim(), {
        displayMode: true,
        throwOnError: false,
      })
    } catch {
      wrapper.textContent = this.latex
    }
    wrapper.title = 'Click to edit LaTeX'
    wrapper.addEventListener('mousedown', (e) => {
      e.preventDefault()
      const pos = Math.min(this.from + 2, view.state.doc.length)
      view.dispatch({ selection: { anchor: pos } })
      view.focus()
    })
    return wrapper
  }
}

class HrWidget extends WidgetType {
  eq(): boolean {
    return true
  }

  toDOM(): HTMLElement {
    const hr = document.createElement('hr')
    hr.className = 'cm-lp-hr'
    return hr
  }
}

class ImageWidget extends WidgetType {
  readonly src: string
  readonly alt: string
  readonly from: number
  readonly resolvedUrl: string

  constructor(src: string, alt: string, from: number, resolvedUrl: string) {
    super()
    this.src = src
    this.alt = alt
    this.from = from
    this.resolvedUrl = resolvedUrl
  }

  eq(other: ImageWidget): boolean {
    return other.resolvedUrl === this.resolvedUrl && other.alt === this.alt && other.from === this.from
  }

  toDOM(view: EditorView): HTMLElement {
    const figure = document.createElement('figure')
    figure.className = 'cm-lp-image-figure'
    figure.title = 'Click to edit image Markdown'

    const img = document.createElement('img')
    img.src = this.resolvedUrl
    img.alt = this.alt
    img.className = 'cm-lp-image'
    figure.appendChild(img)

    if (this.alt) {
      const cap = document.createElement('figcaption')
      cap.className = 'cm-lp-image-caption'
      cap.textContent = this.alt
      figure.appendChild(cap)
    }

    figure.addEventListener('mousedown', (e) => {
      e.preventDefault()
      const pos = Math.min(this.from + 2, view.state.doc.length)
      view.dispatch({ selection: { anchor: pos } })
      view.focus()
    })
    return figure
  }
}

function buildBlockDecorations(state: EditorState): DecorationSet {
  const callbacks = state.facet(livePreviewCallbacksFacet)
  const ranges: Array<Range<Decoration>> = []
  const occupied: Array<{ from: number; to: number }> = []

  const overlapsOccupied = (from: number, to: number) =>
    occupied.some(r => from <= r.to && to >= r.from)

  syntaxTree(state).iterate({
    enter(node) {
      if (node.name === 'Table') {
        const lineStart = state.doc.lineAt(node.from).from
        const lineEnd = state.doc.lineAt(node.to).to
        occupied.push({ from: lineStart, to: lineEnd })
        if (!selectionIntersects(state, lineStart, lineEnd)) {
          const raw = state.sliceDoc(lineStart, lineEnd)
          if (parseGfmTable(raw)) {
            ranges.push(
              Decoration.replace({
                widget: new TableWidget(raw, lineStart, lineEnd),
                block: true,
              }).range(lineStart, lineEnd)
            )
          }
        }
        return false
      }

      if (node.name === 'FencedCode') {
        const lineStart = state.doc.lineAt(node.from).from
        const lineEnd = state.doc.lineAt(node.to).to
        occupied.push({ from: lineStart, to: lineEnd })

        const infoNode = node.node.getChild('CodeInfo')
        const lang = infoNode ? state.sliceDoc(infoNode.from, infoNode.to).trim().toLowerCase() : ''

        if (lang === 'mermaid') {
          const textNode = node.node.getChild('CodeText')
          const code = textNode ? state.sliceDoc(textNode.from, textNode.to) : ''
          if (!selectionIntersects(state, lineStart, lineEnd)) {
            ranges.push(
              Decoration.replace({
                widget: new PeleDiagramWidget(code, lineStart, false),
                block: true,
              }).range(lineStart, lineEnd)
            )
          } else if (code.trim()) {
            // While actively editing Mermaid source, show a live preview directly beneath the fence
            ranges.push(
              Decoration.widget({
                widget: new PeleDiagramWidget(code, lineStart, true),
                block: true,
                side: 1,
              }).range(lineEnd)
            )
          }
        }
        return false
      }

      if (node.name === 'HorizontalRule') {
        const lineStart = state.doc.lineAt(node.from).from
        const lineEnd = state.doc.lineAt(node.to).to
        occupied.push({ from: lineStart, to: lineEnd })
        if (!selectionIntersects(state, lineStart, lineEnd)) {
          ranges.push(
            Decoration.replace({
              widget: new HrWidget(),
              block: true,
            }).range(lineStart, lineEnd)
          )
        }
        return false
      }

      if (node.name === 'Image') {
        const line = state.doc.lineAt(node.from)
        // Render standalone block image when the image is the only content on its line
        if (line.text.trim() === state.sliceDoc(node.from, node.to).trim()) {
          occupied.push({ from: line.from, to: line.to })
          if (!selectionIntersects(state, line.from, line.to)) {
            const rawImg = state.sliceDoc(node.from, node.to)
            const match = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(rawImg)
            if (match) {
              const alt = match[1]
              const src = match[2].trim()
              const resolved = callbacks.resolveImageUrl ? callbacks.resolveImageUrl(src) : src
              ranges.push(
                Decoration.replace({
                  widget: new ImageWidget(src, alt, line.from, resolved),
                  block: true,
                }).range(line.from, line.to)
              )
            }
          }
        }
      }
    },
  })

  // Scan for $$...$$ display math blocks outside fenced code / tables
  const docText = state.doc.toString()
  const blockMathRegex = /\$\$([\s\S]+?)\$\$/g
  let m: RegExpExecArray | null
  while ((m = blockMathRegex.exec(docText)) !== null) {
    const start = m.index
    const end = m.index + m[0].length
    const startLine = state.doc.lineAt(start)
    const endLine = state.doc.lineAt(end)

    // Only treat as block math when $$ occupies whole lines (or standalone single-line $$...$$)
    const beforeOnLine = docText.slice(startLine.from, start).trim()
    const afterOnLine = docText.slice(end, endLine.to).trim()
    if (beforeOnLine.length > 0 || afterOnLine.length > 0) continue

    if (overlapsOccupied(startLine.from, endLine.to)) continue
    occupied.push({ from: startLine.from, to: endLine.to })

    if (!selectionIntersects(state, startLine.from, endLine.to)) {
      ranges.push(
        Decoration.replace({
          widget: new MathBlockWidget(m[1], startLine.from),
          block: true,
        }).range(startLine.from, endLine.to)
      )
    }
  }

  // Sort deterministically by (from, startSide) and build DecorationSet
  ranges.sort((a, b) => a.from - b.from || a.value.startSide - b.value.startSide)
  const builder = new RangeSetBuilder<Decoration>()
  for (const r of ranges) {
    builder.add(r.from, r.to, r.value)
  }
  return builder.finish()
}

export const livePreviewBlockField = StateField.define<DecorationSet>({
  create(state) {
    return buildBlockDecorations(state)
  },
  update(decos, tr) {
    if (tr.docChanged || tr.selection) {
      return buildBlockDecorations(tr.state)
    }
    return decos
  },
  provide: (field) => EditorView.decorations.from(field),
})
