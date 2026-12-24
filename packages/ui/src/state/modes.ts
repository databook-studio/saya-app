import type { ConfigOption, SessionMode, SessionModes } from '@saya/acp-client'

/**
 * A mode that skips approvals is the engine's call: it is listed only when the user opted in,
 * and marked `dangerous`. A mode only named like one (and not marked) is never shown: defense
 * in depth, so a lookalike cannot reach the menu without the confirmation.
 */
const BYPASS =
    /bypass|yolo|danger|skip[ _-]?(perm|approv)|no[ _-]?(perm|approv)|auto[ _-]?approv|dont[ _-]?ask|don't[ _-]?ask/i

/** The same test for an id alone, for a saved preference. */
export const isBypassId = (id: string): boolean => BYPASS.test(id)

export const isBypassMode = (mode: SessionMode): boolean =>
    mode.dangerous === true || BYPASS.test(mode.id) || BYPASS.test(mode.name)

/** The id of the chat's mode when the engine marked it dangerous, else undefined. */
export const dangerousModeId = (modes: SessionModes | undefined): string | undefined =>
    modes?.availableModes.find(m => m.dangerous === true && m.id === modes.currentModeId)?.id

/**
 * The modes to offer: what the engine reported, a dangerous one last (and only when `bypass`
 * says the user opted in), a lookalike never.
 */
export function selectableModes(modes: SessionModes | undefined, bypass = false): SessionMode[] {
    const all = modes?.availableModes ?? []
    const plain = all.filter(m => m.dangerous !== true && !isBypassMode(m))
    const risky = bypass
        ? all.filter(m => m.dangerous === true).map(m => ({ ...m, name: 'Bypass permissions' }))
        : []
    return [...plain, ...risky]
}

export type SelectOption = Extract<ConfigOption, { type: 'select' }>

/** The `model` option, when the engine reports it as a select. */
export function modelOption(options: readonly ConfigOption[]): SelectOption | undefined {
    const found = options.find(o => o.id === 'model')
    return found?.type === 'select' ? found : undefined
}

/** The `effort` option (reasoning effort), present only for a model that has the control. */
export function effortOption(options: readonly ConfigOption[]): SelectOption | undefined {
    const found = options.find(o => o.id === 'effort')
    return found?.type === 'select' ? found : undefined
}

/** The `provider` option: the providers this chat can switch to. Offered only with two or more. */
export function providerOption(options: readonly ConfigOption[]): SelectOption | undefined {
    const found = options.find(o => o.id === 'provider')
    return found?.type === 'select' ? found : undefined
}

/** The `profile` option: configured profiles, offered when the engine has at least one usable. */
export function profileOption(options: readonly ConfigOption[]): SelectOption | undefined {
    const found = options.find(o => o.id === 'profile')
    return found?.type === 'select' ? found : undefined
}
