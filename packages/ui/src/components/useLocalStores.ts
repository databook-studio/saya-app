import { useEffect, useState } from 'react'
import { ShellMemoryStore, type ShellMemory } from '../state/memory-store'
import { ChatMetaStore, type ChatMetaMap } from '../state/meta-store'
import { useObservable } from '../state/hooks'
import { SettingsStore, type AppSettings } from '../settings'
import type { ChatHost } from './types'

export interface LocalStores {
    meta: ChatMetaStore
    memory: ShellMemoryStore
    settings: SettingsStore
    metaMap: ChatMetaMap
    remembered: ShellMemory
    prefs: AppSettings
    /** True once the saved state has been read, so nothing is restored from a half-loaded file. */
    loaded: boolean
}

/** The app-owned state next to the engine's: chat names, pins, archive marks, recent folders. */
export function useLocalStores(host: ChatHost): LocalStores {
    const [stores] = useState(() => ({
        meta: new ChatMetaStore(host.metadata),
        memory: new ShellMemoryStore(host.memory),
        settings: new SettingsStore(host.settings),
    }))
    const [loaded, setLoaded] = useState(false)
    useEffect(() => {
        let live = true
        void Promise.all([
            stores.meta.hydrate(),
            stores.memory.hydrate(),
            stores.settings.hydrate(),
        ]).then(() => {
            if (live) setLoaded(true)
        })
        return () => {
            live = false
        }
    }, [stores])
    return {
        ...stores,
        metaMap: useObservable(stores.meta),
        remembered: useObservable(stores.memory),
        prefs: useObservable(stores.settings),
        loaded,
    }
}
