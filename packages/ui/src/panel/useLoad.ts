import { plainError } from '../state/plain-error'
import { useCallback, useEffect, useEffectEvent, useState } from 'react'

export type Loaded<T> =
    { state: 'loading' } | { state: 'error'; message: string } | { state: 'ready'; data: T }

type Slot<T> = { key: string; version: string; value: Loaded<T> }

/**
 * Runs `load` when `key` changes, when `refresh` changes and on `reload`. A new `key` shows
 * "loading"; a new `refresh` or a reload keeps the last result on screen until the next one
 * arrives. A result for a stale request is dropped.
 */
export function useLoad<T>(
    load: () => Promise<T>,
    key: string,
    refresh = 0
): Loaded<T> & { reload: () => void } {
    const [tick, setTick] = useState(0)
    const [slot, setSlot] = useState<Slot<T>>()
    const version = `${refresh}.${tick}`
    const run = useEffectEvent(load)
    useEffect(() => {
        let live = true
        const put = (value: Loaded<T>) => live && setSlot({ key, version, value })
        run().then(
            data => put({ state: 'ready', data }),
            (e: unknown) => put({ state: 'error', message: describe(e) })
        )
        return () => {
            live = false
        }
    }, [key, version])
    const value: Loaded<T> = slot?.key === key ? slot.value : { state: 'loading' }
    return { ...value, reload: useCallback(() => setTick(t => t + 1), []) }
}

/** Tauri rejects with `{ kind, message }`; show the message, never the object. */
export function describe(error: unknown): string {
    if (typeof error === 'string') return error
    if (error instanceof Error) return plainError(error) ?? 'Something went wrong.'
    const message = (error as { message?: unknown } | null)?.message
    return typeof message === 'string' ? message : 'Something went wrong.'
}
