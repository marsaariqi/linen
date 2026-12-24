import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockSave = vi.fn()
const mockWriteTextFile = vi.fn()
const mockReadTextFile = vi.fn()
const mockStat = vi.fn()

vi.mock('@tauri-apps/plugin-fs', () => ({
  writeTextFile: (...args: unknown[]) => mockWriteTextFile(...args),
  readTextFile: (...args: unknown[]) => mockReadTextFile(...args),
  stat: (...args: unknown[]) => mockStat(...args),
  exists: vi.fn().mockResolvedValue(false),
  mkdir: vi.fn().mockResolvedValue(undefined),
  writeFile: vi.fn().mockResolvedValue(undefined),
  copyFile: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@tauri-apps/plugin-dialog', () => ({
  open: vi.fn().mockResolvedValue(null),
  save: (...args: unknown[]) => mockSave(...args),
}))

vi.mock('@tauri-apps/plugin-opener', () => ({
  revealItemInDir: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('@tauri-apps/api/path', () => ({
  appDataDir: vi.fn().mockResolvedValue('/mock-appdata'),
  join: vi.fn(async (...parts: string[]) => parts.join('/')),
  dirname: vi.fn(async (p: string) => p.split('/').slice(0, -1).join('/')),
  basename: vi.fn(async (p: string) => p.replace(/\\/g, '/').split('/').pop() || p),
}))

vi.mock('../../lib/storage', () => ({
  loadSession: vi.fn().mockResolvedValue(null),
  saveSession: vi.fn(),
  flushSession: vi.fn().mockResolvedValue(undefined),
}))

import {
  useTabStore,
  clampFontSize,
  isSupportedDocumentPath,
  MAX_RECENT_FILES,
} from '../useTabStore'

describe('useTabStore safety & state management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useTabStore.setState({
      tabs: [],
      recentFiles: [],
      workspaceDir: null,
      pendingClose: null,
      isLoaded: true,
      settings: {
        restoreLastSession: true,
        theme: 'system',
        viewMode: 'split',
        sourceWrap: false,
        editorLivePreview: false,
        syncScroll: true,
        showWelcome: false,
        fontSize: 14,
      },
    })
  })

  it('clamps font size and validates supported file extensions', () => {
    expect(clampFontSize(4)).toBe(10)
    expect(clampFontSize(99)).toBe(32)
    expect(clampFontSize(16.4)).toBe(16)

    expect(isSupportedDocumentPath('notes.md')).toBe(true)
    expect(isSupportedDocumentPath('doc.MARKDOWN')).toBe(true)
    expect(isSupportedDocumentPath('page.mdx')).toBe(true)
    expect(isSupportedDocumentPath('readme.txt')).toBe(true)
    expect(isSupportedDocumentPath('image.png')).toBe(false)
  })

  it('blocks dirty tab close without force and aborts closeAll if user cancels a Save dialog', async () => {
    const store = useTabStore.getState()
    store.addTab()
    store.addTab()
    const [tab1, tab2] = useTabStore.getState().tabs
    store.updateTabContent(tab1.id, 'unsaved 1')
    store.updateTabContent(tab2.id, 'unsaved 2')

    // Dirty tab cannot close without force
    expect(store.closeTab(tab1.id, false)).toBe(false)

    // Requesting closeAll sets pendingClose
    store.requestCloseAll()
    expect(useTabStore.getState().pendingClose).toEqual({ type: 'all' })

    // User saves first tab, then cancels Save dialog on second tab
    mockSave.mockResolvedValueOnce('/tmp/first.md').mockResolvedValueOnce(null)
    mockWriteTextFile.mockResolvedValue(undefined)
    mockStat.mockResolvedValue({ mtime: new Date(1000) })

    const completed = await useTabStore.getState().savePendingClose()
    expect(completed).toBe(false)
    // Both tabs MUST remain open (second tab was NOT discarded!)
    expect(useTabStore.getState().tabs).toHaveLength(2)
    expect(useTabStore.getState().tabs[0].isDirty).toBe(0)
    expect(useTabStore.getState().tabs[1].isDirty).toBe(1)
  })

  it('reorders tabs cleanly and caps recentFiles at MAX_RECENT_FILES', async () => {
    const store = useTabStore.getState()
    store.addTab()
    store.addTab()
    store.addTab()
    const idsBefore = useTabStore.getState().tabs.map(t => t.id)

    store.reorderTabs(0, 2)
    expect(useTabStore.getState().tabs.map(t => t.id)).toEqual([
      idsBefore[1],
      idsBefore[2],
      idsBefore[0],
    ])

    mockReadTextFile.mockResolvedValue('# Hello')
    mockStat.mockResolvedValue({ mtime: new Date(5000) })

    for (let i = 0; i < MAX_RECENT_FILES + 3; i++) {
      await useTabStore.getState().openFilePath(`/docs/file-${i}.md`)
    }
    expect(useTabStore.getState().recentFiles).toHaveLength(MAX_RECENT_FILES)
    expect(useTabStore.getState().recentFiles[0]).toBe(`/docs/file-${MAX_RECENT_FILES + 2}.md`)
  })
})
