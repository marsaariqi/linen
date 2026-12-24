import { describe, it, expect } from 'vitest'
import { deriveSmartTabTitle, getTabDisplayTitle, suggestSaveFileName } from '../tabTitle'

describe('tabTitle utilities', () => {
  it('prefers the first ATX heading outside code fences', () => {
    const md = [
      '```bash',
      '# comment in code block',
      '```',
      '',
      'Intro paragraph line',
      '# Release Notes for **v0.3.2**',
    ].join('\n')

    expect(deriveSmartTabTitle(md)).toBe('Release Notes for v0.3.2')
  })

  it('falls back to the first content line, stripping list prefixes while preserving identifiers', () => {
    const md = '1. Yes, `FUS_INV_SHORTAGE_TPL_010` works'
    expect(deriveSmartTabTitle(md, 40)).toBe('Yes, FUS_INV_SHORTAGE_TPL_010 works')
  })

  it('truncates long titles cleanly at word boundaries', () => {
    const md = 'Great preflight, answers to your questions about the deployment pipeline'
    const title = deriveSmartTabTitle(md, 36)
    expect(title).not.toBeNull()
    expect(title!.length).toBeLessThanOrEqual(36)
    expect(title!.endsWith('…')).toBe(true)
  })

  it('returns null for blank or rule-only content', () => {
    expect(deriveSmartTabTitle('   \n---\n   ')).toBeNull()
  })

  it('respects display title precedence: filePath > customTitle > non-default title > derived > Untitled.md', () => {
    expect(getTabDisplayTitle({
      title: 'notes.md',
      content: '# Ignored Heading',
      filePath: '/docs/notes.md',
      customTitle: 'Custom',
    })).toBe('notes.md')

    expect(getTabDisplayTitle({
      title: 'Untitled.md',
      content: '# Heading',
      filePath: null,
      customTitle: 'Sprint Scratchpad',
    })).toBe('Sprint Scratchpad')

    expect(getTabDisplayTitle({
      title: 'Welcome.md',
      content: '# Welcome',
      filePath: null,
    })).toBe('Welcome.md')

    expect(getTabDisplayTitle({
      title: 'Untitled.md',
      content: '## Quick Plan',
      filePath: null,
    })).toBe('Quick Plan')

    expect(getTabDisplayTitle({
      title: 'Untitled.md',
      content: '   ',
      filePath: null,
    })).toBe('Untitled.md')
  })

  it('suggests OS-safe default filenames with .md extension', () => {
    expect(suggestSaveFileName({
      title: 'Untitled.md',
      content: '# API: Read/Write <v2>?',
      filePath: null,
    })).toBe('API Read Write v2.md')

    expect(suggestSaveFileName({
      title: 'Untitled.md',
      content: '',
      filePath: null,
      customTitle: 'notes.txt',
    })).toBe('notes.txt')

    expect(suggestSaveFileName({
      title: 'doc.md',
      content: '# Anything',
      filePath: '/path/to/doc.md',
    })).toBe('/path/to/doc.md')
  })
})
