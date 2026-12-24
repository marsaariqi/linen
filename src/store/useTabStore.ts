import { create } from 'zustand'
import { loadSession, saveSession, flushSession } from '../lib/storage'
import { writeTextFile, readTextFile } from '@tauri-apps/plugin-fs'
import { open, save } from '@tauri-apps/plugin-dialog'
import { revealItemInDir } from '@tauri-apps/plugin-opener'
import { basename } from '@tauri-apps/api/path'
import welcomeContent from '../Welcome.md?raw'

export interface TabData {
  id: string
  title: string
  content: string
  filePath: string | null
  isActive: boolean
  isDirty: number
}

export interface AppSettings {
  restoreLastSession: boolean
  theme: 'light' | 'dark' | 'system' | 'cat'
  viewMode: 'source' | 'split' | 'preview'
  sourceWrap: boolean
  editorLivePreview: boolean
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
}

export const SUPPORTED_TEXT_EXTENSIONS = ['md', 'markdown', 'mdx', 'txt']
export const MIN_FONT_SIZE = 10
export const MAX_FONT_SIZE = 32
export const DEFAULT_FONT_SIZE = 14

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
  editorLivePreview: false,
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

function normalizePathForCompare(p: string): string {
  const isWindows = typeof navigator !== 'undefined' && /win/i.test(navigator.userAgent)
  const normalized = p.replace(/\\/g, '/')
  return isWindows ? normalized.toLowerCase() : normalized
}

const openingPaths = new Set<string>()

interface TabStoreState {
  tabs: TabData[]
  settings: AppSettings
  isLoaded: boolean
  previewEditMode: boolean
  pendingClose: PendingCloseRequest | null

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
}

async function destroyNativeWindow() {
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window')
    await getCurrentWindow().destroy()
  } catch (e) {
    console.error('Failed to destroy window', e)
  }
}

