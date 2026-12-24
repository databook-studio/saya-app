import { MODES } from './script-data'
import type { Params } from './script-details'

const PATH = 'permissions.allow_bypass_in_editors'
const FILE = '/playground/saya/config.toml'

const BYPASS_MODE = {
    id: 'bypass',
    name: 'Bypass permissions',
    _meta: { saya: { dangerous: true } },
}

/**
 * The opt-in to a bypass mode (`?demo=bypass`): it starts on. While it is on the engine lists its
 * dangerous mode and accepts it; turning it off in settings takes both away for new chats.
 */
export class BypassScript {
    private allowed = true
    private planned: boolean | undefined

    /** `initialize` with the capability added. */
    capabilities(init: { agentCapabilities: { _meta: { saya: object } } }): unknown {
        const { agentCapabilities } = init
        const saya = { ...agentCapabilities._meta.saya, bypass: { allowed: this.allowed } }
        return { ...init, agentCapabilities: { ...agentCapabilities, _meta: { saya } } }
    }

    modes(): unknown[] {
        return this.allowed ? [...MODES, BYPASS_MODE] : MODES
    }

    /** Refuses a switch into bypass while the opt-in is off. */
    check(modeId: string): void {
        if (modeId === 'bypass' && !this.allowed)
            throw { code: -32602, message: 'bypass is not allowed' }
    }

    handle(method: string, params: Params): unknown {
        const settings = params.settings as Record<string, unknown> | undefined
        if (method === '_saya/setup/settings')
            return {
                values: [],
                allowBypassInEditors: { value: this.allowed, layer: 'user', editable: true },
            }
        if (method === '_saya/setup/plan' && typeof settings?.allowBypassInEditors === 'boolean') {
            this.planned = settings.allowBypassInEditors
            return {
                planId: 'plan-bypass',
                file: FILE,
                created: false,
                changes: [
                    { path: PATH, before: String(this.allowed), after: String(this.planned) },
                ],
            }
        }
        if (method === '_saya/setup/apply' && params.planId === 'plan-bypass') {
            this.allowed = this.planned ?? this.allowed
            return { written: [FILE] }
        }
        return undefined
    }
}
