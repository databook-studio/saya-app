import { useState } from 'react'
import type { ProviderPreset } from '@saya/acp-client'
import type { ProviderKeys } from '../setup/types'
import { keyOptional } from './model'
import { useKeyInput } from './useKeyInput'

type Input = {
    keys: ProviderKeys
    provider: ProviderPreset
    keyName: string | undefined
    /** A key was stored or removed: the connection facts changed. */
    onKeysChanged(): void
    /** Overrides whether the key is optional (a cloud route decides by its sign-in mode). */
    optional?: boolean | undefined
    /** Where the engine reads this provider's key from, when it is the one in use. */
    engine?: { source?: string | undefined; name?: string | undefined } | undefined
}

/** The provider's key on its page: stored, from the environment or typed, and what to do with it. */
export function useProviderKey({
    keys,
    provider,
    keyName,
    onKeysChanged,
    optional: override,
    engine,
}: Input) {
    const optional = override ?? keyOptional(provider)
    const env =
        provider.connection?.envKey === true ||
        (engine?.source === 'env' && engine.name === provider.keyEnvVar)
    const [stored, setStored] = useState(provider.connection?.keyStored === true)
    /** A key was stored on this page, so a check that rejects it can offer to take it back. */
    const [fresh, setFresh] = useState(false)
    const [replacing, setReplacing] = useState(false)
    const [wantsKey, setWantsKey] = useState(false)
    const [asking, setAsking] = useState(false)
    const [failure, setFailure] = useState<string>()
    const [keyRef, input] = useKeyInput(keys, keyName)
    /** A key SAYA is set up with that the page cannot name in a request. */
    const elsewhere =
        !stored && !env && (engine?.source === 'keyring' || engine?.source === 'file')
            ? engine.source
            : undefined

    /** The field is shown: replacing, or no key yet and one is wanted. */
    const showField = replacing || (!stored && !env && !elsewhere && (!optional || wantsKey))

    /** Stores a typed key. The name the request carries is the one the key now lives under. */
    const settle = async (): Promise<string | undefined | 'failed'> => {
        if (optional && wantsKey && showField && !input.require()) return 'failed'
        const done = await input.flush()
        if (done === 'failed') return 'failed'
        if (done === 'stored') {
            setStored(true)
            setFresh(true)
            setReplacing(false)
            onKeysChanged()
        }
        return done === 'stored' || stored ? keyName : undefined
    }

    const remove = async () => {
        setAsking(false)
        setFailure(undefined)
        try {
            if (keyName) await keys.remove(keyName)
            setStored(false)
            setFresh(false)
            onKeysChanged()
            return true
        } catch {
            setFailure('The stored key could not be removed.')
            return false
        }
    }

    const openPage = async () => {
        setFailure(undefined)
        try {
            await keys.openKeyPage?.(provider.id)
        } catch {
            setFailure('The key page could not be opened.')
        }
    }

    return {
        optional,
        env,
        stored,
        elsewhere,
        fresh,
        replacing,
        setReplacing,
        wantsKey,
        setWantsKey: (wants: boolean) => {
            input.forgive()
            setWantsKey(wants)
        },
        asking,
        setAsking,
        failure,
        keyRef,
        input,
        settle,
        remove,
        openPage,
        showField,
        /** A key is in place, or none is needed. */
        ready: optional || stored || env || input.hasKey,
        /** The key store entry requests name, when a key is stored. */
        named: stored && keyName !== undefined ? keyName : undefined,
    }
}

export type ProviderKey = ReturnType<typeof useProviderKey>
