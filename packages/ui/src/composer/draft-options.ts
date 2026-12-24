import type {
    ConfigOption,
    ConfigOptionChoice,
    ProfilesInfo,
    SessionModes,
    SetupModels,
} from '@saya/acp-client'
import type { DraftSettings } from '../state/types'

/**
 * The modes the engine offers, for a chat that has no session to ask yet. Once any chat has been
 * opened the engine's own list replaces this. A bypass mode is never among them.
 */
export const DRAFT_MODES: SessionModes = {
    currentModeId: 'ask',
    availableModes: [
        { id: 'ask', name: 'Ask' },
        { id: 'accept-edits', name: 'Accept edits' },
        { id: 'read-only', name: 'Read only' },
        { id: 'plan', name: 'Plan' },
    ],
}

const EFFORTS = ['adaptive', 'low', 'medium', 'high']
const label = (value: string) => value.charAt(0).toUpperCase() + value.slice(1)

type Input = {
    info: ProfilesInfo | undefined
    models: SetupModels | undefined
    draft: DraftSettings
    /** The model a chat would use with no profile, when the engine says. */
    current?: string | undefined
}

/** The profile a draft is on: the person's choice, else the build role, else none. */
export function draftProfile(info: ProfilesInfo | undefined, draft: DraftSettings) {
    const usable = info?.profiles.filter(p => p.usable) ?? []
    const wanted = draft.profile ?? info?.roles.build?.profile
    return { usable, chosen: usable.find(p => p.name === wanted) }
}

function modelChoices(models: SetupModels | undefined): ConfigOptionChoice[] {
    return (models?.models ?? []).map(m => {
        const facts = {
            ...(m.contextWindow !== undefined ? { contextWindow: m.contextWindow } : {}),
            ...(m.reasoning !== undefined ? { reasoning: m.reasoning } : {}),
            ...(m.price ? { priceIn: m.price.input, priceOut: m.price.output } : {}),
            ...(m.chat === false ? { chat: false as const } : {}),
        }
        return {
            value: m.id,
            name: m.id,
            ...(Object.keys(facts).length > 0 ? { facts } : {}),
        }
    })
}

/**
 * The profile, model and effort controls for a chat with no session yet, shaped as the options
 * a session offers so the same control draws them: profiles from the engine's setup list (the
 * build role selected), the chosen profile's provider's live models with their facts, and an
 * effort that appears only when the chosen model reasons.
 */
export function draftOptions({ info, models, draft, current }: Input): ConfigOption[] {
    const { usable, chosen } = draftProfile(info, draft)
    const options: ConfigOption[] = []
    if (usable.length > 0)
        options.push({
            type: 'select',
            id: 'profile',
            name: 'Profile',
            category: 'model',
            currentValue: chosen?.name ?? '',
            options: usable.map(p => ({
                value: p.name,
                name: p.name,
                ...(p.description ? { description: p.description } : {}),
            })),
        })
    const id = draft.model ?? chosen?.model ?? current
    if (id === undefined) return options
    const listed = modelChoices(models)
    const choices = listed.some(c => c.value === id) ? listed : [{ value: id, name: id }, ...listed]
    // Current first, as the engine lists it.
    choices.sort((a, b) => Number(b.value === id) - Number(a.value === id))
    options.push({
        type: 'select',
        id: 'model',
        name: 'Model',
        category: 'model',
        currentValue: id,
        options: choices,
    })
    if (choices.find(c => c.value === id)?.facts?.reasoning === true)
        options.push({
            type: 'select',
            id: 'effort',
            name: 'Reasoning effort',
            category: 'thought_level',
            currentValue: draft.effort ?? 'adaptive',
            options: EFFORTS.map(value => ({ value, name: label(value) })),
        })
    return options
}
