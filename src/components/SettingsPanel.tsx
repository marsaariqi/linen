import { useEffect, useRef, useState } from 'react'
import { useTabStore } from '../store/useTabStore'
import type { AppSettings } from '../store/useTabStore'
import { THEMES } from '../lib/themes'
import { flushSession } from '../lib/storage'
import { appDataDir, join } from '@tauri-apps/api/path'
import { exists } from '@tauri-apps/plugin-fs'
import { openUrl, revealItemInDir } from '@tauri-apps/plugin-opener'
import { check } from '@tauri-apps/plugin-updater'
import type { Update } from '@tauri-apps/plugin-updater'
import { relaunch } from '@tauri-apps/plugin-process'
import { X, RefreshCw, FolderOpen, ExternalLink, Monitor, Sun, Moon, Check, Download } from 'lucide-react'
import { cn } from '../lib/utils'

interface Props {
  onClose: () => void
}

export default function SettingsPanel({ onClose }: Props) {
  const { settings, updateSettings } = useTabStore()
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [installingUpdate, setInstallingUpdate] = useState(false)
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null)
  const [updateMessage, setUpdateMessage] = useState('')
  const [updateUrl, setUpdateUrl] = useState('')
  const [availableUpdate, setAvailableUpdate] = useState<Update | null>(null)
  const availableUpdateRef = useRef<Update | null>(null)

  const lightThemes = THEMES.filter(t => t.mode === 'light')
  const darkThemes = THEMES.filter(t => t.mode === 'dark')

  useEffect(() => {
    return () => {
      void availableUpdateRef.current?.close()
    }
  }, [])

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true)
    setUpdateMessage('')
    setUpdateUrl('')
    setDownloadProgress(null)
    if (availableUpdateRef.current) {
      await availableUpdateRef.current.close().catch(() => {})
      availableUpdateRef.current = null
      setAvailableUpdate(null)
    }

    const current = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0'

    // Primary: native Tauri in-app updater (signed latest.json on GitHub Releases)
    try {
      const update = await check()
      if (update) {
        availableUpdateRef.current = update
        setAvailableUpdate(update)
        setUpdateMessage(`v${update.version} available (current v${current})`)
      } else {
        setUpdateMessage('You are on the latest version.')
      }
      setCheckingUpdate(false)
      return
    } catch {
      // Fallback: GitHub Releases API (e.g. dev mode or release without latest.json)
    }

    try {
      const res = await fetch('https://api.github.com/repos/marsaariqi/linen/releases/latest')
      if (!res.ok) throw new Error('Failed to fetch')
      const data = await res.json() as { tag_name?: string; html_url?: string }
      const latest = data.tag_name?.replace(/^v/, '') ?? null
      if (latest && latest !== current) {
        setUpdateMessage(`v${latest} available (current v${current})`)
        setUpdateUrl(data.html_url ?? `https://github.com/marsaariqi/linen/releases/latest`)
      } else {
        setUpdateMessage('You are on the latest version.')
      }
    } catch {
      setUpdateMessage('Could not check for updates. Try again later.')
    }
    setCheckingUpdate(false)
  }

  const handleInstallUpdate = async () => {
    const update = availableUpdateRef.current
    if (!update || installingUpdate) return

    setInstallingUpdate(true)
    setDownloadProgress(0)
    try {
      // Flush all pending tab & session changes to disk before installer closes/restarts Linen
      await flushSession()

      let contentLength = 0
      let downloaded = 0
      await update.downloadAndInstall((event) => {
        if (event.event === 'Started') {
          contentLength = event.data.contentLength ?? 0
          setDownloadProgress(0)
        } else if (event.event === 'Progress') {
          downloaded += event.data.chunkLength
          if (contentLength > 0) {
            setDownloadProgress(Math.min(100, Math.round((downloaded / contentLength) * 100)))
          }
        } else if (event.event === 'Finished') {
          setDownloadProgress(100)
        }
      })

      availableUpdateRef.current = null
      setAvailableUpdate(null)
      await relaunch()
    } catch (e) {
      console.error('Failed to download/install update', e)
      setUpdateMessage('In-app update failed. You can download it manually from GitHub.')
      setUpdateUrl(`https://github.com/marsaariqi/linen/releases/latest`)
      setDownloadProgress(null)
      setInstallingUpdate(false)
    }
  }

  const handleOpenRelease = async () => {
    try {
      await openUrl(updateUrl)
    } catch {
      window.open(updateUrl, '_blank')
    }
  }

  const handleOpenAppFolder = async () => {
    try {
      const dir = await appDataDir()
      const sessionPath = await join(dir, 'session.json')
      if (await exists(sessionPath)) {
        await revealItemInDir(sessionPath)
      } else {
        await revealItemInDir(dir)
      }
    } catch (e) {
      console.error('Failed to open app folder', e)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/60 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="bg-card text-card-foreground border border-border rounded-xl shadow-2xl w-full max-w-xl max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border bg-muted/40 shrink-0">
          <h2 className="font-semibold text-lg">Settings</h2>
          <button
            onClick={onClose}
            className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-8">
          {/* Theme Picker */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Theme</h3>
              <button
                type="button"
                onClick={() => updateSettings({ theme: 'system' })}
                className={cn(
                  'flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border transition-all cursor-pointer',
                  settings.theme === 'system'
                    ? 'bg-primary/12 text-primary border-primary/40'
                    : 'bg-background text-muted-foreground border-border hover:text-foreground hover:bg-muted/60'
                )}
              >
                <Monitor size={12} />
                Follow System
                {settings.theme === 'system' && <Check size={12} />}
              </button>
            </div>

            {/* Light Themes */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Sun size={12} />
                Light
              </div>
              <div className="grid grid-cols-2 gap-2">
                {lightThemes.map((t) => {
                  const selected = settings.theme === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => updateSettings({ theme: t.id })}
                      className={cn(
                        'flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer',
                        selected
                          ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                          : 'border-border bg-background/60 hover:bg-muted/50 hover:border-border/80'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex items-center -space-x-1 shrink-0">
                          {t.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-3.5 h-3.5 rounded-full border border-black/15 shadow-xs"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-medium text-foreground truncate">{t.label}</span>
                      </div>
                      {selected && <Check size={13} className="text-primary shrink-0" />}
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Dark Themes */}
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                <Moon size={12} />
                Dark
              </div>
              <div className="grid grid-cols-2 gap-2">
                {darkThemes.map((t) => {
                  const selected = settings.theme === t.id
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => updateSettings({ theme: t.id })}
                      className={cn(
                        'flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer',
                        selected
                          ? 'border-primary bg-primary/8 ring-1 ring-primary/40'
                          : 'border-border bg-background/60 hover:bg-muted/50 hover:border-border/80'
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="flex items-center -space-x-1 shrink-0">
                          {t.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-3.5 h-3.5 rounded-full border border-white/15 shadow-xs"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                        <span className="text-xs font-medium text-foreground truncate">{t.label}</span>
                      </div>
                      {selected && <Check size={13} className="text-primary shrink-0" />}
                    </button>
                  )
                })}
              </div>
            </div>
          </div>

          <div className="space-y-5">
            <h3 className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Editor & Copy</h3>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="pr-4">
                  <div className="font-medium text-sm">Default View Mode</div>
                  <div className="text-xs text-muted-foreground mt-0.5">Layout for editor and preview</div>
                </div>
                <select
                  value={settings.viewMode}
                  onChange={(e) => updateSettings({ viewMode: e.target.value as AppSettings['viewMode'] })}
                  className="appearance-none bg-background text-foreground border border-border rounded-md pl-3 pr-8 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 cursor-pointer settings-select"
                >
                  <option value="source">Source Only</option>
                  <option value="split">Split View</option>
                  <option value="preview">Preview Only</option>
                </select>
              </div>
              <div className="flex items-center gap-1.5 px-3 py-1.5 bg-muted/50 rounded-lg border border-border/50 w-fit">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/80">Tip:</span>
                <span className="text-xs text-muted-foreground">Press <kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-[10px] font-sans font-medium text-foreground mx-0.5">Ctrl</kbd>+<kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-[10px] font-sans font-medium text-foreground mx-0.5">Shift</kbd>+<kbd className="px-1.5 py-0.5 bg-background border border-border rounded text-[10px] font-sans font-medium text-foreground mx-0.5">V</kbd> to cycle modes</span>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="pr-4">
                <div className="font-medium text-sm">Word Wrap</div>
                <div className="text-xs text-muted-foreground mt-0.5">Wrap long lines in source editor</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={settings.sourceWrap}
                  onChange={(e) => updateSettings({ sourceWrap: e.target.checked })}
                />
                <div className={`w-11 h-6 rounded-full transition-colors ${settings.sourceWrap ? 'bg-primary' : 'bg-muted-foreground/30'} relative`}>
                  <div className={`absolute top-[2px] left-[2px] bg-background border border-border w-5 h-5 rounded-full transition-transform ${settings.sourceWrap ? 'translate-x-5' : ''}`}></div>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-between">
              <div className="pr-4">
                <div className="font-medium text-sm">Preview Copy Table Format</div>
                <div className="text-xs text-muted-foreground mt-0.5">Choose how tables are formatted when copying from Preview</div>
              </div>
              <select
                value={settings.copyTableStyle}
                onChange={(e) => updateSettings({ copyTableStyle: e.target.value as AppSettings['copyTableStyle'] })}
                className="appearance-none bg-background text-foreground border border-border rounded-md pl-3 pr-8 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/50 cursor-pointer settings-select shrink-0"
              >
                <option value="html">Rich HTML Table</option>
                <option value="markdown-codeblock">Markdown Code Block</option>
              </select>
            </div>
          </div>

          <div className="space-y-5">
            <h3 className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Session</h3>
            <div className="flex items-center justify-between">
              <div className="pr-4">
                <div className="font-medium text-sm">Restore Session</div>
                <div className="text-xs text-muted-foreground mt-0.5">Reopen previous tabs on launch</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={settings.restoreLastSession}
                  onChange={(e) => updateSettings({ restoreLastSession: e.target.checked })}
                />
                <div className={`w-11 h-6 rounded-full transition-colors ${settings.restoreLastSession ? 'bg-primary' : 'bg-muted-foreground/30'} relative`}>
                  <div className={`absolute top-[2px] left-[2px] bg-background border border-border w-5 h-5 rounded-full transition-transform ${settings.restoreLastSession ? 'translate-x-5' : ''}`}></div>
                </div>
              </label>
            </div>

            <div className="flex items-center justify-between">
              <div className="pr-4">
                <div className="font-medium text-sm">Show Welcome Screen</div>
                <div className="text-xs text-muted-foreground mt-0.5">Show Welcome.md when no files are open</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={settings.showWelcome}
                  onChange={(e) => updateSettings({ showWelcome: e.target.checked })}
                />
                <div className={`w-11 h-6 rounded-full transition-colors ${settings.showWelcome ? 'bg-primary' : 'bg-muted-foreground/30'} relative`}>
                  <div className={`absolute top-[2px] left-[2px] bg-background border border-border w-5 h-5 rounded-full transition-transform ${settings.showWelcome ? 'translate-x-5' : ''}`}></div>
                </div>
              </label>
            </div>
          </div>

          <div className="space-y-5">
            <h3 className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">About</h3>
            <div className="bg-muted/30 p-5 rounded-xl border border-border shadow-sm">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="font-bold text-lg text-foreground">Linen</div>
                  <div className="text-sm text-muted-foreground mt-1">A Minimalist Markdown Editor</div>
                </div>
                <div className="text-xs font-mono bg-muted border border-border px-2 py-1 rounded-md text-muted-foreground">v{typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.1.0'}</div>
              </div>

              <div className="flex flex-col gap-3 pt-4 border-t border-border">
                <button
                  onClick={handleCheckUpdate}
                  disabled={checkingUpdate || installingUpdate}
                  className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-colors disabled:opacity-50 text-sm font-medium cursor-pointer shadow-sm border border-border"
                >
                  <RefreshCw size={16} className={checkingUpdate ? 'animate-spin' : ''} />
                  {checkingUpdate ? 'Checking for updates...' : 'Check for Updates'}
                </button>
                <button
                  onClick={handleOpenAppFolder}
                  className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-secondary text-secondary-foreground rounded-lg hover:bg-secondary/80 transition-colors text-sm font-medium cursor-pointer shadow-sm border border-border"
                >
                  <FolderOpen size={16} />
                  Open App Folder
                </button>
                {updateMessage && (
                  <div className={`text-sm text-center font-medium ${(updateUrl || availableUpdate) ? 'text-amber-600 dark:text-amber-400' : 'text-success'}`}>
                    {updateMessage}
                  </div>
                )}
                {availableUpdate && (
                  <div className="space-y-2">
                    <button
                      onClick={() => void handleInstallUpdate()}
                      disabled={installingUpdate}
                      className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-colors disabled:opacity-60 text-sm font-medium cursor-pointer shadow-sm"
                    >
                      <Download size={16} className={installingUpdate ? 'animate-bounce' : ''} />
                      {installingUpdate
                        ? downloadProgress !== null
                          ? `Downloading & Installing (${downloadProgress}%)...`
                          : 'Downloading & Installing...'
                        : `Download & Install v${availableUpdate.version}`}
                    </button>
                    {installingUpdate && downloadProgress !== null && (
                      <div className="w-full h-1.5 bg-muted rounded-full overflow-hidden">
                        <div
                          className="h-full bg-primary transition-all duration-150"
                          style={{ width: `${downloadProgress}%` }}
                        />
                      </div>
                    )}
                  </div>
                )}
                {updateUrl && !availableUpdate && (
                  <button
                    onClick={handleOpenRelease}
                    className="flex items-center justify-center gap-2 w-full py-2.5 px-4 bg-primary text-primary-foreground rounded-lg hover:opacity-90 transition-colors text-sm font-medium cursor-pointer shadow-sm"
                  >
                    <ExternalLink size={16} />
                    Download Update
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
