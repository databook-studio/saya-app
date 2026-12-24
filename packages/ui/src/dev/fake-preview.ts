import type { PreviewHost } from '../panel/host-types'
import { parsePreviewUrl } from '../panel/preview-url'

/** The playground's preview: no page is painted, but the address bar, history and refusals work. */
export function fakePreview(): PreviewHost {
    const navigated = new Set<(url: string) => void>()
    const history: string[] = []
    let at = -1
    const announce = () => {
        const url = history[at]
        if (url) navigated.forEach(listener => listener(url))
    }
    return {
        native: false,
        async show(url) {
            if (url === undefined) return
            const parsed = parsePreviewUrl(url)
            if (!parsed.ok) throw new Error(parsed.message)
            history.splice(at + 1, history.length, parsed.url)
            at = history.length - 1
            announce()
        },
        bounds: () => undefined,
        hide: () => undefined,
        close: () => {
            history.length = 0
            at = -1
        },
        step(action) {
            if (action === 'back') at = Math.max(0, at - 1)
            else if (action === 'forward') at = Math.min(history.length - 1, at + 1)
            announce()
        },
        onNavigated(listener) {
            navigated.add(listener)
            return () => void navigated.delete(listener)
        },
        onBlocked: () => () => undefined,
    }
}
