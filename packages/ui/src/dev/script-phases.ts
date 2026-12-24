import type { Params } from './script-details'

type Phase = 'plan' | 'build' | 'side'
interface Profile {
    name: string
    provider: string
    model: string
    description?: string
    layer: string
    editable: boolean
    usable: boolean
    problem?: string
}

/** The scripted engine's `initialize` answer with phase models advertised at a version. */
export const withPhaseModels = (
    init: { agentCapabilities: { _meta: { saya: object } } },
    version: number
): unknown => ({
    ...init,
    agentCapabilities: {
        ...init.agentCapabilities,
        _meta: { saya: { ...init.agentCapabilities._meta.saya, phaseModels: { version } } },
    },
})

const refuse = (message: string): never => {
    throw { code: -32002, message }
}

const slotOf = (p: Profile | undefined, main: string, overridden: boolean) =>
    p
        ? { profile: p.name, provider: p.provider, model: p.model, overridden }
        : { profile: null, provider: 'saya', model: main, overridden }

/**
 * Model profiles and per-phase roles for the scripted engine, shaped like the real contract: two
 * user profiles, one a project file declared that cannot be used, a plan role, per-chat overrides,
 * and plans that change the lot. Nothing here talks to a provider.
 */
export class PhaseScript {
    private profiles: Profile[] = [
        {
            name: 'planner',
            provider: 'anthropic',
            model: 'claude-x',
            description: 'deep planning',
            layer: 'user',
            editable: true,
            usable: true,
        },
        {
            name: 'fast',
            provider: 'openai',
            model: 'gpt-x-mini',
            layer: 'user',
            editable: true,
            usable: true,
        },
        {
            name: 'team',
            provider: 'mistral',
            model: 'mistral-x',
            description: 'shared by the project',
            layer: 'project',
            editable: false,
            usable: false,
            problem: 'No key for mistral',
        },
    ]
    private roles = new Map<Phase, string>([['plan', 'planner']])
    private readonly over = new Map<string, Partial<Record<Phase, string>>>()
    private readonly active = new Map<string, 'plan' | 'build'>()
    private readonly pending = new Map<string, () => void>()
    private planned = 0

    /** `main`: the model a chat uses when no profile is in force. */
    constructor(private readonly main: (sessionId: string) => string) {}

    /** A profile by name, whether or not it can be used. */
    profile(name: string): Profile | undefined {
        return this.profiles.find(p => p.name === name)
    }

    handle(method: string, params: Params): unknown {
        const id = params.sessionId as string
        switch (method) {
            case '_saya/setup/profiles':
                return {
                    profiles: this.profiles,
                    roles: Object.fromEntries(
                        [...this.roles].map(([role, profile]) => [
                            role,
                            { profile, layer: 'user', editable: true },
                        ])
                    ),
                }
            case '_saya/session/phaseModels':
                return this.phases(id)
            case '_saya/session/setPhaseModel':
                return this.set(id, params.phase as Phase, params.profile as string | null)
            case '_saya/setup/plan':
                return params.profiles || params.roles ? this.plan(params) : undefined
            case '_saya/setup/apply': {
                const apply = this.pending.get(params.planId as string)
                if (!apply) return undefined
                this.pending.delete(params.planId as string)
                apply()
                return { written: ['/playground/saya/config.toml'] }
            }
            default:
                return undefined
        }
    }

    /** The chat entered or left plan mode: the phase and the model it now uses. */
    switch(sessionId: string, phase: 'plan' | 'build') {
        this.active.set(sessionId, phase)
        const slot = this.phases(sessionId)[phase]
        return { phase, profile: slot.profile, provider: slot.provider, model: slot.model }
    }

    private phases(sessionId: string) {
        const slot = (phase: Phase) => {
            const override = this.over.get(sessionId)?.[phase]
            const name = override ?? this.roles.get(phase)
            const profile = this.profiles.find(p => p.name === name)
            return slotOf(profile, this.main(sessionId), override !== undefined)
        }
        return {
            active: this.active.get(sessionId) ?? 'build',
            plan: slot('plan'),
            build: slot('build'),
            side: slot('side'),
        }
    }

    private set(sessionId: string, phase: Phase, profile: string | null) {
        const found = this.profiles.find(p => p.name === profile)
        if (profile !== null && !found) refuse(`no profile named ${profile}`)
        if (found && !found.usable) refuse(`${found.name} cannot be used: ${found.problem ?? ''}`)
        const mine = { ...this.over.get(sessionId) }
        if (profile === null) delete mine[phase]
        else mine[phase] = profile
        this.over.set(sessionId, mine)
        return this.phases(sessionId)
    }

    private plan(params: Params) {
        const { upsert = [], remove = [] } = (params.profiles ?? {}) as {
            upsert?: { name: string; provider: string; model: string; description?: string }[]
            remove?: string[]
        }
        const roles = (params.roles ?? {}) as Partial<Record<Phase, string | null>>
        const kept = (role: Phase) => (role in roles ? roles[role] : this.roles.get(role))
        for (const name of remove)
            for (const role of ['plan', 'build', 'side'] as const)
                if (kept(role) === name) refuse(`profile ${name} is used by role ${role}`)
        const changes = [
            ...upsert.map(u => ({
                path: `ai.endpoints.${u.name}`,
                ...(this.profiles.some(p => p.name === u.name) ? { before: 'set' } : {}),
                after: `${u.provider}/${u.model}`,
            })),
            ...remove.map(name => ({ path: `ai.endpoints.${name}`, before: 'set', after: null })),
            ...(['plan', 'build', 'side'] as const)
                .filter(role => role in roles)
                .map(role => ({
                    path: `ai.roles.${role}`,
                    ...(this.roles.has(role) ? { before: this.roles.get(role) } : {}),
                    after: roles[role] ?? null,
                })),
        ]
        const id = `pplan-${++this.planned}`
        this.pending.set(id, () => {
            this.profiles = [
                ...this.profiles.filter(
                    p => !remove.includes(p.name) && !upsert.some(u => u.name === p.name)
                ),
                ...upsert.map((u): Profile => ({
                    ...u,
                    layer: 'user',
                    editable: true,
                    usable: true,
                })),
            ]
            for (const [role, name] of Object.entries(roles))
                if (name === null) this.roles.delete(role as Phase)
                else this.roles.set(role as Phase, name as string)
        })
        return { planId: id, file: '/playground/saya/config.toml', created: false, changes }
    }
}
