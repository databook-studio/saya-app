import { useEffect, useState, type ReactNode } from 'react'
import type { ProfilesInfo } from '@saya/acp-client'
import { ThisChat } from '../composer/ThisChat'
import type { ModelPopoverProps } from '../composer/ModelPopover'
import { ReviewActions } from '../composer/ReviewActions'
import type { ChatActions } from '../state/chat-actions'
import type { EngineFeatures, SessionView } from '../state/types'

/** What the engine's phase models add to a chat's composer. */
export interface PhaseControls {
    /** Under the model list: the model of each phase, and the stronger model. */
    thisChat: ModelPopoverProps['thisChat']
    /** The plain Review button under the box. */
    review: ReactNode
}

/**
 * The "This chat" section of the model popover and the Review button, for a chat; nothing when
 * the engine offers none of it. Reads the chat's phases once it is open and the engine's profiles
 * and roles for the list and for whether a stronger model is set.
 */
export function usePhaseControls(
    actions: ChatActions,
    session: SessionView | undefined,
    features: EngineFeatures
): PhaseControls {
    const offered = features.phaseModels === true
    const reviewable = features.reviewEscalate === true
    const id = session?.sessionId
    const loaded = session?.phases !== undefined
    const [info, setInfo] = useState<ProfilesInfo>()
    // The engine's sentence for a chat where no review can run; it belongs to that chat only.
    const [blocked, setBlocked] = useState<{ id: string; text: string }>()
    useEffect(() => {
        if (offered && id && !loaded) void actions.loadPhases()
    }, [offered, id, loaded, actions])
    useEffect(() => {
        if (!offered || !id) return
        let live = true
        void actions.phaseInfo().then(found => live && setInfo(found))
        return () => {
            live = false
        }
    }, [offered, id, actions])
    if (!offered || !session) return { thisChat: undefined, review: undefined }
    const busy = session.turn.status !== 'idle' || session.settingsPending
    const usable = info?.profiles.filter(p => p.usable) ?? []
    const stronger = info?.roles.escalate?.profile
    const escalate = stronger
        ? {
              target: info?.profiles.find(p => p.name === stronger)?.model,
              used: session.phases?.escalated !== undefined,
              onEscalate: () => void actions.escalate(),
          }
        : undefined
    const phases = session.phases
    return {
        thisChat: phases
            ? close => (
                  <ThisChat
                      phases={phases}
                      profiles={usable}
                      busy={busy}
                      onPick={(phase, profile) => void actions.setPhaseModel(phase, profile)}
                      escalate={reviewable ? escalate : undefined}
                      close={close}
                  />
              )
            : undefined,
        review: reviewable && (
            <ReviewActions
                busy={busy}
                blocked={blocked?.id === session.sessionId ? blocked.text : undefined}
                onReview={() =>
                    void actions
                        .review()
                        .then(text => text && setBlocked({ id: session.sessionId, text }))
                }
            />
        ),
    }
}
