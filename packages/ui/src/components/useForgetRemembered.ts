import { useCallback } from 'react'
import type { Remembered } from '../state/tool-labels'
import type { SayaStore } from '../state/store'

async function listedId(store: SayaStore, sessionId: string, { line, everywhere }: Remembered) {
    const { memory } = await store.client.sessionDetails(sessionId)
    const scope = everywhere ? 'everywhere' : 'project'
    return memory.items.find(
        i =>
            (i.scope ?? 'project') === scope &&
            (i.text === line || (i.text.length >= 200 && line.startsWith(i.text)))
    )?.id
}

/**
 * Forgetting from the chat, by the id the engine gave the line. An older engine gives none, so
 * the line is found in what it lists now (a long one is listed cut).
 */
export function useForgetRemembered(store: SayaStore, sessionId: string | undefined) {
    const forget = useCallback(
        async (entry: Remembered) => {
            const id = entry.id ?? (await listedId(store, sessionId!, entry))
            if (id === undefined) return false
            const forgotten = await store.client.saya.memoryForget(sessionId!, id)
            await store.refreshDetails(sessionId)
            return forgotten
        },
        [store, sessionId]
    )
    return sessionId ? forget : undefined
}
