import type { SetupCheck, SetupModels } from '@saya/acp-client'
import type { Loaded } from '../panel/useLoad'

/** The engine's reason for a missing list holds the status the service answered with. */
const statusIn = (message: string) => /\bHTTP ([45]\d\d)\b/.exec(message)?.[1]

/** What a service at the person's own address said when it was asked for its models. */
export function reached({ live, message = '' }: SetupModels): SetupCheck {
    if (live) return { ok: true, code: 'ok', message: '' }
    const status = statusIn(message)
    // It answered, and has no list to give: that says nothing against the address.
    if (status === '404' || status === '405' || status === '501')
        return { ok: true, code: 'ok', message: '' }
    if (status === '401' || status === '403') return { ok: false, code: 'auth', message }
    if (status === '429') return { ok: false, code: 'rate_limit', message }
    return { ok: false, code: status ? 'other' : 'network', message }
}

/** The service's own list only: the engine fills a missing one with other services' models. */
export function ownList(
    models: Loaded<SetupModels | undefined> & { refresh: () => void; held: boolean }
): typeof models {
    if (models.state !== 'ready' || !models.data || models.data.live) return models
    const message = 'This service gave no list of its models. Type the name of one it has.'
    return { ...models, data: { models: [], live: false, message } }
}
