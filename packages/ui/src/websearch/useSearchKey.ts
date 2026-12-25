import { useEffect, useRef, useState } from 'react'
import type { WebSearchStatus } from '@saya/acp-client'
import { useKeyInput } from '../providers/useKeyInput'
import type { ProviderKeys } from '../setup/types'

/** Where the app keeps the search key; a replacement takes the other name until it is saved. */
export const SEARCH_KEY = 'web_search.brave'
const OTHER = `${SEARCH_KEY}.2`
const ours = (name: string | undefined) => name === SEARCH_KEY || name === OTHER

/**
 * The search key's field and names. The key the saved service reads is never written over: a
 * replacement is stored beside it, taken back if it is never saved.
 */
export function useSearchKey(keys: ProviderKeys, current: WebSearchStatus | null | undefined) {
    const saved = current?.key?.kind === 'keyring' ? current.key.name : undefined
    const stored = saved !== undefined && current?.key?.resolves === true
    const target = stored && saved === SEARCH_KEY ? OTHER : SEARCH_KEY
    const [ref, input] = useKeyInput(keys, target)
    /** Stored here and not saved yet. */
    const [pending, setPending] = useState<string>()
    const unsaved = useRef<string>(undefined)
    const hold = (name: string | undefined) => {
        unsaved.current = name
        setPending(name)
    }
    useEffect(
        () => () => {
            if (unsaved.current) void keys.remove(unsaved.current).catch(() => undefined)
        },
        [keys]
    )
    return {
        ref,
        input,
        have: stored || pending !== undefined,
        /** Stores what was typed. The name the plan takes, or undefined when storing failed. */
        async flush(): Promise<string | undefined> {
            const done = await input.flush()
            if (done === 'failed') return undefined
            if (done === 'stored') hold(target)
            return done === 'stored' ? target : (pending ?? saved ?? SEARCH_KEY)
        },
        /** After Save. The replaced key, when it is one of ours that nothing reads now. */
        saved(): string | undefined {
            const replaced = pending !== undefined && pending !== saved ? saved : undefined
            hold(undefined)
            return ours(replaced) ? replaced : undefined
        },
        /** The key a removed service leaves behind. */
        left: () => (stored && ours(saved) ? saved : pending),
        async forget(name: string): Promise<void> {
            await keys.remove(name)
            if (unsaved.current === name) hold(undefined)
        },
    }
}
