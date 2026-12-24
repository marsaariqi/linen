import { convertFileSrc } from '@tauri-apps/api/core'
import { appDataDir, dirname, join } from '@tauri-apps/api/path'
import { copyFile, exists, mkdir, writeFile } from '@tauri-apps/plugin-fs'

const MIME_TO_EXT: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
}

function isAbsoluteLocalPath(p: string): boolean {
  return /^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('\\\\') || p.startsWith('/Users/') || p.startsWith('/home/') || p.startsWith('/tmp/') || p.startsWith('/var/')
}

function isExternalOrSpecialUrl(src: string): boolean {
  return (
    /^(?:https?:|data:|blob:|asset:)/i.test(src) ||
    src.startsWith('//')
  )
}

function getParentDirSync(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const idx = normalized.lastIndexOf('/')
  return idx >= 0 ? normalized.slice(0, idx) : ''
}

function resolveRelativePathSync(baseDir: string, rel: string): string {
  const cleanBase = baseDir.replace(/\\/g, '/').replace(/\/+$/, '')
  const cleanRel = rel.replace(/\\/g, '/')
  const baseParts = cleanBase.split('/')
  const relParts = cleanRel.split('/')

  for (const part of relParts) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (baseParts.length > 1) baseParts.pop()
    } else {
      baseParts.push(part)
    }
  }
  return baseParts.join('/')
}

/**
 * Synchronously resolves a Markdown image `src` to a WebView-loadable URL.
 * - Remote URLs, data/blob URIs, and root public assets (/icon.svg) stay untouched.
 * - Absolute local paths and relative paths (against `activeFilePath`) convert via Tauri `convertFileSrc`.
 */
export function resolveMarkdownImageSrc(src: string, activeFilePath: string | null): string {
  const trimmed = src.trim()
  if (!trimmed || isExternalOrSpecialUrl(trimmed)) return trimmed

  try {
    if (isAbsoluteLocalPath(trimmed)) {
      return convertFileSrc(trimmed)
    }

    // Root-relative public assets like /icon.svg or yotsuba.jpg in Welcome.md
    if (trimmed.startsWith('/') || !activeFilePath) {
      return trimmed
    }

    const baseDir = getParentDirSync(activeFilePath)
    if (!baseDir) return trimmed
    const fullPath = resolveRelativePathSync(baseDir, trimmed)
    return convertFileSrc(fullPath)
  } catch {
    return trimmed
  }
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/**
 * Saves a pasted clipboard image to `<docDir>/assets/` (for saved files) or
 * `$APPDATA/temp-images/` (for unsaved tabs), avoiding huge base64 blobs in Markdown.
 * Falls back to a data URL when running outside Tauri (web-only dev mode).
 */
export async function savePastedImage(file: File, activeFilePath: string | null): Promise<string> {
  const ext = MIME_TO_EXT[file.type] || 'png'
  const filename = `linen-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.${ext}`

  try {
    const buffer = await file.arrayBuffer()
    const bytes = new Uint8Array(buffer)

    if (activeFilePath) {
      const docDir = await dirname(activeFilePath)
      const assetsDir = await join(docDir, 'assets')
      if (!(await exists(assetsDir))) {
        await mkdir(assetsDir, { recursive: true })
      }
      const targetPath = await join(assetsDir, filename)
      await writeFile(targetPath, bytes)
      return `assets/${filename}`
    }

    const appDir = await appDataDir()
    const tempDir = await join(appDir, 'temp-images')
    if (!(await exists(tempDir))) {
      await mkdir(tempDir, { recursive: true })
    }
    const targetPath = await join(tempDir, filename)
    await writeFile(targetPath, bytes)
    return targetPath.replace(/\\/g, '/')
  } catch {
    return readFileAsDataUrl(file)
  }
}

/**
 * On first save of an untitled document, copies any referenced `$APPDATA/temp-images/`
 * files into `<savedDir>/assets/` and rewrites their Markdown links to relative paths.
 */
export async function migrateTempImagesOnSave(content: string, savedFilePath: string): Promise<string> {
  if (!content.includes('temp-images')) return content

  try {
    const appDir = (await appDataDir()).replace(/\\/g, '/').replace(/\/+$/, '')
    const tempPrefix = `${appDir}/temp-images/`
    const lowerPrefix = tempPrefix.toLowerCase()

    const docDir = await dirname(savedFilePath)
    const assetsDir = await join(docDir, 'assets')
    let assetsReady = false

    const regex = /!\[([^\]]*)\]\(([^)]+)\)/g
    let updated = content
    const matches = Array.from(content.matchAll(regex))

    for (const match of matches) {
      const fullMatch = match[0]
      const alt = match[1]
      const rawUrl = match[2].trim().replace(/\\/g, '/')
      if (!rawUrl.toLowerCase().startsWith(lowerPrefix)) continue

      const fileName = rawUrl.slice(rawUrl.lastIndexOf('/') + 1)
      if (!fileName) continue

      if (await exists(rawUrl)) {
        if (!assetsReady) {
          if (!(await exists(assetsDir))) {
            await mkdir(assetsDir, { recursive: true })
          }
          assetsReady = true
        }
        const dest = await join(assetsDir, fileName)
        await copyFile(rawUrl, dest)
        updated = updated.replace(fullMatch, `![${alt}](assets/${fileName})`)
      }
    }

    return updated
  } catch {
    return content
  }
}
