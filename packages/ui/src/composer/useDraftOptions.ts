import type { ConfigOption, SetupModels } from '@saya/acp-client'
import { useEffect, useMemo, useState } from 'react'
import type { ChatActions } from '../state/chat-actions'
import type { DraftBase } from '../state/store-phases'
import type { DraftSettings } from '../state/types'
import { draftOptions, draftProfile } from './draft-options'

/**
 * The profile, model and effort options of a chat with no session: the engine's profiles and
 * default model once, and the live models of the provider the chosen profile uses (asked again
 * only when that provider changes). `enabled` false asks nothing.
 */
export function useDraftOptions(
    actions: ChatActions,
    draft: DraftSettings,
    enabled: boolean
): ConfigOption[] {
    const [base, setBase] = useState<DraftBase>()
    useEffect(() => {
        if (!enabled) return
        let live = true
        void actions.draftBase().then(found => live && setBase(found))
        return () => {
            live = false
        }
    }, [actions, enabled])
    const provider = draftProfile(base?.info, draft).chosen?.provider ?? base?.provider
    const [models, setModels] = useState<{ provider: string | undefined; list: SetupModels }>()
    useEffect(() => {
        if (!enabled || !base) return
        let live = true
        void actions.modelFacts(provider).then(list => {
            if (live && list) setModels({ provider, list })
        })
        return () => {
            live = false
        }
    }, [actions, enabled, base, provider])
    const listed = models?.provider === provider ? models?.list : undefined
    return useMemo(
        () => draftOptions({ info: base?.info, models: listed, draft, current: base?.model }),
        [base, listed, draft]
    )
}
