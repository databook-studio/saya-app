import { useEffect, useRef, useState } from 'react'
import type { SetupModels } from '@saya/acp-client'
import type { Facts } from './picker-model'

/** What the picker asks of the engine: one provider's models and their facts. */
export type FactsSource = (provider?: string) => Promise<SetupModels | undefined>

/**
 * The models of each provider, asked for when the picker opens: one request per provider, and a
 * provider the engine could not list is asked again the next time. `''` is the session's provider
 * when the engine does not say which it is.
 */
export function useModelFacts(
    source: FactsSource | undefined,
    providers: readonly string[],
    open: boolean
): Facts {
    const [facts, setFacts] = useState<Facts>({})
    const asked = useRef(new Set<string>())
    const names = providers.join('\n')
    useEffect(() => {
        if (!open || !source) return
        let live = true
        for (const id of names.split('\n')) {
            if (asked.current.has(id)) continue
            asked.current.add(id)
            setFacts(f => ({ ...f, [id]: 'loading' }))
            void source(id === '' ? undefined : id).then(found => {
                if (!found) asked.current.delete(id)
                if (live || found) setFacts(f => ({ ...f, [id]: found ?? null }))
            })
        }
        return () => {
            live = false
        }
    }, [open, source, names])
    return facts
}
