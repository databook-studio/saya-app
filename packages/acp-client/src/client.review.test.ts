import { describe, expect, it } from 'vitest'
import { CapabilityError, RpcError } from './protocol/errors'
import { parsePermissionRequest } from './protocol/permission'
import { parseSessionUpdate } from './protocol/updates'
import { INIT_RESULT, SILENT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const advertising = (version: number) => ({
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: { saya: { setup: { version: 2 }, phaseModels: { version } } },
    },
})

async function ready(version = 2) {
    const ctx = setup()
    ctx.agent.on('initialize', () => advertising(version))
    await ctx.client.initialize()
    return ctx
}

const PLAN = { planId: 'p', file: '/h/c.toml', created: false, changes: [] }
const SLOT = { profile: 'strong', provider: 'anthropic', model: 'claude-x' }

describe('review and escalation: the version gate', () => {
    it('never calls the new methods or sends the new plan fields to a version 1 engine', async () => {
        const { client, agent } = await ready(1)
        await expect(client.saya.review('s1')).rejects.toBeInstanceOf(CapabilityError)
        await expect(client.saya.escalate('s1')).rejects.toBeInstanceOf(CapabilityError)
        for (const request of [
            { roles: { review: 'a' } },
            { roles: { fallback: ['a'] } },
            { roles: { escalate: null } },
            { review: { auto: 'off' as const } },
            { escalation: { when: 'ask' as const } },
        ])
            await expect(client.saya.setup.plan(request)).rejects.toBeInstanceOf(CapabilityError)
        expect(agent.received.filter(f => String(f.method).startsWith('_saya/'))).toEqual([])
    })

    it('still plans the version 1 roles on a version 1 engine', async () => {
        const { client, agent } = await ready(1)
        agent.on('_saya/setup/plan', () => PLAN)
        await client.saya.setup.plan({ roles: { plan: 'p', build: null } })
        expect(sent(agent, '_saya/setup/plan')).toHaveLength(1)
    })

    it('says whether the engine offers review and escalation', async () => {
        expect((await ready(2)).client.saya.setup.reviewEscalate).toBe(true)
        expect((await ready(1)).client.saya.setup.reviewEscalate).toBe(false)
    })
})

describe('review and escalation: profiles', () => {
    it('reads the review, escalate and fallback roles and the two settings', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/profiles', () => ({
            profiles: [],
            roles: {
                plan: { profile: 'p', layer: 'user', editable: true },
                review: { profile: 'rev', layer: 'user', editable: true },
                escalate: { profile: 'strong', layer: 'project', editable: false },
                fallback: { profiles: ['a', 'b'], layer: 'user', editable: true },
            },
            review: { auto: 'after_changes', layer: 'user', editable: true },
            escalation: { when: 'ask', layer: 'user', editable: true },
        }))
        expect(await client.saya.setup.profiles()).toEqual({
            profiles: [],
            roles: {
                plan: { profile: 'p', layer: 'user', editable: true },
                review: { profile: 'rev', layer: 'user', editable: true },
                escalate: { profile: 'strong', layer: 'project', editable: false },
            },
            fallback: { profiles: ['a', 'b'], layer: 'user', editable: true },
            reviewAuto: { value: 'after_changes', layer: 'user', editable: true },
            escalateWhen: { value: 'ask', layer: 'user', editable: true },
        })
    })

    it('ignores a setting it does not know rather than failing', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/profiles', () => ({
            profiles: [],
            roles: { fallback: { profiles: ['a', 7], layer: 'user', editable: true } },
            review: { auto: 'sometimes', layer: 'user', editable: true },
            escalation: { when: 'never', layer: 'user', editable: true },
        }))
        const info = await client.saya.setup.profiles()
        expect(info.fallback?.profiles).toEqual(['a'])
        expect(info.reviewAuto).toBeUndefined()
        expect(info.escalateWhen).toBeUndefined()
    })
})

describe('review and escalation: plan v3', () => {
    it('passes the new roles, the fallback list and the two settings', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/setup/plan', () => PLAN)
        const request = {
            roles: { review: 'rev', escalate: null, fallback: ['a', 'b'] },
            review: { auto: 'after_changes' as const },
            escalation: { when: 'auto' as const },
        }
        await client.saya.setup.plan(request)
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual(request)
    })
})

