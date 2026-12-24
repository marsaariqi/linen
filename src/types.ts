interface HeadingScrollDetail {
  text: string
  level: number
  occurrence?: number
}

interface SyncScrollDetail {
  source: 'editor' | 'preview'
  percentage: number
}

interface FindNavigateDetail {
  offset: number
  length: number
  occurrence: number
  query: string
  matchCase: boolean
  matchWholeWord: boolean
}

interface FindHighlightsDetail {
  matches: Array<{ from: number; to: number }>
  activeIndex: number
  query: string
  matchCase: boolean
  matchWholeWord: boolean
}

interface CopyFormattedDetail {
  handled: boolean
}

declare global {
  const __APP_VERSION__: string

  interface Window {
    isExternalScrollSync?: boolean
  }

  interface WindowEventMap {
    'scroll-to-heading': CustomEvent<HeadingScrollDetail>
    'sync-scroll': CustomEvent<SyncScrollDetail>
    'find-navigate': CustomEvent<FindNavigateDetail>
    'find-highlights': CustomEvent<FindHighlightsDetail>
    'find-clear': CustomEvent<undefined>
    'copy-formatted-preview': CustomEvent<CopyFormattedDetail>
  }
}

export type { HeadingScrollDetail, SyncScrollDetail, FindNavigateDetail, FindHighlightsDetail, CopyFormattedDetail }
