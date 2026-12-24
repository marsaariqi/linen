import { describe, it, expect } from 'vitest'
import { htmlTableToGfmMarkdown, prepareRichHtmlForClipboard } from '../richCopy'

describe('richCopy Feishu-ready HTML preparation', () => {
  it('strips katex-mathml, UI buttons, and inlines light-theme styles for tables, code, and diagrams', async () => {
    const container = document.createElement('div')
    container.innerHTML = `
      <h1>Heading</h1>
      <p>Hello <span class="find-match-highlight">world</span></p>
      <span class="katex"><span class="katex-mathml">E=mc^2</span><span class="katex-html">E=mc²</span></span>
      <table>
        <thead><tr><th>Col A</th><th>Col B</th></tr></thead>
        <tbody><tr><td>Val 1</td><td>Val 2</td></tr></tbody>
      </table>
      <pre><code class="hljs"><span class="hljs-keyword">const</span> x = 1</code><button class="code-copy-btn linen-ui-only" data-copy-ignore="true">Copy</button></pre>
      <div class="pele-diagram"><svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"></svg></div>
    `

    const { html, plainText } = await prepareRichHtmlForClipboard(container, {
      rasterizeDiagrams: false,
      tableStyle: 'html',
    })

    expect(html).not.toContain('katex-mathml')
    expect(html).not.toContain('code-copy-btn')
    expect(html).not.toContain('find-match-highlight')
    expect(html).toContain('border-collapse:collapse')
    expect(html).toContain('background-color:#f6f8fa')
    expect(html).toContain('color:#d73a49') // hljs-keyword light color
    expect(html).toContain('--pele-bg:#ffffff')
    expect(plainText).toContain('Heading')
    expect(plainText).toContain('Hello world')
    expect(plainText).toContain('| Col A | Col B |')
    expect(plainText).not.toContain('Copy')
  })

  it('converts tables to Markdown code blocks when tableStyle is markdown-codeblock', async () => {
    const container = document.createElement('div')
    container.innerHTML = `
      <table>
        <thead><tr><th style="text-align:left">Name</th><th style="text-align:right">Score</th></tr></thead>
        <tbody><tr><td>Linen</td><td>100</td></tr></tbody>
      </table>
    `

    const table = container.querySelector('table') as HTMLTableElement
    const md = htmlTableToGfmMarkdown(table)
    expect(md).toContain('| Name  | Score |')
    expect(md).toContain('| :---- | ----: |')
    expect(md).toContain('| Linen | 100   |')

    const { html, plainText } = await prepareRichHtmlForClipboard(container, {
      rasterizeDiagrams: false,
      tableStyle: 'markdown-codeblock',
    })

    expect(html).not.toContain('<table')
    expect(html).toContain('<pre')
    expect(html).toContain('<code')
    expect(html).toContain('| Name  | Score |')
    expect(plainText).toContain('| Linen | 100   |')
  })
})
