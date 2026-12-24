import { useCallback, useEffect, useRef, useState } from 'react'
import type { ChatHost } from '../components/types'
import type { LocalStores } from '../components/useLocalStores'
import { draftBookFor } from '../state/draft-book'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import { blockers, hasRunningCommand } from './blockers'
import type { UpdateOffer } from './types'
import { UpdateDialog, type UpdatePhase } from './UpdateDialog'

const DAY_MS = 24 * 60 * 60 * 1000

type Options = {
    host: ChatHost
    store: SayaStore
    state: StoreState
    needsYou: ReadonlySet<string>
    local: LocalStores
    openLink(url: string): void
    container: HTMLElement | null
}

/** The daily check, the banner, and the one path from a click to a relaunch. */
export function useUpdates(options: Options) {
    const { local } = options
    const host = options.host.updates
    // Nothing is asked until the saved settings say it may be.
    const enabled = local.loaded && local.prefs.checkUpdates
    const [offer, setOffer] = useState<UpdateOffer>()
    const [open, setOpen] = useState(false)
    const [phase, setPhase] = useState<UpdatePhase>({ at: 'idle' })
    // The click's work outlives the render it started in: it asks for what is true now.
    const now = useRef(options)
    useEffect(() => {
        now.current = options
    })

    useEffect(() => {
        if (!host || !enabled) return
        let live = true
        const check = () =>
            host.check().then(
                found => live && found.configured && setOffer(found.offer),
                // Offline, or no release there yet: tried again tomorrow.
                () => {}
            )
        void check()
        const timer = setInterval(() => void check(), DAY_MS)
        return () => {
            live = false
            clearInterval(timer)
        }
    }, [host, enabled])

    const relaunch = useCallback(async () => {
        if (!host) return
        const busy = async () => {
            const { store, needsYou } = now.current
            if (blockers(store.getSnapshot(), needsYou).length > 0) return { at: 'idle' as const }
            if (await hasRunningCommand(store)) return { at: 'idle' as const, job: true }
            return undefined
        }
        const before = await busy()
        if (before) return setPhase(before)
        setPhase({ at: 'downloading' })
        try {
            await host.download()
        } catch {
            return setPhase({ at: 'failed', step: 'downloaded and verified' })
        }
        const after = await busy()
        if (after) return setPhase(after)
        setPhase({ at: 'installing' })
        const { host: chat, local } = now.current
        // What is only in memory, before the app goes away.
        await Promise.all([draftBookFor(chat).flush(), local.memory.flush()])
        try {
            if (!(await host.install())) setPhase({ at: 'idle' })
        } catch {
            setPhase({ at: 'failed', step: 'installed' })
            chat.engine?.restart?.()
        }
    }, [host])

    const shown = enabled ? offer : undefined
    return {
        banner: shown && {
            label: `Relaunch to update to ${shown.version}`,
            onAction: () => setOpen(true),
        },
        dialog: shown && open && (
            <UpdateDialog
                offer={shown}
                phase={phase}
                waiting={blockers(options.state, options.needsYou)}
                onRelaunch={() => void relaunch()}
                onNotes={url => {
                    setOpen(false)
                    options.openLink(url)
                }}
                onClose={() => setOpen(false)}
                container={options.container}
            />
        ),
    }
}
