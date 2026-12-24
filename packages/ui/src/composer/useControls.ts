import { useMemo } from 'react'
import type { ChatActions } from '../state/chat-actions'
import { emptySession } from '../state/session-view'
import type { SessionView, StoreState } from '../state/types'
import { DRAFT_MODES } from './draft-options'
import { useDraftOptions } from './useDraftOptions'

/** The model, effort and mode controls: a chat's own, or the draft's before its first message. */
export interface Controls {
    /** What the controls read: the session, or a stand-in holding the draft's options. */
    view: SessionView
    draft: boolean
    onModel(value: string): void
    onProfile(value: string): void
    onEffort(value: string): void
    onMode(value: string): void
}

/**
 * With a session the controls act on it. Without one they edit the draft (kept in the store, sent
 * with the first message), built from what the engine offers for a new chat.
 */
export function useControls(
    actions: ChatActions,
    session: SessionView | undefined,
    state: StoreState,
    cwd: string
): Controls {
    const ready = state.engine.state === 'ready'
    const options = useDraftOptions(actions, state.draft, session === undefined && ready)
    const modes = state.knownModes ?? DRAFT_MODES
    const chosen = state.draft.mode
    const view = useMemo(
        () => ({
            ...emptySession('', cwd),
            configOptions: options,
            modes: { ...modes, currentModeId: chosen ?? DRAFT_MODES.currentModeId },
        }),
        [options, modes, chosen, cwd]
    )
    if (session)
        return {
            view: session,
            draft: false,
            onModel: v => void actions.setModel(v),
            onProfile: v => void actions.setProfile(v),
            onEffort: v => void actions.setEffort(v),
            onMode: v => void actions.setMode(v),
        }
    return {
        view,
        draft: true,
        // A new model may not reason, and a new profile has its own model: start those over.
        onModel: model => actions.setDraft({ model, effort: undefined }),
        onProfile: profile => actions.setDraft({ profile, model: undefined, effort: undefined }),
        onEffort: effort => actions.setDraft({ effort }),
        onMode: mode => actions.setDraft({ mode }),
    }
}
