import { create } from 'zustand'
import { loadSession, saveSession, flushSession } from '../lib/storage'
import { writeTextFile, readTextFile, stat } from '@tauri-apps/plugin-fs'
import { open, save } from '@tauri-apps/plugin-dialog'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import { basename } from '@tauri-apps/api/path'
import { migrateTempImagesOnSave } from '../lib/imageAssets'
import { isValidThemeSetting } from '../lib/themes'
import type { ThemeSetting } from '../lib/themes'
import { getTabDisplayTitle, suggestSaveFileName } from '../lib/tabTitle'
import welcomeContent from '../Welcome.md?raw'

export interface TabData {
  id: string
  title: string
  content: string
  filePath: string | null
  isActive: boolean
  isDirty: number
  customTitle?: string
  pinned?: boolean
  lastModifiedMs?: number
  externallyModified?: boolean
}

export interface ClosedTabEntry {
  tab: TabData
  index: number
}

export interface CursorStats {
  line: number
  col: number
  selectedWords: number
  selectedChars: number
}

export interface AppSettings {
  restoreLastSession: boolean
  theme: ThemeSetting
  viewMode: 'source' | 'split' | 'preview'
  sourceWrap: boolean
  copyTableStyle: 'html' | 'markdown-codeblock'
  syncScroll: boolean
  showWelcome: boolean
  fontSize: number
}

export type PendingCloseRequest =
  | { type: 'single'; id: string }
  | { type: 'others'; id: string }
  | { type: 'all' }
  | { type: 'window' }

export interface SessionData {
  settings: AppSettings
  openTabs: TabData[]
  recentFiles?: string[]
  workspaceDir?: string | null
}

export const SUPPORTED_TEXT_EXTENSIONS = ['md', 'markdown', 'mdx', 'txt']
export const MIN_FONT_SIZE = 10
export const MAX_FONT_SIZE = 32
export const DEFAULT_FONT_SIZE = 14
export const MAX_RECENT_FILES = 10
export const MAX_CLOSED_TABS = 20

export function clampFontSize(size: number): number {
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)))
}

export function isSupportedDocumentPath(path: string): boolean {
  const lower = path.toLowerCase()
  return SUPPORTED_TEXT_EXTENSIONS.some(ext => lower.endsWith(`.${ext}`))
}

const defaultSettings: AppSettings = {
  restoreLastSession: true,
  theme: 'system',
  viewMode: 'split',
  sourceWrap: false,
  copyTableStyle: 'html',
  syncScroll: true,
  showWelcome: true,
  fontSize: DEFAULT_FONT_SIZE,
}

function createBlankTab(overrides?: Partial<TabData>): TabData {
  return {
    id: crypto.randomUUID(),
    title: 'Untitled.md',
    content: '',
    filePath: null,
    isActive: true,
    isDirty: 0,
    ...overrides
  }
}

function deactivateAll(tabs: TabData[]): TabData[] {
  return tabs.map(t => ({ ...t, isActive: false }))
}

function sortTabsPinnedFirst(tabs: TabData[]): TabData[] {
  const pinned = tabs.filter(t => t.pinned)
  const unpinned = tabs.filter(t => !t.pinned)
  return [...pinned, ...unpinned]
}

function shouldRecordClosedTab(tab: TabData): boolean {
  if (tab.filePath === null && tab.title === 'Welcome.md' && tab.isDirty === 0) {
    return false
  }
  if (tab.filePath === null && !tab.customTitle && tab.content.trim().length === 0 && tab.isDirty === 0) {
    return false
  }
  return true
}

function toClosedTabSnapshot(tab: TabData): TabData {
  return {
    id: tab.id,
    title: tab.title,
    content: tab.content,
    filePath: tab.filePath,
    isActive: false,
    isDirty: tab.isDirty,
    ...(tab.customTitle ? { customTitle: tab.customTitle } : {}),
    ...(tab.pinned ? { pinned: true } : {}),
    ...(tab.lastModifiedMs !== undefined ? { lastModifiedMs: tab.lastModifiedMs } : {}),
  }
}

