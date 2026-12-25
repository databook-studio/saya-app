import { AcpClient, createMemoryPair, RpcError } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { make, until } from '../../test/store-helpers'
import { ScriptedAgent } from './scripted-agent'

async function setup(reviewEscalate = true) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, phaseModels: true, reviewEscalate })
    const client = new AcpClient({ transport: pair.client })
    await client.initialize()
    const { sessionId } = await client.newSession({ cwd: '/work/notes' })
    return { client, sessionId, pair }
}

describe('the scripted engine: review, fallback and escalation', () => {
    it('advertises version 2 only when asked to', async () => {
        expect((await setup()).client.capabilities?.saya.phaseModels).toEqual({ version: 2 })
        expect((await setup(false)).client.capabilities?.saya.phaseModels).toEqual({ version: 1 })
    })

    it('reports the review and escalate roles, the fallback list and the two settings', async () => {
        const info = await (await setup()).client.saya.setup.profiles()
        expect(info.roles.review?.profile).toBe('fast')
        expect(info.roles.escalate?.profile).toBe('planner')
        expect(info.fallback?.profiles).toEqual(['fast'])
        expect(info.reviewAuto?.value).toBe('off')
        expect(info.escalateWhen?.value).toBe('ask')
    })

    it('plans and applies the new roles and settings without disturbing the old ones', async () => {
        const { client } = await setup()
        const { setup: s } = client.saya
        const plan = await s.plan({
            roles: { review: null, fallback: ['planner', 'fast'], build: 'fast' },
            review: { auto: 'after_changes' },
            escalation: { when: 'auto' },
        })
        expect(plan.changes.map(c => c.path)).toEqual([
            'ai.roles.build',
            'ai.roles.review',
            'ai.roles.fallback',
            'ai.review.auto',
            'ai.escalation.when',
        ])
        await s.apply(plan.planId)
        const info = await s.profiles()
        expect(info.roles.review).toBeUndefined()
        expect(info.roles.build?.profile).toBe('fast')
        expect(info.fallback?.profiles).toEqual(['planner', 'fast'])
        expect(info.reviewAuto?.value).toBe('after_changes')
        expect(info.escalateWhen?.value).toBe('auto')
        expect(Object.keys(info.roles).sort()).toEqual(['build', 'escalate', 'plan'])
    })

    it('puts the review model in the phases of a chat', async () => {
        const { client, sessionId } = await setup()
        expect((await client.saya.phaseModels(sessionId)).review).toMatchObject({ profile: 'fast' })
    })

    it('escalates a chat now and reports it', async () => {
        const { client, sessionId } = await setup()
        await client.saya.escalate(sessionId)
        const phases = await client.saya.phaseModels(sessionId)
        expect(phases.escalated).toMatchObject({ profile: 'planner', model: 'claude-x' })
        expect(phases.build).toMatchObject({ profile: 'planner', overridden: true })
    })

    it('refuses a review and an escalation on a version 1 script', async () => {
        const { client, sessionId } = await setup(false)
        await expect(client.saya.review(sessionId)).rejects.toBeDefined()
        await expect(client.saya.escalate(sessionId)).rejects.toBeDefined()
    })

    it('refuses to escalate when no stronger model is set', async () => {
        const { client, sessionId } = await setup()
        const plan = await client.saya.setup.plan({ roles: { escalate: null } })
        await client.saya.setup.apply(plan.planId)
        const error = await client.saya.escalate(sessionId).catch(e => e)
        expect((error as RpcError).code).toBe(-32002)
    })
})

describe('the scripted engine: the demo turns', () => {
    async function store() {
        const pair = createMemoryPair()
        new ScriptedAgent(pair.agent, { delayMs: 0, phaseModels: true, reviewEscalate: true })
        const s = make(new AcpClient({ transport: pair.client }))
        await s.start('/work/notes')
        await s.newSession()
        await s.loadPhases()
        return s
    }
    const notes = (s: Awaited<ReturnType<typeof store>>) =>
        s
            .active()
            ?.items.filter(i => i.kind === 'notice')
            .map(i => (i as { text: string }).text)

    it('runs a review: says which model reviews, streams a review, and ends the turn', async () => {
        const s = await store()
        await s.review()
        expect(notes(s)).toEqual(['Review started', 'Reviewing with gpt-x-mini'])
        expect(s.active()?.items.some(i => i.kind === 'agent')).toBe(true)
        expect(s.active()?.turn.status).toBe('idle')
    })

    it('falls back, then asks before a stronger model, and escalates when allowed', async () => {
        const pair = createMemoryPair()
        new ScriptedAgent(pair.agent, { delayMs: 0, phaseModels: true, reviewEscalate: true })
        const client = new AcpClient({ transport: pair.client })
        client.onPermissionRequest(request => {
            expect(request.escalation).toMatchObject({ profile: 'planner', model: 'claude-x' })
            return { outcome: 'selected', optionId: 'allow_once' }
        })
        const s = make(client)
        await s.start('/work/notes')
        await s.newSession()
        await s.loadPhases()
        await s.send('Fix the failing test, it keeps failing.')
        await until(() => expect(notes(s)).toContain('Escalated to claude-x'))
        expect(notes(s)?.[0]).toMatch(/^Switched to .*: .* was unavailable$/)
        expect(s.active()?.phases?.escalated).toMatchObject({ model: 'claude-x' })
    })

    it('keeps going on the same model when the person declines', async () => {
        const pair = createMemoryPair()
        new ScriptedAgent(pair.agent, { delayMs: 0, phaseModels: true, reviewEscalate: true })
        const client = new AcpClient({ transport: pair.client })
        client.onPermissionRequest(() => ({ outcome: 'selected', optionId: 'reject_once' }))
        const s = make(client)
        await s.start('/work/notes')
        await s.newSession()
        await s.loadPhases()
        await s.send('Fix the failing test, it keeps failing.')
        expect(notes(s)?.some(n => n.startsWith('Escalated'))).toBe(false)
        expect(s.active()?.phases?.escalated).toBeUndefined()
    })
})
