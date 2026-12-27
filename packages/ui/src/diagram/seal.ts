/** Takes from the worker what reaching outside it would need, before it reads any source. The
    drawing code asks for none of this; this keeps a fault in it from mattering. */
export const TAKEN = [
    'fetch',
    'XMLHttpRequest',
    'WebSocket',
    'WebSocketStream',
    'WebTransport',
    'EventSource',
    'RTCPeerConnection',
    'importScripts',
    'indexedDB',
    'caches',
    'BroadcastChannel',
    'Worker',
    'SharedWorker',
    'navigator',
    'Notification',
] as const

export function seal(scope: object): void {
    for (const name of TAKEN)
        for (let at: object | null = scope; at; at = Object.getPrototypeOf(at) as object | null) {
            if (at !== scope && !Object.getOwnPropertyDescriptor(at, name)) continue
            try {
                Object.defineProperty(at, name, { value: undefined, writable: false })
            } catch {
                // Not there to take in this browser, or already fixed in place.
            }
        }
}
