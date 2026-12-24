import { useEffect } from 'react'
import { AlertCircle, Pin } from 'lucide-react'
import { useTabStore } from '../store/useTabStore'
import { getTabDisplayTitle } from '../lib/tabTitle'

export default function ConfirmCloseDialog() {
  const { pendingClose, tabs, cancelPendingClose, discardPendingClose, savePendingClose, togglePinTab } = useTabStore()

  useEffect(() => {
    if (!pendingClose) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        cancelPendingClose()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [pendingClose, cancelPendingClose])

  if (!pendingClose) return null

  const dirtyCount = tabs.filter(t => {
    if (pendingClose.type === 'single') return t.id === pendingClose.id && t.isDirty === 1
    if (pendingClose.type === 'others') return t.id !== pendingClose.id && !t.pinned && t.isDirty === 1
    if (pendingClose.type === 'all') return !t.pinned && t.isDirty === 1
    return t.isDirty === 1
  }).length

  const targetTab = pendingClose.type === 'single'
    ? tabs.find(t => t.id === pendingClose.id)
    : undefined

  const targetTitle = targetTab ? getTabDisplayTitle(targetTab) : ''
  const isPinnedOnly = Boolean(targetTab?.pinned && targetTab.isDirty === 0)
  const isPinnedAndDirty = Boolean(targetTab?.pinned && targetTab.isDirty === 1)

  const title = isPinnedOnly
    ? 'Pinned Tab'
    : isPinnedAndDirty
      ? 'Pinned Tab with Unsaved Changes'
      : pendingClose.type === 'window'
        ? 'Unsaved Changes Before Exit'
        : 'Unsaved Changes'

  const description = isPinnedOnly
    ? `"${targetTitle}" is pinned. Are you sure you want to close it?`
    : isPinnedAndDirty
      ? `"${targetTitle}" is pinned and has unsaved changes. If you close it now, your changes will be permanently lost.`
      : targetTab
        ? `"${targetTitle}" has unsaved changes. If you close it now, your changes will be permanently lost.`
        : `You have unsaved changes in ${dirtyCount} ${dirtyCount === 1 ? 'document' : 'documents'}. If you close now, these changes will be permanently lost.`

  const handleUnpin = () => {
    if (targetTab) {
      togglePinTab(targetTab.id)
    }
    cancelPendingClose()
  }

  return (
    <div
      className="fixed inset-0 bg-black/40 backdrop-blur-[2px] z-[200] flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={cancelPendingClose}
    >
      <div
        className="bg-card text-card-foreground border border-border rounded-xl shadow-2xl w-full max-w-[420px] overflow-hidden animate-in zoom-in-95 duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className={isPinnedOnly ? 'p-2 bg-primary/12 rounded-full text-primary' : 'p-2 bg-destructive/10 rounded-full text-destructive'}>
              {isPinnedOnly ? <Pin size={22} /> : <AlertCircle size={24} />}
            </div>
            <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            {description}
          </p>
        </div>
        <div className="bg-muted/30 p-4 px-6 flex justify-end gap-3 border-t border-border">
          <button
            onClick={cancelPendingClose}
            className="px-4 py-2 text-sm font-medium hover:bg-muted rounded-lg transition-colors cursor-pointer"
          >
            Cancel
          </button>
          {isPinnedOnly ? (
            <>
              <button
                onClick={handleUnpin}
                className="px-4 py-2 text-sm font-medium border border-border bg-background hover:bg-muted rounded-lg transition-colors cursor-pointer"
              >
                Unpin
              </button>
              <button
                onClick={discardPendingClose}
                className="px-4 py-2 text-sm font-medium bg-destructive text-destructive-foreground hover:opacity-90 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                Close Anyway
              </button>
            </>
          ) : (
            <>
              <button
                onClick={discardPendingClose}
                className="px-4 py-2 text-sm font-medium text-destructive hover:bg-destructive/10 rounded-lg transition-colors cursor-pointer"
              >
                {isPinnedAndDirty ? 'Discard & Close' : 'Discard'}
              </button>
              <button
                onClick={savePendingClose}
                className="px-4 py-2 text-sm font-medium bg-primary text-primary-foreground hover:opacity-90 rounded-lg transition-colors shadow-sm cursor-pointer"
              >
                {isPinnedAndDirty ? 'Save & Close' : 'Save Changes'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
