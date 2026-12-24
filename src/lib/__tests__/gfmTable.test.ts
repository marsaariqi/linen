import { describe, it, expect } from 'vitest'
import {
  addTableColumn,
  addTableRow,
  createEmptyGfmTable,
  deleteTableColumn,
  deleteTableRow,
  parseGfmTable,
  serializeGfmTable,
  setTableColumnAlignment,
} from '../gfmTable'

describe('gfmTable parser & serializer', () => {
  it('round-trips column alignments, escaped pipes, inline code pipes, and multiline cells without raw HTML tables', () => {
    const input = [
      '| Feature | Support | Notes |',
      '| :--- | :---: | ---: |',
      '| Pipes | A \\| B | `x | y` |',
      '| Multi | Line 1<br>Line 2 | Done |',
    ].join('\n')

    const parsed = parseGfmTable(input)
    expect(parsed).not.toBeNull()
    expect(parsed!.alignments).toEqual(['left', 'center', 'right'])
    expect(parsed!.rows[0]).toEqual(['Pipes', 'A | B', '`x | y`'])
    expect(parsed!.rows[1]).toEqual(['Multi', 'Line 1\nLine 2', 'Done'])

    const output = serializeGfmTable(parsed!)
    expect(output).not.toContain('<table')
    expect(output).toContain('A \\| B')
    expect(output).toContain('`x | y`')
    expect(output).toContain('Line 1<br>Line 2')

    const reparsed = parseGfmTable(output)
    expect(reparsed).toEqual(parsed)
  })

  it('supports adding/deleting rows and columns and toggling alignment cleanly', () => {
    const base = parseGfmTable(createEmptyGfmTable(2, 2))!
    expect(base.headers).toEqual(['Header 1', 'Header 2'])
    expect(base.rows).toHaveLength(1)

    const withRow = addTableRow(base, 0)
    expect(withRow.rows).toHaveLength(2)

    const withCol = addTableColumn(withRow, 0)
    expect(withCol.headers).toHaveLength(3)
    expect(withCol.rows[0]).toHaveLength(3)

    const aligned = setTableColumnAlignment(withCol, 1, 'center')
    expect(aligned.alignments[1]).toBe('center')
    const toggledOff = setTableColumnAlignment(aligned, 1, 'center')
    expect(toggledOff.alignments[1]).toBeNull()

    const trimmedRow = deleteTableRow(aligned, 1)
    expect(trimmedRow.rows).toHaveLength(1)

    const trimmedCol = deleteTableColumn(trimmedRow, 1)
    expect(trimmedCol.headers).toHaveLength(2)

    const serialized = serializeGfmTable(trimmedCol)
    expect(serialized).not.toContain('<table')
    expect(parseGfmTable(serialized)).toEqual(trimmedCol)
  })
})
