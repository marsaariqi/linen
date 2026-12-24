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
  }
}

export type { HeadingScrollDetail, SyncScrollDetail, FindNavigateDetail, FindHighlightsDetail }
