import { providerName } from '../utils/provider-name'
import type { PhaseModelUpdate, PhaseSlot, SessionPhase } from '@saya/acp-client'
import { pushItem } from './session-view'
import type { SessionView } from './types'

const WORDS: Record<SessionPhase | 'review', { doing: string; name: string }> = {
    plan: { doing: 'Planning', name: 'planning' },
    build: { doing: 'Building', name: 'building' },
    review: { doing: 'Reviewing', name: 'review' },
}

const notice = (view: SessionView, text: string, level: 'info' | 'error' = 'info') =>
    pushItem(view, { kind: 'notice', level, text })

/** The provider of the model that was in use for a phase, when the chat's phases are known. */
const providerBefore = (view: SessionView, phase: PhaseModelUpdate['phase']): string => {
    const before = view.phases
    const slot = phase === 'review' ? (before?.review ?? before?.build) : before?.[phase]
    return slot ? providerName(slot.provider) : 'the provider'
}

/**
 * A model change the engine announced, and the one line of why. A phase switch moves the active
 * phase. A fallback is for the rest of one turn, so the configured model is left as it is and
 * only the notice says what happened. An escalation moves the chat to the stronger model, as an
 * override. A review is only announced. A problem changes nothing (the chat stays on its model)
 * and says why. Without the chat's phases loaded there is nothing to move: only the notice is added.
 */
export function applyPhaseUpdate(view: SessionView, update: PhaseModelUpdate): SessionView {
    const { phase, problem, reason } = update
    if (problem !== undefined)
        return notice(view, `The ${WORDS[phase].name} model is not available: ${problem}`, 'error')
    if (reason === 'fallback') {
        return notice(
            view,
            `Switched to ${update.model}: ${providerBefore(view, phase)} was unavailable`
        )
    }
    if (reason === 'review') return notice(view, `Reviewing with ${update.model}`)
    if (reason === 'escalate') return escalated(view, update)
    if (phase === 'review') return view
    return switched(view, { ...update, phase })
}

function escalated(view: SessionView, update: PhaseModelUpdate): SessionView {
    const { profile, provider, model } = update
    const phase = update.phase === 'review' ? 'build' : update.phase
    const before = view.phases
    const next = before
        ? {
              ...view,
              phases: {
                  ...before,
                  [phase]: { profile, provider, model, overridden: true } satisfies PhaseSlot,
                  escalated: { profile, provider, model },
              },
          }
        : view
    return notice(next, `Escalated to ${model}`)
}

function switched(
    view: SessionView,
    update: PhaseModelUpdate & { phase: SessionPhase }
): SessionView {
    const { phase } = update
    const before = view.phases
    const changed = (before?.active ?? 'build') !== phase
    const slot: PhaseSlot = {
        profile: update.profile,
        provider: update.provider,
        model: update.model,
        overridden: before?.[phase].overridden ?? false,
    }
    const next = before ? { ...view, phases: { ...before, active: phase, [phase]: slot } } : view
    return changed ? notice(next, `${WORDS[phase].doing} with ${update.model}`) : next
}
