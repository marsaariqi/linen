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
import type { TabData } from '../useTabStore'

function makeTab(overrides: Partial<TabData> = {}): TabData {
  return {
    id: crypto.randomUUID(),
    title: 'Untitled.md',
    content: '',
    filePath: null,
    isActive: false,
    isDirty: 0,
    ...overrides,
  }
}

describe('useTabStore safety & state management', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useTabStore.setState({
      tabs: [],
      recentFiles: [],
      closedTabs: [],
      workspaceDir: null,
      pendingClose: null,
      cursorStats: null,
      statusNotice: null,
      isLoaded: true,
      settings: {
        restoreLastSession: true,
        theme: 'system',
        viewMode: 'split',
        sourceWrap: false,
        copyTableStyle: 'html',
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

  it('renames unsaved tabs and ignores rename on saved file tabs', () => {
    const unsaved = makeTab({ id: 'u1', content: '# Draft', isActive: true })
    const saved = makeTab({ id: 's1', title: 'real.md', filePath: '/docs/real.md' })
    useTabStore.setState({ tabs: [unsaved, saved] })

    useTabStore.getState().renameTab('u1', 'My Scratchpad')
    useTabStore.getState().renameTab('s1', 'Should Not Change')

    const tabs = useTabStore.getState().tabs
    expect(tabs[0].customTitle).toBe('My Scratchpad')
    expect(tabs[1].customTitle).toBeUndefined()

    // Clearing custom title reverts to auto-title
    useTabStore.getState().renameTab('u1', '   ')
    expect(useTabStore.getState().tabs[0].customTitle).toBeUndefined()
  })

  it('groups pinned tabs on the left and keeps reorderTabs within pinned/unpinned regions', () => {
    const t1 = makeTab({ id: 't1', title: 'one.md', isActive: true })
    const t2 = makeTab({ id: 't2', title: 'two.md' })
    const t3 = makeTab({ id: 't3', title: 'three.md' })
    useTabStore.setState({ tabs: [t1, t2, t3] })

    useTabStore.getState().togglePinTab('t3')
    expect(useTabStore.getState().tabs.map(t => t.id)).toEqual(['t3', 't1', 't2'])
    expect(useTabStore.getState().tabs[0].pinned).toBe(true)

    // Attempt to drag unpinned tab t2 into pinned slot 0 -> clamped to index 1
    useTabStore.getState().reorderTabs(2, 0)
    expect(useTabStore.getState().tabs.map(t => t.id)).toEqual(['t3', 't2', 't1'])

    // Attempt to drag pinned tab t3 into unpinned slot 2 -> clamped to index 0
    useTabStore.getState().reorderTabs(0, 2)
    expect(useTabStore.getState().tabs.map(t => t.id)).toEqual(['t3', 't2', 't1'])
  })

  it('prompts on closing a clean pinned tab and preserves pinned tabs during closeOthers/closeAll', () => {
    const pinnedClean = makeTab({ id: 'p1', content: 'Pinned note', pinned: true, isDirty: 0 })
    const regular1 = makeTab({ id: 'r1', content: 'Note 1', isActive: true, isDirty: 0 })
    const regular2 = makeTab({ id: 'r2', content: 'Note 2', isDirty: 0 })
    useTabStore.setState({ tabs: [pinnedClean, regular1, regular2] })

    // Direct closeTab without force returns false for pinned tab
    expect(useTabStore.getState().closeTab('p1', false)).toBe(false)
    useTabStore.getState().requestCloseTab('p1')
    expect(useTabStore.getState().pendingClose).toEqual({ type: 'single', id: 'p1' })
    useTabStore.getState().cancelPendingClose()

    // closeOthers preserves pinnedClean and r1
    expect(useTabStore.getState().closeOthers('r1')).toBe(true)
    expect(useTabStore.getState().tabs.map(t => t.id)).toEqual(['p1', 'r1'])

    // closeAll preserves pinnedClean
    expect(useTabStore.getState().closeAll()).toBe(true)
    expect(useTabStore.getState().tabs.map(t => t.id)).toEqual(['p1'])
    expect(useTabStore.getState().tabs[0].isActive).toBe(true)
  })

  it('duplicates a tab as an unpinned copy after its source', () => {
    const pinned = makeTab({ id: 'p1', title: 'spec.md', filePath: '/docs/spec.md', content: '# Spec', pinned: true, isActive: true })
    const other = makeTab({ id: 'r1', title: 'other.md', content: 'Other' })
    useTabStore.setState({ tabs: [pinned, other] })

    useTabStore.getState().duplicateTab('p1')
    const tabs = useTabStore.getState().tabs
    expect(tabs).toHaveLength(3)
    expect(tabs[0].id).toBe('p1')
    expect(tabs[1].filePath).toBeNull()
    expect(tabs[1].pinned).toBeUndefined()
    expect(tabs[1].content).toBe('# Spec')
    expect(tabs[1].customTitle).toBe('spec (Copy)')
    expect(tabs[1].isActive).toBe(true)
  })

  it('reopens recently closed tabs at their prior position via Ctrl+Shift+T stack', () => {
    const t1 = makeTab({ id: 't1', content: 'Alpha', isActive: true })
    const t2 = makeTab({ id: 't2', content: 'Beta', customTitle: 'Beta Tab' })
    const t3 = makeTab({ id: 't3', content: 'Gamma' })
    useTabStore.setState({ tabs: [t1, t2, t3] })

    expect(useTabStore.getState().closeTab('t2', true)).toBe(true)
    expect(useTabStore.getState().tabs.map(t => t.id)).toEqual(['t1', 't3'])
    expect(useTabStore.getState().closedTabs).toHaveLength(1)

    expect(useTabStore.getState().reopenClosedTab()).toBe(true)
    const restored = useTabStore.getState().tabs
    expect(restored.map(t => t.id)).toEqual(['t1', 't2', 't3'])
    expect(restored[1].isActive).toBe(true)
    expect(restored[1].customTitle).toBe('Beta Tab')
    expect(useTabStore.getState().closedTabs).toHaveLength(0)
  })
})
