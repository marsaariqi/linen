import { describe, it, expect } from 'vitest'
import { THEMES, isValidThemeSetting, resolveTheme } from '../themes'

describe('theme registry', () => {
  it('contains unique theme IDs across both light and dark modes', () => {
    const ids = THEMES.map(t => t.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(THEMES.some(t => t.mode === 'light')).toBe(true)
    expect(THEMES.some(t => t.mode === 'dark')).toBe(true)
  })

  it('resolves system theme based on OS polarity and falls back safely on unknown values', () => {
    expect(resolveTheme('system', false).id).toBe('light')
    expect(resolveTheme('system', true).id).toBe('dark')
    expect(resolveTheme('tokyo-night', false).mode).toBe('dark')
    expect(resolveTheme('catppuccin-latte', true).mode).toBe('light')
    expect(isValidThemeSetting('vesper')).toBe(true)
    expect(isValidThemeSetting('nonexistent-theme')).toBe(false)
  })
})
