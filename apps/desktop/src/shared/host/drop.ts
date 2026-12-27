import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import type { ChatHost } from '@saya/ui'

/** The most paths taken from one drop. */
const MAX_PATHS = 64

const isPoint = (value: unknown): value is { x: number; y: number } =>
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { x?: unknown }).x === 'number' &&
    typeof (value as { y?: unknown }).y === 'number'

/**
 * Files dropped on the window, as the shell reports them (the page itself never sees a path).
 * The position arrives in physical pixels and goes out in CSS pixels. Listened for on the
 * window: with the preview's webview in it the shell tells the window's listeners only.
 */
export const onFilesDropped: NonNullable<ChatHost['onFilesDropped']> = handler => {
    let off: (() => void) | undefined
    let stopped = false
    void getCurrentWindow()
        .onDragDropEvent(event => {
            const drop = event.payload
            if (drop.type !== 'drop' || !isPoint(drop.position)) return
            const paths = drop.paths.filter((p): p is string => typeof p === 'string')
            if (paths.length === 0 || paths.length !== drop.paths.length) return
            const scale = window.devicePixelRatio || 1
            handler({
                paths: paths.slice(0, MAX_PATHS),
                x: drop.position.x / scale,
                y: drop.position.y / scale,
            })
        })
        .then(unlisten => (stopped ? unlisten() : (off = unlisten)))
        .catch(() => undefined)
    return () => {
        stopped = true
        off?.()
    }
}

/** Which dropped paths lie inside the chat's folder: the shell canonicalises and confines each. */
export const resolveDropped: NonNullable<ChatHost['resolveDropped']> = (cwd, paths, documents) =>
    invoke('drop_resolve', { cwd, paths, ...(documents ? { documents } : {}) })
