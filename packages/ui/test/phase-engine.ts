import { fakeSetup, INIT, MODES } from './fake-engine'
import { select } from './provider-engine'

export const PHASES = {
    active: 'build',
    plan: { profile: 'planner', provider: 'anthropic', model: 'claude-x', overridden: false },
    build: { profile: null, provider: 'openai', model: 'gpt-x', overridden: false },
}

export const PROFILES = {
    profiles: [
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
            model: 'gpt-mini',
            layer: 'user',
            editable: true,
            usable: true,
        },
        {
            name: 'broken',
            provider: 'mistral',
            model: 'm-1',
            layer: 'project',
            editable: false,
            usable: false,
            problem: 'No key for mistral',
        },
    ],
    roles: { plan: { profile: 'planner', layer: 'user', editable: true } },
}

/** What a version 2 engine adds: a review model, and the chat's phases include it. */
export const PHASES_V2 = {
    ...PHASES,
    review: { profile: 'fast', provider: 'openai', model: 'gpt-mini', overridden: false },
}

export const PROFILES_V2 = {
    ...PROFILES,
    roles: {
        ...PROFILES.roles,
        review: { profile: 'fast', layer: 'user', editable: true },
        escalate: { profile: 'planner', layer: 'user', editable: true },
        fallback: { profiles: ['fast'], layer: 'user', editable: true },
    },
    review: { auto: 'off', layer: 'user', editable: true },
    escalation: { when: 'ask', layer: 'user', editable: true },
}

const advertising = (phases: boolean, version: number) => ({
    ...INIT,
    agentCapabilities: {
        ...INIT.agentCapabilities,
        _meta: {
            saya: { setup: { version: 2 }, ...(phases ? { phaseModels: { version } } : {}) },
        },
    },
})

/**
 * A v2 setup engine that advertises phase models (or not), with a profile list. `version` 2 is
 * the engine with a review model, fallback and escalation.
 */
export function phaseEngine(phases = true, version = 1) {
    const s = fakeSetup()
    s.engine.on('initialize', () => advertising(phases, version))
    // The chat's own model, as the button beside Send names it.
    let opened = 0
    s.engine.on('session/new', () => ({
        sessionId: `s${++opened}`,
        modes: MODES,
        configOptions: [select('model', 'gpt-x', ['gpt-x', 'gpt-mini'])],
    }))
    s.engine.on('_saya/session/phaseModels', () => (version >= 2 ? PHASES_V2 : PHASES))
    s.engine.on('_saya/setup/profiles', () => (version >= 2 ? PROFILES_V2 : PROFILES))
    return s
}
