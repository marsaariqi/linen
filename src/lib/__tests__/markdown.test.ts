import { describe, it, expect } from 'vitest'
import {
  extractHeadings,
  extractPlainTextExcerpt,
  renderMarkdownToSanitizedHtml,
  renderPeleDiagram,
  toggleMarkdownTaskCheckbox,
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

  it('toggleMarkdownTaskCheckbox toggles exact task indices while skipping fenced code blocks', () => {
    const md = [
      '- [ ] First task',
      '```markdown',
      '- [ ] Fake checkbox inside code fence',
      '```',
      '  - [X] Nested done task',
      '> - [ ] Quoted task',
      '1. [ ] Ordered task',
    ].join('\n')

    const step1 = toggleMarkdownTaskCheckbox(md, 0, true)
    expect(step1).toContain('- [x] First task')
    expect(step1).toContain('- [ ] Fake checkbox inside code fence')

    const step2 = toggleMarkdownTaskCheckbox(step1, 1, false)
    expect(step2).toContain('  - [ ] Nested done task')

    const step3 = toggleMarkdownTaskCheckbox(step2, 2, true)
    expect(step3).toContain('> - [x] Quoted task')

    const step4 = toggleMarkdownTaskCheckbox(step3, 3, true)
    expect(step4).toContain('1. [x] Ordered task')

    // Out-of-bounds returns unchanged
    expect(toggleMarkdownTaskCheckbox(step4, 99, true)).toBe(step4)
  })

  it('toggleMarkdownTaskCheckbox preserves CRLF line endings', () => {
    const md = '- [ ] One\r\n- [x] Two'
    expect(toggleMarkdownTaskCheckbox(md, 0, true)).toBe('- [x] One\r\n- [x] Two')
  })
})
