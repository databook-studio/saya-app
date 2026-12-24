import { describe, expect, it } from 'vitest'
import { CapabilityError, ProtocolError } from './protocol/errors'
import { parseSessionUpdate } from './protocol/updates'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const advertising = (phaseModels: unknown) => ({
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { setup: { version: 2 }, ...(phaseModels ? { phaseModels } : {}) } },
    },
})

async function ready(phaseModels: unknown = { version: 1 }) {
    const ctx = setup()
    ctx.agent.on('initialize', () => advertising(phaseModels))
    await ctx.client.initialize()
    return ctx
}

const PLAN = { planId: 'p', file: '/h/c.toml', created: false, changes: [] }

describe('phase models: capability', () => {
    it('reads the advertised version; none means the engine has no profiles', async () => {
        const on = await ready({ version: 1 })
        expect(on.client.capabilities?.saya.phaseModels).toEqual({ version: 1 })
        expect(on.client.saya.setup.phaseModels).toBe(true)
        const off = await ready(null)
        expect(off.client.capabilities?.saya.phaseModels).toBeUndefined()
        expect(off.client.saya.setup.phaseModels).toBe(false)
    })

    it('never calls a profile or phase method on an engine that did not advertise them', async () => {
        const { client, agent } = await ready(null)
        await expect(client.saya.setup.profiles()).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.setup.plan({ roles: { plan: 'p' } })).rejects.toBeInstanceOf(
            CapabilityError
        )
        await expect(client.saya.phaseModels('s1')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.setPhaseModel('s1', 'plan', 'p')).rejects.toBeInstanceOf(
            CapabilityError
        )
        expect(
            agent.received.filter(
                f => f.method === '_saya/setup/profiles' || String(f.method).includes('hase')
            )
        ).toEqual([])
    })
})

describe('phase models: profiles', () => {
    it('reads the sanitized base URL of a profile and leaves it out when there is none', async () => {
        const { client, agent } = await ready()
        const base = { provider: 'openai_compatible', layer: 'user', editable: true, usable: true }
        agent.on('_saya/setup/profiles', () => ({
            profiles: [
                { ...base, name: 'gw', model: 'm', baseUrl: 'https://gw.example.com/v1' },
                { ...base, name: 'odd', model: 'm' },
            ],
            roles: {},
        }))
        const { profiles } = await client.saya.setup.profiles()
        expect(profiles[0]?.baseUrl).toBe('https://gw.example.com/v1')
        expect(profiles[1]?.baseUrl).toBeUndefined()
    })

    it('reads profiles with their layer, usability and role bindings', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/profiles', () => ({
            profiles: [
                {
                    name: 'planner',
                    provider: 'anthropic',
                    model: 'claude-x',
                    endpointHost: 'api.example.test',
                    keyName: 'anthropic',
                    description: 'deep planning',
                    layer: 'user',
                    editable: true,
                    usable: true,
                },
                {
                    name: 'fast',
                    provider: 'openai',
                    model: 'gpt-mini',
                    layer: 'project',
                    editable: false,
                    usable: false,
                    problem: 'No key for openai',
                },
            ],
            roles: { plan: { profile: 'planner', layer: 'user', editable: true } },
        }))
        expect(await client.saya.setup.profiles()).toEqual({
            profiles: [
                {
                    name: 'planner',
                    provider: 'anthropic',
                    model: 'claude-x',
                    endpointHost: 'api.example.test',
                    keyName: 'anthropic',
                    description: 'deep planning',
                    layer: 'user',
                    editable: true,
                    usable: true,
                },
                {
                    name: 'fast',
                    provider: 'openai',
                    model: 'gpt-mini',
                    layer: 'project',
                    editable: false,
                    usable: false,
                    problem: 'No key for openai',
                },
            ],
            roles: { plan: { profile: 'planner', layer: 'user', editable: true } },
        })
    })

    it('rejects a profile without a name', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/profiles', () => ({
            profiles: [{ provider: 'a', model: 'm', layer: 'user', editable: true, usable: true }],
            roles: {},
        }))
        await expect(client.saya.setup.profiles()).rejects.toBeInstanceOf(ProtocolError)
    })
})

describe('phase models: plan v3', () => {
    it('passes profile upserts, removals and role bindings (null removes one)', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/plan', () => PLAN)
        const request = {
            profiles: {
                upsert: [
                    {
                        name: 'planner',
                        provider: 'anthropic',
                        model: 'claude-x',
                        keyName: 'anthropic',
                        description: 'deep planning',
                    },
                ],
                remove: ['old'],
            },
            roles: { plan: 'planner', build: null },
        }
        await client.saya.setup.plan(request)
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual(request)
    })
})

describe('phase models: a session', () => {
    const phases = {
        active: 'build',
        plan: { profile: 'planner', provider: 'anthropic', model: 'claude-x', overridden: false },
        build: { profile: null, provider: 'openai', model: 'gpt-x', overridden: true },
        side: { profile: 'fast', provider: 'openai', model: 'gpt-mini', overridden: false },
    }

    it('reads the phase models of a session', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/session/phaseModels', () => phases)
        expect(await client.saya.phaseModels('s1')).toEqual(phases)
        expect(sent(agent, '_saya/session/phaseModels')[0]?.params).toEqual({ sessionId: 's1' })
    })

    it('sets one phase, or hands it back with a null profile', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/session/setPhaseModel', () => phases)
        await client.saya.setPhaseModel('s1', 'plan', 'planner')
        await client.saya.setPhaseModel('s1', 'build', null)
        expect(sent(agent, '_saya/session/setPhaseModel').map(f => f.params)).toEqual([
            { sessionId: 's1', phase: 'plan', profile: 'planner' },
            { sessionId: 's1', phase: 'build', profile: null },
        ])
    })

    it('leaves out a side phase the engine did not send', async () => {
        const { client, agent } = await ready()
        const { side: _side, ...rest } = phases
        agent.on('_saya/session/phaseModels', () => rest)
        expect((await client.saya.phaseModels('s1')).side).toBeUndefined()
    })
})

describe('phase models: the update', () => {
    const wrap = (meta: unknown) => ({
        sessionId: 's1',
        update: { sessionUpdate: 'session_info_update', _meta: meta },
    })

    it('reads a switch, with the problem when the role cannot be used', () => {
        const phaseModel = { phase: 'plan', profile: 'planner', provider: 'a', model: 'm' }
        expect(parseSessionUpdate(wrap({ saya: { phaseModel } })).update).toEqual({
            sessionUpdate: 'session_info_update',
            phaseModel,
        })
        const bad = { ...phaseModel, problem: 'No key' }
        expect(parseSessionUpdate(wrap({ saya: { phaseModel: bad } })).update).toEqual({
            sessionUpdate: 'session_info_update',
            phaseModel: bad,
        })
    })

    it('reads a switch to the main model (a null profile) and ignores a malformed block', () => {
        const main = { phase: 'build', profile: null, provider: 'a', model: 'm' }
        expect(parseSessionUpdate(wrap({ saya: { phaseModel: main } })).update).toMatchObject({
            phaseModel: main,
        })
        expect(
            parseSessionUpdate(wrap({ saya: { phaseModel: { phase: 'side', model: 1 } } })).update
        ).toEqual({ sessionUpdate: 'session_info_update' })
    })
})
