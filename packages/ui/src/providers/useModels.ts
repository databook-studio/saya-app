import { useEffect, useState } from 'react'
import type { SetupModels } from '@saya/acp-client'
import { useLoad, type Loaded } from '../panel/useLoad'
import type { SetupApiV2 } from '../setup/types'

/** Waits for typing to pause, so an address being typed is not asked about on every key. */
function useSettled<T>(value: T, ms: number): T {
    const [settled, setSettled] = useState(value)
    useEffect(() => {
        const timer = setTimeout(() => setSettled(value), ms)
        return () => clearTimeout(timer)
    }, [value, ms])
    return settled
}

/**
 * The provider's models, merged by the engine with what the catalogue knows. `refresh` asks the
 * provider again instead of the engine's ten-minute cache. The key is named, never sent.
 */
export function useModels(
    api: SetupApiV2 | undefined,
    provider: string,
    baseUrl: string | undefined,
    keyName: string | undefined,
    /** An address is being typed and a saved key would go with the request: not asked yet. */
    held = false
): Loaded<SetupModels | undefined> & { refresh: () => void; held: boolean } {
    const [forced, setForced] = useState(0)
    const url = useSettled(baseUrl, 500)
    const waiting = held || url !== baseUrl
    const loaded = useLoad<SetupModels | undefined>(
        async () => {
            if (!api || held) return undefined
            const request: Parameters<SetupApiV2['models']>[0] = { provider }
            if (url !== undefined) request.baseUrl = url
            if (keyName !== undefined) request.keyName = keyName
            if (forced > 0) request.refresh = true
            return api.models(request)
        },
        `${provider}|${url ?? ''}|${keyName ?? ''}|${held}`,
        forced
    )
    // The list of an address that is no longer the one in the field is not this provider's list.
    const shown: Loaded<SetupModels | undefined> = waiting ? { state: 'loading' } : loaded
    return { ...shown, held, refresh: () => setForced(n => n + 1) }
}

/**
 * The model to show and save. One the person did not pick is shown only when the provider's
 * list has it, or when there is no list to be had: never a catalogue's guess the server lacks.
 */
export function modelShown(
    model: string,
    suggested: boolean,
    models: Loaded<SetupModels | undefined> | undefined
): string {
    if (!suggested || models === undefined) return model
    if (models.state === 'loading') return ''
    const list = models.state === 'ready' ? (models.data?.models ?? []) : []
    return list.length === 0 || list.some(m => m.id === model) ? model : ''
}