function pushClosedTabs(existing: ClosedTabEntry[], entries: ClosedTabEntry[]): ClosedTabEntry[] {
  const recordable = entries.filter(e => shouldRecordClosedTab(e.tab))
  if (recordable.length === 0) return existing
  const next = [
    ...existing,
    ...recordable.map(e => ({ tab: toClosedTabSnapshot(e.tab), index: e.index })),
  ]
  return next.slice(-MAX_CLOSED_TABS)
}

function normalizePathForCompare(p: string): string {
  const isWindows = typeof navigator !== 'undefined' && /win/i.test(navigator.userAgent)
  const normalized = p.replace(/\\/g, '/')
  return isWindows ? normalized.toLowerCase() : normalized
}

function pushRecentPath(recentFiles: string[], filePath: string): string[] {
  const key = normalizePathForCompare(filePath)
  const filtered = recentFiles.filter(p => normalizePathForCompare(p) !== key)
  return [filePath, ...filtered].slice(0, MAX_RECENT_FILES)
}

async function getFileMtimeMs(filePath: string): Promise<number | undefined> {
  try {
    const info = await stat(filePath)
    return info.mtime ? info.mtime.getTime() : undefined
  } catch {
    return undefined
  }
}

const openingPaths = new Set<string>()
let statusNoticeTimer: ReturnType<typeof setTimeout> | null = null

interface TabStoreState {
  tabs: TabData[]
  settings: AppSettings
  recentFiles: string[]
  workspaceDir: string | null
  isLoaded: boolean
  previewEditMode: boolean
  pendingClose: PendingCloseRequest | null
  closedTabs: ClosedTabEntry[]
  cursorStats: CursorStats | null
  statusNotice: string | null

  addTab: () => void
  closeTab: (id: string, force?: boolean) => boolean
  closeAll: (force?: boolean) => boolean
  closeOthers: (id: string, force?: boolean) => boolean
  requestCloseTab: (id: string) => void
  requestCloseOthers: (id: string) => void
  requestCloseAll: () => void
  requestCloseWindow: () => Promise<boolean>
  cancelPendingClose: () => void
  discardPendingClose: () => Promise<void>
  savePendingClose: () => Promise<boolean>
  updateTabContent: (id: string, content: string) => void
  renameTab: (id: string, title: string) => void
  togglePinTab: (id: string) => void
  duplicateTab: (id: string) => void
  reopenClosedTab: () => boolean
  setActiveTab: (id: string) => void
  reorderTabs: (fromIndex: number, toIndex: number) => void
  updateSettings: (settings: Partial<AppSettings>) => void
  loadInitialSession: () => Promise<void>
  saveTab: (id: string) => Promise<boolean>
  saveTabAs: (id: string) => Promise<boolean>
  openFile: () => Promise<void>
  openFilePath: (path: string) => Promise<boolean>
  revealInExplorer: (id: string) => Promise<void>
  setPreviewEditMode: (mode: boolean) => void
  setCursorStats: (stats: CursorStats | null) => void
  showStatusNotice: (message: string, durationMs?: number) => void
  setWorkspaceDir: (dir: string | null) => void
  clearRecentFiles: () => void
  removeRecentFile: (path: string) => void
  checkExternalChanges: (tabId?: string) => Promise<void>
  reloadTabFromDisk: (id: string) => Promise<boolean>
  dismissExternalChange: (id: string) => Promise<void>
}

async function destroyNativeWindow() {
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    await getCurrentWindow().destroy()
  } catch (e) {
    console.error('Failed to destroy window', e)
  }
}

function buildSessionSnapshot(state: {
  settings: AppSettings
  tabs: TabData[]
  recentFiles: string[]
  workspaceDir: string | null
}): SessionData {
  return {
    settings: state.settings,
    openTabs: state.tabs.map((tab) => ({
      id: tab.id,
      title: tab.title,
      content: tab.content,
      filePath: tab.filePath,
      isActive: tab.isActive,
      isDirty: tab.isDirty,
      ...(tab.customTitle ? { customTitle: tab.customTitle } : {}),
      ...(tab.pinned ? { pinned: true } : {}),
      lastModifiedMs: tab.lastModifiedMs,
    })),
    recentFiles: state.recentFiles,
    workspaceDir: state.workspaceDir,
  }
}

