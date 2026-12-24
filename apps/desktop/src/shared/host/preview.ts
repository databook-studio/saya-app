import type { PreviewHost } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'

/**
 * The browser preview, through the shell's `preview_*` commands. The shell re-validates every
 * address (http on this computer only); nothing here builds a script, a header or a path.
 */

function on<T>(event: string, handle: (payload: T) => void): () => void {
    let off: (() => void) | undefined
    let stopped = false
    void listen<T>(event, e => handle(e.payload)).then(unlisten => {
        if (stopped) unlisten()
        else off = unlisten
    })
    return () => {
        stopped = true
        off?.()
    }
}

const quietly = (call: Promise<unknown>) => void call.catch(() => undefined)

export const preview: PreviewHost = {
    native: true,
    show: (url, { x, y, width, height }) =>
        invoke('preview_show', { url: url ?? null, x, y, width, height }),
    bounds: ({ x, y, width, height }) => quietly(invoke('preview_bounds', { x, y, width, height })),
    hide: () => quietly(invoke('preview_hide')),
    close: () => quietly(invoke('preview_close')),
    step: action => quietly(invoke('preview_step', { action })),
    onNavigated: listener => on<{ url: string }>('preview://navigated', p => listener(p.url)),
    onBlocked: listener => on<{ host: string }>('preview://blocked', p => listener(p.host)),
}
