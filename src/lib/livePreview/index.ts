import type { Extension } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { livePreviewBlockField, livePreviewCallbacksFacet } from './blockField'
import type { LivePreviewCallbacks } from './blockField'
import { livePreviewInlinePlugin } from './inlinePlugin'
import { toggleInlineWrap } from './formattingCommands'

export interface LivePreviewOptions extends LivePreviewCallbacks {
  onOpenLinkDialog?: () => void
}

export function createLivePreviewExtensions(options: LivePreviewOptions = {}): Extension[] {
  return [
    livePreviewCallbacksFacet.of({
      onOpenExternalLink: options.onOpenExternalLink,
      resolveImageUrl: options.resolveImageUrl,
    }),
    livePreviewBlockField,
    livePreviewInlinePlugin,
    EditorView.lineWrapping,
    keymap.of([
      {
        key: 'Mod-b',
        run: (view) => toggleInlineWrap(view, '**'),
      },
      {
        key: 'Mod-i',
        run: (view) => toggleInlineWrap(view, '*'),
      },
      {
        key: 'Mod-k',
        run: () => {
          if (options.onOpenLinkDialog) {
            options.onOpenLinkDialog()
            return true
          }
          return false
        },
      },
    ]),
  ]
}

export { livePreviewBlockField, livePreviewCallbacksFacet, livePreviewInlinePlugin }
export * from './formattingCommands'
