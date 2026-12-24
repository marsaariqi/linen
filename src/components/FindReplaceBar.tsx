import { useState, useCallback, useEffect, useRef } from 'react'
import { useTabStore } from '../store/useTabStore'
import { Search, ChevronDown, ChevronUp, X, Replace, CaseSensitive, WholeWord } from 'lucide-react'
import { cn } from '../lib/utils'

interface Props {
  onClose: () => void
  readOnly?: boolean
  showReplace: boolean
  onToggleReplace: (show: boolean) => void
}

function buildSearchRegex(text: string, caseSensitive: boolean, wholeWord: boolean): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const pattern = wholeWord ? `\\b${escaped}\\b` : escaped
  return new RegExp(pattern, caseSensitive ? 'g' : 'gi')
}

function findMatchOffsets(content: string, text: string, caseSensitive: boolean, wholeWord: boolean): number[] {
  if (!text) return []
  const regex = buildSearchRegex(text, caseSensitive, wholeWord)
  const result: number[] = []
  let m: RegExpExecArray | null
  while ((m = regex.exec(content)) !== null) {
    result.push(m.index)
    if (m.index === regex.lastIndex) regex.lastIndex++
  }
  return result
}

export default function FindReplaceBar({ onClose, readOnly, showReplace, onToggleReplace }: Props) {
  const [findText, setFindText] = useState('')
  const [replaceText, setReplaceText] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [matchWholeWord, setMatchWholeWord] = useState(false)
  const [matches, setMatches] = useState<number[]>([])
  const [currentIdx, setCurrentIdx] = useState(-1)
  const findInputRef = useRef<HTMLInputElement>(null)
  const replaceInputRef = useRef<HTMLInputElement>(null)
  const findTextRef = useRef(findText)

  useEffect(() => {
    findTextRef.current = findText
  }, [findText])

  useEffect(() => {
    if (showReplace && !readOnly) {
      const id = setTimeout(() => {
        if (findTextRef.current) replaceInputRef.current?.focus()
        else findInputRef.current?.focus()
      }, 0)
      return () => clearTimeout(id)
    }
  }, [showReplace, readOnly])

  const clearHighlights = useCallback(() => {
    window.dispatchEvent(new CustomEvent('find-clear'))
  }, [])

  useEffect(() => {
    findInputRef.current?.focus()
    return () => { clearHighlights() }
  }, [clearHighlights])

  const emitHighlights = useCallback((
    result: number[],
    activeIndex: number,
    query: string,
    caseSensitive: boolean,
    wholeWord: boolean,
  ) => {
    window.dispatchEvent(new CustomEvent('find-highlights', {
      detail: {
        matches: result.map((idx) => ({ from: idx, to: idx + query.length })),
        activeIndex,
        query,
        matchCase: caseSensitive,
        matchWholeWord: wholeWord,
      }
    }))
  }, [])

  const navigateToMatch = useCallback((
    offset: number,
    length: number,
    occurrence: number,
    query: string,
    caseSensitive: boolean,
    wholeWord: boolean,
    refocusTarget: 'find' | 'replace' = 'find',
  ) => {
    window.dispatchEvent(new CustomEvent('find-navigate', {
      detail: {
        offset,
        length,
        occurrence,
        query,
        matchCase: caseSensitive,
        matchWholeWord: wholeWord,
      }
    }))
    setTimeout(() => {
      if (refocusTarget === 'replace') replaceInputRef.current?.focus()
      else findInputRef.current?.focus()
    }, 0)
  }, [])

  const doSearch = useCallback((
    text: string,
    caseSensitive: boolean,
    wholeWord: boolean,
    preferredIdx = 0,
    refocusTarget: 'find' | 'replace' = 'find',
  ) => {
    const content = useTabStore.getState().tabs.find(t => t.isActive)?.content ?? ''
    if (!text) {
      setMatches([])
      setCurrentIdx(-1)
      clearHighlights()
      return
    }
    const result = findMatchOffsets(content, text, caseSensitive, wholeWord)
    setMatches(result)
    const idx = result.length > 0 ? Math.min(preferredIdx, result.length - 1) : -1
    setCurrentIdx(idx)
    emitHighlights(result, idx, text, caseSensitive, wholeWord)
    if (idx >= 0) {
      navigateToMatch(result[idx]!, text.length, idx, text, caseSensitive, wholeWord, refocusTarget)
    }
  }, [navigateToMatch, emitHighlights, clearHighlights])

  const goNext = useCallback(() => {
    if (matches.length === 0) return
    const next = (currentIdx + 1) % matches.length
    setCurrentIdx(next)
    emitHighlights(matches, next, findText, matchCase, matchWholeWord)
    navigateToMatch(matches[next]!, findText.length, next, findText, matchCase, matchWholeWord)
  }, [matches, currentIdx, findText, matchCase, matchWholeWord, emitHighlights, navigateToMatch])

  const goPrev = useCallback(() => {
    if (matches.length === 0) return
    const prev = (currentIdx - 1 + matches.length) % matches.length
    setCurrentIdx(prev)
    emitHighlights(matches, prev, findText, matchCase, matchWholeWord)
    navigateToMatch(matches[prev]!, findText.length, prev, findText, matchCase, matchWholeWord)
  }, [matches, currentIdx, findText, matchCase, matchWholeWord, emitHighlights, navigateToMatch])

  const handleFindChange = (val: string) => {
    setFindText(val)
    doSearch(val, matchCase, matchWholeWord, 0)
  }

  const handleReplace = useCallback(() => {
    const store = useTabStore.getState()
    const tab = store.tabs.find(t => t.isActive)
    if (!tab || !findText || currentIdx < 0 || currentIdx >= matches.length) return

    const idx = matches[currentIdx]!
    const newContent = tab.content.slice(0, idx) + replaceText + tab.content.slice(idx + findText.length)
    store.updateTabContent(tab.id, newContent)

    // Re-compute matches cleanly from the updated content
    const updatedMatches = findMatchOffsets(newContent, findText, matchCase, matchWholeWord)
    setMatches(updatedMatches)
    if (updatedMatches.length === 0) {
      setCurrentIdx(-1)
      clearHighlights()
      return
    }
    const nextOffsetMin = idx + replaceText.length
    let nextIdx = updatedMatches.findIndex(m => m >= nextOffsetMin)
    if (nextIdx === -1) nextIdx = 0
    setCurrentIdx(nextIdx)
    emitHighlights(updatedMatches, nextIdx, findText, matchCase, matchWholeWord)
    navigateToMatch(updatedMatches[nextIdx]!, findText.length, nextIdx, findText, matchCase, matchWholeWord, 'replace')
  }, [matches, currentIdx, findText, replaceText, matchCase, matchWholeWord, navigateToMatch, emitHighlights, clearHighlights])

  const handleReplaceAll = useCallback(() => {
    const store = useTabStore.getState()
    const tab = store.tabs.find(t => t.isActive)
    if (!tab || !findText) return
    const regex = buildSearchRegex(findText, matchCase, matchWholeWord)
    store.updateTabContent(tab.id, tab.content.replace(regex, replaceText))
    setMatches([])
    setCurrentIdx(-1)
    clearHighlights()
  }, [findText, replaceText, matchCase, matchWholeWord, clearHighlights])

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        onClose()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault()
        findInputRef.current?.focus()
        findInputRef.current?.select()
        return
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'h' && !readOnly) {
        e.preventDefault()
        onToggleReplace(true)
        setTimeout(() => {
          if (findTextRef.current) replaceInputRef.current?.focus()
          else findInputRef.current?.focus()
        }, 0)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose, readOnly, onToggleReplace])

  return (
    <div className="find-replace-bar border-b border-border bg-background/95 backdrop-blur shrink-0 py-2 px-4 no-print">
      <div className="flex items-center gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 flex-1 min-w-0">
          <div className="flex items-center bg-muted/50 rounded-md border border-border px-2 gap-1.5 min-w-[200px] max-w-[400px] flex-1">
            <Search size={14} className="text-muted-foreground shrink-0" />
            <input
              ref={findInputRef}
              type="text"
              value={findText}
              onChange={e => handleFindChange(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  if (e.shiftKey) goPrev()
                  else goNext()
                }
              }}
              placeholder="Find"
              className="bg-transparent border-none outline-none text-sm py-1 w-full text-foreground placeholder:text-muted-foreground/50"
            />
            <span className="text-[11px] text-muted-foreground shrink-0 tabular-nums">
              {matches.length > 0 ? `${currentIdx + 1} / ${matches.length}` : findText ? '0' : ''}
            </span>
          </div>
          <button
            onClick={goPrev}
            disabled={matches.length === 0}
            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 shrink-0"
            title="Previous (Shift+Enter)"
          >
            <ChevronUp size={16} />
          </button>
          <button
            onClick={goNext}
            disabled={matches.length === 0}
            className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground disabled:opacity-30 shrink-0"
            title="Next (Enter)"
          >
            <ChevronDown size={16} />
          </button>
          <div className="flex items-center gap-1 shrink-0">
            <button
              onClick={() => {
                const next = !matchCase
                setMatchCase(next)
                doSearch(findText, next, matchWholeWord)
              }}
              className={cn('p-1 rounded', matchCase ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted')}
              title="Match Case"
            >
              <CaseSensitive size={14} />
            </button>
            <button
              onClick={() => {
                const next = !matchWholeWord
                setMatchWholeWord(next)
                doSearch(findText, matchCase, next)
              }}
              className={cn('p-1 rounded', matchWholeWord ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted')}
              title="Match Whole Word"
            >
              <WholeWord size={14} />
            </button>
          </div>
          {!readOnly && (
            <button
              onClick={() => onToggleReplace(!showReplace)}
              className={cn('p-1 rounded shrink-0', showReplace ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:text-foreground hover:bg-muted')}
              title="Toggle Replace (Ctrl+H)"
            >
              <Replace size={16} />
            </button>
          )}
        </div>

        <button
          onClick={onClose}
          className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground shrink-0 ml-auto"
          title="Close (Esc)"
        >
          <X size={16} />
        </button>
      </div>

      {showReplace && !readOnly && (
        <div className="flex items-center gap-1.5 mt-2">
          <input
            ref={replaceInputRef}
            type="text"
            value={replaceText}
            onChange={e => setReplaceText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault()
                handleReplace()
              }
            }}
            placeholder="Replace"
            className="bg-muted/50 border border-border rounded-md px-2 py-1 text-sm w-48 outline-none focus:ring-1 focus:ring-primary/50 text-foreground placeholder:text-muted-foreground/50"
          />
          <button
            onClick={handleReplace}
            disabled={currentIdx < 0}
            className="px-2.5 py-1 text-xs font-medium rounded bg-primary/10 text-primary border border-primary/20 hover:bg-primary/20 disabled:opacity-30"
          >
            Replace
          </button>
          <button
            onClick={handleReplaceAll}
            disabled={matches.length === 0}
            className="px-2.5 py-1 text-xs font-medium rounded bg-muted text-muted-foreground border border-border hover:bg-muted/80 disabled:opacity-30"
          >
            Replace All
          </button>
        </div>
      )}
    </div>
  )
}
