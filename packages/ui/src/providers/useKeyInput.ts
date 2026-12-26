import { useRef, useState, type ChangeEvent } from 'react'
import type { ProviderKeys } from '../setup/types'

export const STORE_FAILED =
    'The key could not be stored. Check that your system key store is available, then try again.'

/**
 * The key lives only in the field (not in React state). `flush` hands it to the host's key store
 * and empties the field at once; nothing here returns it or keeps a copy.
 */
export function useKeyInput(keys: ProviderKeys, keyName: string | undefined) {
    const ref = useRef<HTMLInputElement>(null)
    const [hasKey, setHasKey] = useState(false)
    const [note, setNote] = useState<string>()
    const [failure, setFailure] = useState<string>()
    /** How often a key was asked for and the field was empty: each time is said again. */
    const [missing, setMissing] = useState(0)

    const paste = async () => {
        setNote(undefined)
        try {
            const text = (await navigator.clipboard.readText()).trim()
            if (ref.current) ref.current.value = text
            setHasKey(text !== '')
            if (text !== '') setMissing(0)
        } catch {
            setNote('Pasting is not available here. Type the key into the field instead.')
        }
    }

    /** `none`: the field was empty. `failed`: the host refused; `failure` says so. */
    const flush = async (): Promise<'none' | 'stored' | 'failed'> => {
        const input = ref.current
        const key = input?.value ?? ''
        if (key === '' || keyName === undefined) return 'none'
        if (input) input.value = ''
        setHasKey(false)
        setFailure(undefined)
        try {
            await keys.store(keyName, key)
            return 'stored'
        } catch {
            setFailure(STORE_FAILED)
            return 'failed'
        }
    }

    return [
        ref,
        {
            hasKey,
            note,
            failure,
            missing,
            /** The field must hold a key: says so when it does not. */
            require: () => {
                if (ref.current?.value) return true
                setMissing(n => n + 1)
                return false
            },
            forgive: () => setMissing(0),
            paste,
            flush,
            onInput: (event: ChangeEvent<HTMLInputElement>) => {
                setHasKey(event.target.value !== '')
                setMissing(0)
            },
        },
    ] as const
}

export type KeyInput = ReturnType<typeof useKeyInput>[1]
