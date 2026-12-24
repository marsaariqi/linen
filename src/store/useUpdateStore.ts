import { create } from 'zustand'
import { check } from '@tauri-apps/plugin-updater'
import type { Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { flushSession } from '../lib/storage'

export type UpdateStatus =
  | 'idle'
  | 'checking'
  | 'available'
  | 'up-to-date'
  | 'downloading'
  | 'error'

let activeUpdateHandle: Update | null = null
let checkInFlight = false

async function releaseUpdateHandle() {
  if (activeUpdateHandle) {
    const prev = activeUpdateHandle
    activeUpdateHandle = null
    await prev.close().catch(() => {})
  }
}

interface UpdateStoreState {
  status: UpdateStatus
  availableVersion: string | null
  canInstallInApp: boolean
  releaseUrl: string | null
  downloadProgress: number | null
  message: string

  checkForUpdate: (options?: { silent?: boolean }) => Promise<void>
  installUpdate: () => Promise<void>
}

export const useUpdateStore = create<UpdateStoreState>((set, get) => ({
  status: 'idle',
  availableVersion: null,
  canInstallInApp: false,
  releaseUrl: null,
  downloadProgress: null,
  message: '',

  checkForUpdate: async (options) => {
    const silent = options?.silent ?? false
    const currentStatus = get().status
    if (checkInFlight || currentStatus === 'checking' || currentStatus === 'downloading') return

    checkInFlight = true
    const currentVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0'

    try {
      if (!silent) {
        set({
          status: 'checking',
          message: '',
          releaseUrl: null,
          downloadProgress: null,
        })
      }

      await releaseUpdateHandle()

      // Primary: native Tauri in-app updater (signed latest.json on GitHub Releases)
      try {
        const update = await check()
        if (update) {
          activeUpdateHandle = update
          set({
            status: 'available',
            availableVersion: update.version,
            canInstallInApp: true,
            releaseUrl: null,
            downloadProgress: null,
            message: `v${update.version} available (current v${currentVersion})`,
          })
        } else if (!silent) {
          set({
            status: 'up-to-date',
            availableVersion: null,
            canInstallInApp: false,
            releaseUrl: null,
            message: 'You are on the latest version.',
          })
        }
        return
      } catch {
        if (silent) return
        // Manual check falls back to GitHub Releases API (e.g. dev mode or unsigned release)
      }

      try {
        const res = await fetch('https://api.github.com/repos/marsaariqi/linen/releases/latest')
        if (!res.ok) throw new Error('Failed to fetch release')
        const data = (await res.json()) as { tag_name?: string; html_url?: string }
        const latest = data.tag_name?.replace(/^v/, '') ?? null
        if (latest && latest !== currentVersion) {
          set({
            status: 'available',
            availableVersion: latest,
            canInstallInApp: false,
            releaseUrl: data.html_url ?? 'https://github.com/marsaariqi/linen/releases/latest',
            message: `v${latest} available (current v${currentVersion})`,
          })
        } else {
          set({
            status: 'up-to-date',
            availableVersion: null,
            canInstallInApp: false,
            releaseUrl: null,
            message: 'You are on the latest version.',
          })
        }
      } catch {
        set({
          status: 'error',
          availableVersion: null,
          canInstallInApp: false,
          releaseUrl: null,
          message: 'Could not check for updates. Try again later.',
        })
      }
    } finally {
      checkInFlight = false
    }
  },

  installUpdate: async () => {
    const update = activeUpdateHandle
    if (!update || get().status === 'downloading') return

    set({ status: 'downloading', downloadProgress: 0 })

    try {
      // Flush all pending tab & session changes to disk before installer closes/restarts Linen
      await flushSession()

      let contentLength = 0
      let downloaded = 0
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          contentLength = event.data.contentLength ?? 0
          set({ downloadProgress: 0 })
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength
          if (contentLength > 0) {
            set({ downloadProgress: Math.min(100, Math.round((downloaded / contentLength) * 100)) })
          }
        } else if (event.event === 'Finished') {
          set({ downloadProgress: 100 })
        }
      })

      activeUpdateHandle = null
      set({ canInstallInApp: false })
      await relaunch()
    } catch (e) {
      console.error('Failed to download/install update', e)
      await releaseUpdateHandle()
      set({
        status: 'error',
        canInstallInApp: false,
        releaseUrl: 'https://github.com/marsaariqi/linen/releases/latest',
        downloadProgress: null,
        message: 'In-app update failed. You can download it manually from GitHub.',
      })
    }
  },
}))
