import { vi } from 'vitest'
import type { ProfilesInfo } from '@saya/acp-client'
import type { SetupApi } from '../src/setup/types'
import { v2Api } from './providers-fakes'

export const INFO: ProfilesInfo = {
    profiles: [
        {
            name: 'planner',
            provider: 'openai',
            model: 'gpt-x',
            description: 'deep planning',
            keyName: 'openai',
            layer: 'user',
            editable: true,
            usable: true,
        },
        {
            name: 'fast',
            provider: 'groq',
            model: 'g-1',
            layer: 'user',
            editable: true,
            usable: true,
        },
        {
            name: 'shared',
            provider: 'mistral',
            model: 'mi-1',
            layer: 'project',
            editable: false,
            usable: false,
            problem: 'No key for mistral',
        },
    ],
    roles: { plan: { profile: 'planner', layer: 'user', editable: true } },
}

/** What a phase models version 2 engine adds: review and escalate roles, a fallback list, settings. */
export const INFO_V2: ProfilesInfo = {
    ...INFO,
    roles: {
        ...INFO.roles,
        review: { profile: 'fast', layer: 'user', editable: true },
    },
    fallback: { profiles: ['fast'], layer: 'user', editable: true },
    reviewAuto: { value: 'off', layer: 'user', editable: true },
    escalateWhen: { value: 'ask', layer: 'user', editable: true },
}

/** A v2 engine that also advertises profiles and roles (`reviewEscalate`: phase models version 2). */
export function phaseApi(
    over: Partial<SetupApi> = {},
    info: ProfilesInfo = INFO,
    reviewEscalate = false
): SetupApi {
    return v2Api({
        phaseModels: true,
        ...(reviewEscalate ? { reviewEscalate: true } : {}),
        profiles: vi.fn(async () => info),
        ...over,
    })
}
