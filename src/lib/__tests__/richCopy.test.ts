import { describe, it, expect } from 'vitest'
import { prepareRichHtmlForClipboard } from '../richCopy'

describe('richCopy Feishu-ready HTML preparation', () => {
  it('strips katex-mathml, UI buttons, and inlines light-theme styles for tables, code, and diagrams', async () => {
    const container = document.createElement('div')
    container.innerHTML = `
      <h1>Heading</h1>
      <p>Hello <span class="find-match-highlight">world</span></p>
      <span class="katex"><span class="katex-mathml">E=mc^2</span><span class="katex-html">E=mc²</span></span>
      <table>
        <thead><tr><th>Col A</th></tr></thead>
        <tbody><tr><td>Val 1</td></tr></tbody>
      </table>
      <pre><code class="hljs"><span class="hljs-keyword">const</span> x = 1</code><button class="code-copy-btn linen-ui-only" data-copy-ignore="true">Copy</button></pre>
      <div class="pele-diagram"><svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"></svg></div>
    `

    const { html, plainText } = await prepareRichHtmlForClipboard(container, {
      rasterizeDiagrams: false,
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
    expect(plainText).not.toContain('Copy')
  })
})