describe('review and escalation: a session', () => {
    it('reads the review phase and the escalation of a chat', async () => {
        const { client, agent } = await ready()
        const base = {
            active: 'build',
            plan: { profile: null, provider: 'a', model: 'm', overridden: false },
            build: { profile: null, provider: 'a', model: 'm', overridden: false },
        }
        agent.on('_saya/session/phaseModels', () => ({
            ...base,
            review: { profile: 'rev', provider: 'b', model: 'r-1', overridden: false },
            escalated: SLOT,
        }))
        const phases = await client.saya.phaseModels('s1')
        expect(phases.review).toEqual({
            profile: 'rev',
            provider: 'b',
            model: 'r-1',
            overridden: false,
        })
        expect(phases.escalated).toEqual(SLOT)
    })

    it('starts a review and says how the turn ended', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/session/review', () => ({ stopReason: 'end_turn' }))
        expect(await client.saya.review('s1')).toEqual({ stopReason: 'end_turn' })
        expect(sent(agent, '_saya/session/review')[0]?.params).toEqual({ sessionId: 's1' })
    })

    it('accepts an answer without a stop reason', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/session/review', () => ({}))
        expect(await client.saya.review('s1')).toEqual({})
    })

    it('keeps the engine sentence when a review is refused', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/session/review', () => {
            throw { code: -32002, message: 'Review needs a git repository.' }
        })
        const error = await client.saya.review('s1').catch((e: unknown) => e)
        expect(error).toBeInstanceOf(RpcError)
        expect((error as RpcError).detail).toBe('Review needs a git repository.')
    })

    it('switches to the stronger model now', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/session/escalate', () => SLOT)
        await client.saya.escalate('s1')
        expect(sent(agent, '_saya/session/escalate')[0]?.params).toEqual({ sessionId: 's1' })
    })

    it('does not wait on an engine that never answers a review past the caller signal', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/session/review', () => SILENT)
        const controller = new AbortController()
        const pending = client.saya.review('s1', controller.signal)
        controller.abort()
        await expect(pending).rejects.toBeDefined()
    })
})

describe('review and escalation: the updates and the ask', () => {
    const wrap = (phaseModel: unknown) => ({
        sessionId: 's1',
        update: { sessionUpdate: 'session_info_update', _meta: { saya: { phaseModel } } },
    })

    it('reads the reason of a switch and the review phase', () => {
        const base = { profile: 'x', provider: 'a', model: 'm' }
        for (const [phase, reason] of [
            ['build', 'fallback'],
            ['plan', 'escalate'],
            ['review', 'review'],
            ['build', 'phase'],
            ['build', 'override'],
        ] as const)
            expect(parseSessionUpdate(wrap({ ...base, phase, reason })).update).toMatchObject({
                phaseModel: { phase, reason },
            })
    })

    it('leaves the reason out when the engine sent none or one it does not know', () => {
        const base = { phase: 'build', profile: null, provider: 'a', model: 'm' }
        expect(parseSessionUpdate(wrap(base)).update).toEqual({
            sessionUpdate: 'session_info_update',
            phaseModel: base,
        })
        expect(parseSessionUpdate(wrap({ ...base, reason: 'whim' })).update).toEqual({
            sessionUpdate: 'session_info_update',
            phaseModel: base,
        })
    })

    const ask = (meta?: unknown) => ({
        sessionId: 's1',
        toolCall: { toolCallId: 'esc', title: 'Switch model', kind: 'switch_mode' },
        options: [
            { optionId: 'allow', name: 'Allow', kind: 'allow_once' },
            { optionId: 'reject', name: 'Keep going', kind: 'reject_once' },
        ],
        ...(meta ? { _meta: meta } : {}),
    })

    it('reads what an escalation ask is about', () => {
        const escalation = { profile: 'strong', model: 'claude-x', reason: 'Three failed tries.' }
        expect(parsePermissionRequest(ask({ saya: { escalation } })).escalation).toEqual(escalation)
    })

    it('leaves an ordinary ask, or a malformed escalation, as it was', () => {
        expect(parsePermissionRequest(ask()).escalation).toBeUndefined()
        expect(
            parsePermissionRequest(ask({ saya: { escalation: { model: 3 } } })).escalation
        ).toBeUndefined()
    })
})

describe('review: a turn that outlasts the request timeout', () => {
    it('waits for the engine to end the review, however long it takes', async () => {
        const { client, agent } = await (async () => {
            const ctx = setup({ requestTimeoutMs: 20 })
            ctx.agent.on('initialize', () => advertising(2))
            await ctx.client.initialize()
            return ctx
        })()
        agent.on('_saya/session/review', () => SILENT)
        const run = client.saya.review('s1')
        await new Promise(r => setTimeout(r, 80))
        agent.send({
            id: sent(agent, '_saya/session/review')[0]?.id,
            result: { stopReason: 'end_turn' },
        })
        await expect(run).resolves.toEqual({ stopReason: 'end_turn' })
    })
})