export const useTabStore = create<TabStoreState>((set, get) => ({
  tabs: [],
  settings: defaultSettings,
  recentFiles: [],
  workspaceDir: null,
  isLoaded: false,
  previewEditMode: false,
  pendingClose: null,
  closedTabs: [],
  cursorStats: null,
  statusNotice: null,

  addTab: () => {
    set((state) => {
      const tabs = [...deactivateAll(state.tabs), createBlankTab()]
      const settings = state.settings.viewMode === 'preview' ? { ...state.settings, viewMode: 'source' as const } : state.settings
      saveSession(buildSessionSnapshot({ ...state, settings, tabs }))
      return { tabs, settings }
    })
  },

  openFilePath: async (filePath) => {
    const key = normalizePathForCompare(filePath)
    if (openingPaths.has(key)) return false

    const existing = get().tabs.find(t => t.filePath && normalizePathForCompare(t.filePath) === key)
    if (existing) {
      get().setActiveTab(existing.id)
      return true
    }

    openingPaths.add(key)
    try {
      const [content, fileName, lastModifiedMs] = await Promise.all([
        readTextFile(filePath),
        basename(filePath),
        getFileMtimeMs(filePath),
      ])

      set((state) => {
        const recentFiles = pushRecentPath(state.recentFiles, filePath)
        const already = state.tabs.find(t => t.filePath && normalizePathForCompare(t.filePath) === key)
        if (already) {
          const tabs = state.tabs.map(t => ({ ...t, isActive: t.id === already.id }))
          saveSession(buildSessionSnapshot({ ...state, tabs, recentFiles }))
          return { tabs, recentFiles }
        }

        const tabs = [
          ...deactivateAll(state.tabs),
          createBlankTab({
            title: fileName,
            content,
            filePath,
            isDirty: 0,
            lastModifiedMs,
            externallyModified: false,
          })
        ]
        saveSession(buildSessionSnapshot({ ...state, tabs, recentFiles }))
        return { tabs, recentFiles }
      })
      return true
    } catch (e) {
      console.error('Failed to open file path:', filePath, e)
      return false
    } finally {
      setTimeout(() => openingPaths.delete(key), 300)
    }
  },

  openFile: async () => {
    try {
      const selected = await open({
        multiple: true,
        filters: [
          { name: 'Markdown & Text', extensions: SUPPORTED_TEXT_EXTENSIONS },
        ]
      })
      if (!selected) return

      const paths = Array.isArray(selected) ? selected : [selected]
      for (const path of paths) {
        if (typeof path === 'string') {
          await get().openFilePath(path)
        }
      }
    } catch (e) {
      console.error('Failed to open file', e)
    }
  },

  closeTab: (id, force = false) => {
    const tab = get().tabs.find(t => t.id === id)
    if (!tab) return true
    if (!force && (tab.isDirty === 1 || tab.pinned)) return false

    set((state) => {
      const removedIndex = state.tabs.findIndex(t => t.id === id)
      const removedTab = removedIndex >= 0 ? state.tabs[removedIndex] : undefined
      const wasActive = removedTab?.isActive
      const closedTabs = removedTab
        ? pushClosedTabs(state.closedTabs, [{ tab: removedTab, index: removedIndex }])
        : state.closedTabs
      let tabs = state.tabs.filter(t => t.id !== id)
      if (tabs.length > 0 && wasActive) {
        const nextIdx = Math.min(removedIndex, tabs.length - 1)
        tabs = tabs.map((t, i) => ({ ...t, isActive: i === nextIdx }))
      }
      if (tabs.length === 0 && state.settings.showWelcome) {
        tabs = [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })]
      }
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs, closedTabs }
    })
    return true
  },

  closeAll: (force = false) => {
    const targets = get().tabs.filter(t => !t.pinned)
    if (targets.length === 0) return true
    if (!force && targets.some(t => t.isDirty === 1)) return false

    set((state) => {
      const closingEntries: ClosedTabEntry[] = []
      state.tabs.forEach((t, index) => {
        if (!t.pinned) closingEntries.push({ tab: t, index })
      })
      const closedTabs = pushClosedTabs(state.closedTabs, closingEntries)
      let tabs = state.tabs.filter(t => t.pinned)
      if (tabs.length > 0 && !tabs.some(t => t.isActive)) {
        tabs = tabs.map((t, i) => ({ ...t, isActive: i === 0 }))
      } else if (tabs.length === 0 && state.settings.showWelcome) {
        tabs = [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })]
      }
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs, closedTabs }
    })
    return true
  },

  closeOthers: (id, force = false) => {
    const targets = get().tabs.filter(t => t.id !== id && !t.pinned)
    if (targets.length === 0) {
      get().setActiveTab(id)
      return true
    }
    if (!force && targets.some(t => t.isDirty === 1)) return false

    set((state) => {
      const closingEntries: ClosedTabEntry[] = []
      state.tabs.forEach((t, index) => {
        if (t.id !== id && !t.pinned) closingEntries.push({ tab: t, index })
      })
      const closedTabs = pushClosedTabs(state.closedTabs, closingEntries)
      const tabs = state.tabs
        .filter(t => t.id === id || t.pinned)
        .map(t => ({ ...t, isActive: t.id === id }))
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs, closedTabs }
    })
    return true
  },

  requestCloseTab: (id) => {
    const closed = get().closeTab(id, false)
    if (!closed) {
      set({ pendingClose: { type: 'single', id } })
    }
  },

  requestCloseOthers: (id) => {
    const closed = get().closeOthers(id, false)
    if (!closed) {
      set({ pendingClose: { type: 'others', id } })
    }
  },

  requestCloseAll: () => {
    const closed = get().closeAll(false)
    if (!closed) {
      set({ pendingClose: { type: 'all' } })
    }
  },

  requestCloseWindow: async () => {
    const state = get()
    await flushSession(buildSessionSnapshot(state))
    if (!state.settings.restoreLastSession && state.tabs.some(t => t.isDirty === 1)) {
      set({ pendingClose: { type: 'window' } })
      return false
    }
    return true
  },

  cancelPendingClose: () => set({ pendingClose: null }),

  discardPendingClose: async () => {
    const req = get().pendingClose
    if (!req) return
    set({ pendingClose: null })

    if (req.type === 'single') {
      get().closeTab(req.id, true)
    } else if (req.type === 'others') {
      get().closeOthers(req.id, true)
    } else if (req.type === 'all') {
      get().closeAll(true)
    } else if (req.type === 'window') {
      await flushSession(buildSessionSnapshot(get()))
      await destroyNativeWindow()
    }
  },

  savePendingClose: async () => {
    const req = get().pendingClose
    if (!req) return true

    if (req.type === 'single') {
      const target = get().tabs.find(t => t.id === req.id)
      if (target && target.isDirty === 1) {
        const saved = await get().saveTab(req.id)
        if (!saved) return false
      }
      get().closeTab(req.id, true)
      set({ pendingClose: null })
      return true
    }

    const dirtyTabs = get().tabs.filter(t => {
      if (t.isDirty !== 1) return false
      if (req.type === 'window') return true
      if (req.type === 'all') return !t.pinned
      return t.id !== req.id && !t.pinned
    })

    for (const tab of dirtyTabs) {
      const saved = await get().saveTab(tab.id)
      if (!saved) {
        return false
      }
    }

    set({ pendingClose: null })
    if (req.type === 'others') {
      get().closeOthers(req.id, true)
    } else if (req.type === 'all') {
      get().closeAll(true)
    } else if (req.type === 'window') {
      await flushSession(buildSessionSnapshot(get()))
      await destroyNativeWindow()
    }
    return true
  },

  updateTabContent: (id, content) => {
    set((state) => {
      const tabs = state.tabs.map(t => t.id === id ? { ...t, content, isDirty: 1 } : t)
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs }
    })
  },

  renameTab: (id, title) => {
    set((state) => {
      const trimmed = title.trim()
      const tabs = state.tabs.map(t => {
        if (t.id !== id || t.filePath) return t
        return { ...t, customTitle: trimmed || undefined }
      })
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs }
    })
  },

  togglePinTab: (id) => {
    set((state) => {
      const target = state.tabs.find(t => t.id === id)
      if (!target) return state
      const toggled = state.tabs.map(t =>
        t.id === id ? { ...t, pinned: !t.pinned } : t
      )
      const tabs = sortTabsPinnedFirst(toggled)
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs }
    })
  },

  duplicateTab: (id) => {
    set((state) => {
      const sourceIndex = state.tabs.findIndex(t => t.id === id)
      if (sourceIndex === -1) return state
      const source = state.tabs[sourceIndex]
      const pinnedCount = state.tabs.filter(t => t.pinned).length
      const hasExplicitLabel = Boolean(
        source.filePath || source.customTitle?.trim() || (source.title && source.title !== 'Untitled.md')
      )
      const baseLabel = getTabDisplayTitle(source).replace(/\.(md|markdown|mdx|txt)$/i, '')
      const copyTab = createBlankTab({
        content: source.content,
        filePath: null,
        isActive: true,
        isDirty: source.content.length > 0 ? 1 : 0,
        customTitle: hasExplicitLabel ? `${baseLabel} (Copy)` : undefined,
      })

      const insertIndex = source.pinned ? pinnedCount : sourceIndex + 1
      const tabs = deactivateAll(state.tabs)
      tabs.splice(insertIndex, 0, copyTab)
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs }
    })
  },

  reopenClosedTab: () => {
    const stack = get().closedTabs
    if (stack.length === 0) return false

    let reopened = false
    set((state) => {
      if (state.closedTabs.length === 0) return state
      const closedTabs = state.closedTabs.slice(0, -1)
      const entry = state.closedTabs[state.closedTabs.length - 1]
      reopened = true

      if (entry.tab.filePath) {
        const key = normalizePathForCompare(entry.tab.filePath)
        const existing = state.tabs.find(t => t.filePath && normalizePathForCompare(t.filePath) === key)
        if (existing) {
          const tabs = state.tabs.map(t => ({ ...t, isActive: t.id === existing.id }))
          saveSession(buildSessionSnapshot({ ...state, tabs }))
          return { tabs, closedTabs }
        }
      }

      const restored: TabData = {
        ...entry.tab,
        id: state.tabs.some(t => t.id === entry.tab.id) ? crypto.randomUUID() : entry.tab.id,
        isActive: true,
        externallyModified: false,
      }

      const tabs = deactivateAll(state.tabs)
      const pinnedCount = tabs.filter(t => t.pinned).length
      const clampedIndex = restored.pinned
        ? Math.min(Math.max(0, entry.index), pinnedCount)
        : Math.min(Math.max(pinnedCount, entry.index), tabs.length)
      tabs.splice(clampedIndex, 0, restored)
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs, closedTabs }
    })

    return reopened
  },

  setActiveTab: (id) => {
    set((state) => {
      const tabs = state.tabs.map(t => ({ ...t, isActive: t.id === id }))
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs, cursorStats: null }
    })
  },

  reorderTabs: (fromIndex, toIndex) => {
    set((state) => {
      if (
        fromIndex === toIndex ||
        fromIndex < 0 ||
        toIndex < 0 ||
        fromIndex >= state.tabs.length ||
        toIndex >= state.tabs.length
      ) {
        return state
      }
      const pinnedCount = state.tabs.filter(t => t.pinned).length
      const movingPinned = Boolean(state.tabs[fromIndex]?.pinned)
      const targetIndex = movingPinned
        ? Math.min(Math.max(0, toIndex), Math.max(0, pinnedCount - 1))
        : Math.max(pinnedCount, Math.min(toIndex, state.tabs.length - 1))

      if (fromIndex === targetIndex) return state

      const tabs = [...state.tabs]
      const [moved] = tabs.splice(fromIndex, 1)
      tabs.splice(targetIndex, 0, moved)
      saveSession(buildSessionSnapshot({ ...state, tabs }))
      return { tabs }
    })
  },

  updateSettings: (newSettings) => {
    set((state) => {
      const nextFontSize = newSettings.fontSize !== undefined
        ? clampFontSize(newSettings.fontSize)
        : state.settings.fontSize
      const settings: AppSettings = {
        ...state.settings,
        ...newSettings,
        fontSize: nextFontSize,
      }
      let tabs = state.tabs

      if (newSettings.showWelcome === true && state.settings.showWelcome === false) {
        const welcomeIdx = tabs.findIndex(t => t.title === 'Welcome.md' && t.filePath === null)
        if (welcomeIdx === -1) {
          tabs = [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 }), ...deactivateAll(tabs)]
        } else {
          const welcomeTab = { ...tabs[welcomeIdx], isActive: true }
          tabs = [welcomeTab, ...deactivateAll(tabs.filter((_, i) => i !== welcomeIdx))]
        }
      }

      saveSession(buildSessionSnapshot({ ...state, settings, tabs }))
      return { settings, tabs }
    })
  },

  saveTab: async (id) => {
    const tab = get().tabs.find(t => t.id === id)
    if (!tab) return false
    try {
      let path = tab.filePath
      if (!path) {
        path = await save({
          filters: [{ name: 'Markdown', extensions: SUPPORTED_TEXT_EXTENSIONS }],
          defaultPath: suggestSaveFileName(tab)
        })
      }
      if (path) {
        const migratedContent = await migrateTempImagesOnSave(tab.content, path)
        await writeTextFile(path, migratedContent)
        const [fileName, lastModifiedMs] = await Promise.all([
          basename(path),
          getFileMtimeMs(path),
        ])
        set((state) => {
          const tabs = state.tabs.map(t =>
            t.id === id
              ? {
                  ...t,
                  content: migratedContent,
                  filePath: path,
                  title: fileName,
                  customTitle: undefined,
                  isDirty: 0,
                  lastModifiedMs,
                  externallyModified: false,
                }
              : t
          )
          const recentFiles = pushRecentPath(state.recentFiles, path)
          flushSession(buildSessionSnapshot({ ...state, tabs, recentFiles }))
          return { tabs, recentFiles }
        })
        return true
      }
    } catch (e) {
      console.error('Failed to save file', e)
    }
    return false
  },

  saveTabAs: async (id) => {
    const tab = get().tabs.find(t => t.id === id)
    if (!tab) return false
    try {
      const path = await save({
        filters: [{ name: 'Markdown', extensions: SUPPORTED_TEXT_EXTENSIONS }],
        defaultPath: suggestSaveFileName(tab)
      })
      if (path) {
        const migratedContent = await migrateTempImagesOnSave(tab.content, path)
        await writeTextFile(path, migratedContent)
        const [fileName, lastModifiedMs] = await Promise.all([
          basename(path),
          getFileMtimeMs(path),
        ])
        set((state) => {
          const tabs = state.tabs.map(t =>
            t.id === id
              ? {
                  ...t,
                  content: migratedContent,
                  filePath: path,
                  title: fileName,
                  customTitle: undefined,
                  isDirty: 0,
                  lastModifiedMs,
                  externallyModified: false,
                }
              : t
          )
          const recentFiles = pushRecentPath(state.recentFiles, path)
          flushSession(buildSessionSnapshot({ ...state, tabs, recentFiles }))
          return { tabs, recentFiles }
        })
        return true
      }
    } catch (e) {
      console.error('Failed to save file as', e)
    }
    return false
  },

  revealInExplorer: async (id) => {
    const tab = get().tabs.find(t => t.id === id)
    if (tab?.filePath) {
      try { await revealItemInDir(tab.filePath) } catch (e) { console.error('Failed to reveal file', e) }
    }
  },

  loadInitialSession: async () => {
    try {
      const session = await loadSession()
      if (session) {
        const rawSettings = session.settings as unknown as Record<string, unknown>
        const settings: AppSettings = {
          ...defaultSettings,
          ...session.settings,
          theme: isValidThemeSetting(rawSettings.theme) ? rawSettings.theme : defaultSettings.theme,
          fontSize: typeof rawSettings.fontSize === 'number'
            ? clampFontSize(rawSettings.fontSize)
            : DEFAULT_FONT_SIZE,
        }
        if ('splitView' in rawSettings && typeof rawSettings.splitView === 'boolean') {
          settings.viewMode = rawSettings.splitView ? 'split' : 'source'
        }
        delete (settings as unknown as Record<string, unknown>).splitView
        delete (settings as unknown as Record<string, unknown>).checkForUpdates
        delete (settings as unknown as Record<string, unknown>).editorLivePreview

        const tabs = settings.restoreLastSession && session.openTabs?.length
          ? sortTabsPinnedFirst(session.openTabs)
          : (settings.showWelcome ? [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })] : [])

        const recentFiles = Array.isArray(session.recentFiles)
          ? session.recentFiles.slice(0, MAX_RECENT_FILES)
          : []
        const workspaceDir = typeof session.workspaceDir === 'string' ? session.workspaceDir : null

        set({ settings, tabs, recentFiles, workspaceDir, isLoaded: true })
      } else {
        const tabs = defaultSettings.showWelcome ? [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })] : []
        set({ tabs, isLoaded: true })
      }
    } catch {
      const tabs = defaultSettings.showWelcome ? [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })] : []
      set({ tabs, isLoaded: true })
    }
  },

  setPreviewEditMode: (mode) => set({ previewEditMode: mode, cursorStats: null }),

  setCursorStats: (cursorStats) => set({ cursorStats }),

  showStatusNotice: (message, durationMs = 2000) => {
    if (statusNoticeTimer) clearTimeout(statusNoticeTimer)
    set({ statusNotice: message })
    statusNoticeTimer = setTimeout(() => {
      statusNoticeTimer = null
      set({ statusNotice: null })
    }, durationMs)
  },

  setWorkspaceDir: (dir) => {
    set((state) => {
      saveSession(buildSessionSnapshot({ ...state, workspaceDir: dir }))
      return { workspaceDir: dir }
    })
  },

  clearRecentFiles: () => {
    set((state) => {
      saveSession(buildSessionSnapshot({ ...state, recentFiles: [] }))
      return { recentFiles: [] }
    })
  },

  removeRecentFile: (filePath) => {
    set((state) => {
      const key = normalizePathForCompare(filePath)
      const recentFiles = state.recentFiles.filter(p => normalizePathForCompare(p) !== key)
      saveSession(buildSessionSnapshot({ ...state, recentFiles }))
      return { recentFiles }
    })
  },

  checkExternalChanges: async (tabId) => {
    const targets = tabId
      ? get().tabs.filter(t => t.id === tabId && t.filePath)
      : get().tabs.filter(t => t.isActive && t.filePath)

    for (const tab of targets) {
      if (!tab.filePath) continue
      const diskMtime = await getFileMtimeMs(tab.filePath)
      if (!diskMtime) continue

      if (!tab.lastModifiedMs) {
        // Seed mtime for legacy restored tabs without triggering a false alarm
        set((state) => ({
          tabs: state.tabs.map(t => t.id === tab.id ? { ...t, lastModifiedMs: diskMtime } : t)
        }))
        continue
      }

      if (diskMtime > tab.lastModifiedMs + 1000 && !tab.externallyModified) {
        set((state) => ({
          tabs: state.tabs.map(t => t.id === tab.id ? { ...t, externallyModified: true } : t)
        }))
      }
    }
  },

  reloadTabFromDisk: async (id) => {
    const tab = get().tabs.find(t => t.id === id)
    if (!tab?.filePath) return false
    try {
      const [content, lastModifiedMs] = await Promise.all([
        readTextFile(tab.filePath),
        getFileMtimeMs(tab.filePath),
      ])
      set((state) => {
        const tabs = state.tabs.map(t =>
          t.id === id
            ? { ...t, content, isDirty: 0, lastModifiedMs, externallyModified: false }
            : t
        )
        saveSession(buildSessionSnapshot({ ...state, tabs }))
        return { tabs }
      })
      return true
    } catch (e) {
      console.error('Failed to reload tab from disk', e)
      return false
    }
  },

  dismissExternalChange: async (id) => {
    const tab = get().tabs.find(t => t.id === id)
    if (!tab?.filePath) return
    const diskMtime = await getFileMtimeMs(tab.filePath)
    set((state) => ({
      tabs: state.tabs.map(t =>
        t.id === id
          ? { ...t, externallyModified: false, lastModifiedMs: diskMtime ?? t.lastModifiedMs }
          : t
      )
    }))
  },
}))
