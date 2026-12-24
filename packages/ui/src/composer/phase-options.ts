import type { ModelProfile, PhaseSlot, SessionPhase } from '@saya/acp-client'
import type { SelectOption } from '../state/modes'

export const PHASE_LABEL: Record<SessionPhase, string> = { plan: 'Plan', build: 'Build' }

/** The profiles as the picker's list: one row per usable profile, the chat's choice marked. */
export function profileOption(
    phase: SessionPhase,
    slot: PhaseSlot,
    profiles: readonly ModelProfile[]
): SelectOption {
    return {
        type: 'select',
        id: `phase-${phase}`,
        name: PHASE_LABEL[phase],
        category: 'model',
        currentValue: slot.profile ?? '',
        options: profiles.map(p => ({
            value: p.name,
            name: `${p.name} · ${p.model}`,
            ...(p.description ? { description: p.description } : {}),
        })),
    }
}
