/** Sealed as the drawing worker is, then asked what it can still reach. */
import { seal } from '../../../src/diagram/seal'

const scope = self as unknown as Worker
seal(scope)

const NAMES = [
    'window',
    'document',
    'parent',
    'top',
    'localStorage',
    'sessionStorage',
    '__TAURI__',
    '__TAURI_INTERNALS__',
    '__TAURI_INVOKE_KEY__',
    'isTauri',
    'chrome',
    'webkit',
    'ipc',
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'EventSource',
    'importScripts',
    'indexedDB',
    'caches',
    'BroadcastChannel',
    'Worker',
    'navigator',
    'RTCPeerConnection',
]

scope.onmessage = (event: MessageEvent<string>) => {
    const all = self as unknown as Record<string, unknown>
    const reachable = NAMES.filter(name => all[name] !== undefined)
    let asked = 'nothing to ask with'
    try {
        void fetch(event.data)
        asked = 'asked'
    } catch {
        // Expected: there is no `fetch` here.
    }
    // The prototypes keep nothing to take the method back from.
    let proto = 0
    for (let at: object | null = self; at; at = Object.getPrototypeOf(at) as object | null)
        if (typeof Object.getOwnPropertyDescriptor(at, 'fetch')?.value === 'function') proto++
    scope.postMessage({ reachable, asked, proto })
}
