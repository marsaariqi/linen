import { describe, it, expect } from 'vitest'
import {
  extractHeadings,
  extractPlainTextExcerpt,
  hasRawHtmlTags,
  renderMarkdownToSanitizedHtml,
  renderPeleDiagram,
} from '../markdown'

describe('markdown utilities', () => {
  it('extractHeadings skips # comments inside fenced code blocks and tracks duplicate occurrences', () => {
    const md = [
      '# Title',
      '```python',
      '# not a heading',
      '## also not a heading',
      '```',
      '## Setup',
      '~~~bash',
      '# shell comment',
      '~~~',
      '## Setup',
      '### Details ###',
    ].join('\n')

    const headings = extractHeadings(md)
    expect(headings).toEqual([
      { level: 1, text: 'Title', occurrence: 0, line: 1 },
      { level: 2, text: 'Setup', occurrence: 0, line: 6 },
      { level: 2, text: 'Setup', occurrence: 1, line: 10 },
      { level: 3, text: 'Details', occurrence: 0, line: 11 },
    ])
  })

  it('hasRawHtmlTags ignores code blocks, inline code generics, and autolinks', () => {
    const safeMd = [
      'Visit <https://example.com> or <test@example.com>.',
      'Inline code: `Array<string>` and `<div>`.',
      '```ts',
      'const map: Map<string, Array<number>> = new Map()',
      '```',
    ].join('\n')

    expect(hasRawHtmlTags(safeMd)).toBe(false)
    expect(hasRawHtmlTags('<details><summary>More</summary></details>')).toBe(true)
  })

  it('renderMarkdownToSanitizedHtml renders GFM, sub/sup/del, and strips XSS vectors', async () => {
    const md = 'H~2~O and E=mc^2^ ~~old~~ <img src="x" onerror="alert(1)"><script>evil()</script>'
    const html = await renderMarkdownToSanitizedHtml(md)

    expect(html).toContain('<sub>2</sub>')
    expect(html).toContain('<sup>2</sup>')
    expect(html).toContain('<del>old</del>')
    expect(html).not.toContain('<script')
    expect(html).not.toContain('onerror')
  })

  it('renderPeleDiagram synchronously renders valid Mermaid to SVG and catches invalid syntax', () => {
    const valid = renderPeleDiagram('flowchart TD\n  A[Start] --> B[End]', 'test-1')
    expect(valid.ok).toBe(true)
    if (valid.ok) {
      expect(valid.svg).toContain('<svg')
      expect(valid.svg).toContain('pele')
    }

    const empty = renderPeleDiagram('   ')
    expect(empty.ok).toBe(false)

    const invalid = renderPeleDiagram('not a valid mermaid syntax %%%')
    expect(invalid.ok).toBe(false)
  })

  it('extractPlainTextExcerpt strips markdown noise and base64 image blobs', () => {
    const md = [
      '# Welcome to **Linen**',
      '',
      '![Hero](data:image/png;base64,AAAAABBBBBCCCCC)',
      '- [x] Fast [Mermaid](https://pele.run) rendering',
      '> Clean excerpt text',
    ].join('\n')

    const excerpt = extractPlainTextExcerpt(md, 4, 200)
    expect(excerpt).toContain('Welcome to Linen')
    expect(excerpt).toContain('[Image: Hero]')
    expect(excerpt).not.toContain('data:image/png')
    expect(excerpt).toContain('Fast Mermaid rendering')
    expect(excerpt).toContain('Clean excerpt text')
  })
})