export const useTabStore = create<TabStoreState>((set, get) => ({
  tabs: [],
  settings: defaultSettings,
  isLoaded: false,
  previewEditMode: false,
  pendingClose: null,

  addTab: () => {
    set((state) => {
      const tabs = [...deactivateAll(state.tabs), createBlankTab()]
      const settings = state.settings.viewMode === 'preview' ? { ...state.settings, viewMode: 'source' as const } : state.settings
      saveSession({ settings, openTabs: tabs })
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
      const content = await readTextFile(filePath)
      const fileName = await basename(filePath)

      set((state) => {
        const already = state.tabs.find(t => t.filePath && normalizePathForCompare(t.filePath) === key)
        if (already) {
          const tabs = state.tabs.map(t => ({ ...t, isActive: t.id === already.id }))
          saveSession({ settings: state.settings, openTabs: tabs })
          return { tabs }
        }

        const tabs = [
          ...deactivateAll(state.tabs),
          createBlankTab({ title: fileName, content, filePath, isDirty: 0 })
        ]
        saveSession({ settings: state.settings, openTabs: tabs })
        return { tabs }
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
    if (!force && tab.isDirty === 1) return false

    set((state) => {
      const wasActive = state.tabs.find(t => t.id === id)?.isActive
      const removedIndex = state.tabs.findIndex(t => t.id === id)
      let tabs = state.tabs.filter(t => t.id !== id)
      if (tabs.length > 0 && wasActive) {
        const nextIdx = Math.min(removedIndex, tabs.length - 1)
        tabs = tabs.map((t, i) => ({ ...t, isActive: i === nextIdx }))
      }
      if (tabs.length === 0 && state.settings.showWelcome) {
        tabs = [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })]
      }
      saveSession({ settings: state.settings, openTabs: tabs })
      return { tabs }
    })
    return true
  },

  closeAll: (force = false) => {
    if (!force && get().tabs.some(t => t.isDirty === 1)) return false
    set((state) => {
      const tabs = state.settings.showWelcome
        ? [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })]
        : []
      saveSession({ settings: state.settings, openTabs: tabs })
      return { tabs }
    })
    return true
  },

  closeOthers: (id, force = false) => {
    if (!force && get().tabs.some(t => t.id !== id && t.isDirty === 1)) return false
    set((state) => {
      const tabs = state.tabs.filter(t => t.id === id).map(t => ({ ...t, isActive: true }))
      saveSession({ settings: state.settings, openTabs: tabs })
      return { tabs }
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
    const { settings, tabs } = get()
    await flushSession({ settings, openTabs: tabs })
    if (!settings.restoreLastSession && tabs.some(t => t.isDirty === 1)) {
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
      const { settings, tabs } = get()
      await flushSession({ settings, openTabs: tabs })
      await destroyNativeWindow()
    }
  },

  savePendingClose: async () => {
    const req = get().pendingClose
    if (!req) return true

    if (req.type === 'single') {
      const saved = await get().saveTab(req.id)
      if (!saved) return false
      get().closeTab(req.id, true)
      set({ pendingClose: null })
      return true
    }

    const dirtyTabs = get().tabs.filter(t =>
      (req.type === 'all' || req.type === 'window' || t.id !== req.id) && t.isDirty === 1
    )

    for (const tab of dirtyTabs) {
      const saved = await get().saveTab(tab.id)
      if (!saved) {
        // User cancelled a save dialog: stop immediately and never discard unsaved tabs
        return false
      }
    }

    set({ pendingClose: null })
    if (req.type === 'others') {
      get().closeOthers(req.id, true)
    } else if (req.type === 'all') {
      get().closeAll(true)
    } else if (req.type === 'window') {
      const { settings, tabs } = get()
      await flushSession({ settings, openTabs: tabs })
      await destroyNativeWindow()
    }
    return true
  },

  updateTabContent: (id, content) => {
    set((state) => {
      const tabs = state.tabs.map(t => t.id === id ? { ...t, content, isDirty: 1 } : t)
      saveSession({ settings: state.settings, openTabs: tabs })
      return { tabs }
    })
  },

  setActiveTab: (id) => {
    set((state) => {
      const tabs = state.tabs.map(t => ({ ...t, isActive: t.id === id }))
      saveSession({ settings: state.settings, openTabs: tabs })
      return { tabs }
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
      const tabs = [...state.tabs]
      const [moved] = tabs.splice(fromIndex, 1)
      tabs.splice(toIndex, 0, moved)
      saveSession({ settings: state.settings, openTabs: tabs })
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

      saveSession({ settings, openTabs: tabs })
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
          defaultPath: tab.title
        })
      }
      if (path) {
        await writeTextFile(path, tab.content)
        const fileName = await basename(path)
        set((state) => {
          const tabs = state.tabs.map(t => t.id === id ? { ...t, filePath: path, title: fileName, isDirty: 0 } : t)
          flushSession({ settings: state.settings, openTabs: tabs })
          return { tabs }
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
        defaultPath: tab.filePath || tab.title
      })
      if (path) {
        await writeTextFile(path, tab.content)
        const fileName = await basename(path)
        set((state) => {
          const tabs = state.tabs.map(t => t.id === id ? { ...t, filePath: path, title: fileName, isDirty: 0 } : t)
          flushSession({ settings: state.settings, openTabs: tabs })
          return { tabs }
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
          fontSize: typeof rawSettings.fontSize === 'number'
            ? clampFontSize(rawSettings.fontSize)
            : DEFAULT_FONT_SIZE,
        }
        if ('splitView' in rawSettings && typeof rawSettings.splitView === 'boolean') {
          settings.viewMode = rawSettings.splitView ? 'split' : 'source'
        }
        delete (settings as unknown as Record<string, unknown>).splitView
        delete (settings as unknown as Record<string, unknown>).checkForUpdates

        const tabs = settings.restoreLastSession && session.openTabs?.length
          ? session.openTabs
          : (settings.showWelcome ? [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })] : [])

        set({ settings, tabs, isLoaded: true })
      } else {
        const tabs = defaultSettings.showWelcome ? [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })] : []
        set({ tabs, isLoaded: true })
      }
    } catch {
      const tabs = defaultSettings.showWelcome ? [createBlankTab({ title: 'Welcome.md', content: welcomeContent, isDirty: 0 })] : []
      set({ tabs, isLoaded: true })
    }
  },

  setPreviewEditMode: (mode) => set({ previewEditMode: mode }),
}))
