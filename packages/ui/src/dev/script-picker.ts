import { MODELS, MODES } from './script-data'

const FACTS: Record<string, object> = {
    'saya-fast': { contextWindow: 128_000, priceIn: 0.15, priceOut: 0.6 },
    'saya-deep': { contextWindow: 1_000_000, reasoning: true, priceIn: 3, priceOut: 15 },
}

/** The models that reason, so their chat offers an effort (the scripted list is short). */
const REASONING = new Set(['saya-deep', 'gpt-x', 'claude-x'])

const PROFILES = ['deepseek-1214', 'fast', 'planner']

const select = (
    id: string,
    name: string,
    currentValue: string,
    options: object[],
    category?: string
) => ({
    id,
    name,
    type: 'select',
    currentValue,
    options,
    ...(category ? { category } : {}),
})

/**
 * The model picker's engine side (`?demo=picker`): the chat's profile, facts on each listed
 * model, and an effort option that comes and goes with the model (only the reasoning models).
 */
export class PickerScript {
    private readonly profiles = new Map<string, string>()
    private readonly efforts = new Map<string, string>()

    /** Takes the options this script owns; false leaves the change to the caller (the model). */
    set(sessionId: string, configId: string, value: string): boolean {
        if (configId === 'profile') this.profiles.set(sessionId, value)
        else if (configId === 'effort') this.efforts.set(sessionId, value)
        else return false
        return true
    }

    options(sessionId: string, mode: string, model: string): object[] {
        const named = (value: string) => ({ value, name: value })
        const effort = this.efforts.get(sessionId) ?? 'adaptive'
        return [
            select(
                'mode',
                'Mode',
                mode,
                MODES.map(m => ({ value: m.id, name: m.name }))
            ),
            select(
                'model',
                'Model',
                model,
                [
                    ...(MODELS.some(m => m.value === model) ? [] : [{ value: model, name: model }]),
                    ...MODELS,
                ].map(m => ({
                    ...m,
                    ...(FACTS[m.value] ? { _meta: { saya: FACTS[m.value] } } : {}),
                })),
                'model'
            ),
            select(
                'profile',
                'Profile',
                this.profiles.get(sessionId) ?? PROFILES[0]!,
                PROFILES.map(named),
                'model'
            ),
            ...(REASONING.has(model)
                ? [
                      select(
                          'effort',
                          'Reasoning effort',
                          effort,
                          ['adaptive', 'low', 'medium', 'high'].map(named),
                          'thought_level'
                      ),
                  ]
                : []),
        ]
    }
}
