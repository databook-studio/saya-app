import { describe, expect, it, vi } from 'vitest'
import { CapabilityError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const MCP = {
    maxServers: 32,
    maxErrorChars: 200,
    config: { version: 1, maxConfigured: 8, testSeconds: 30 },
}

async function ready(signIn: unknown = { version: 1, seconds: 300 }) {
    const ctx = setup()
    ctx.agent.on('initialize', () => ({
        ...INIT_RESULT,
        agentCapabilities: {
            ...INIT_RESULT.agentCapabilities,
            _meta: { saya: { mcp: { ...MCP, signIn } } },
        },
    }))
    ctx.agent.on('_saya/mcp/lookUpSignIn', () => ({ ok: true, lookUpId: 'look-1' }))
    await ctx.client.initialize()
    return { ...ctx, signIn: ctx.client.saya.mcp.signIn }
}

const SERVER = { name: 'team', digest: 'd1' }

describe('signing in to an MCP server', () => {
    it('is offered only by an engine that says so', async () => {
        expect((await ready()).client.capabilities?.saya.mcp?.signIn).toEqual({ seconds: 300 })
        for (const other of [null, true, { version: 2, seconds: 5 }]) {
            const { client, agent, signIn } = await ready(other)
            expect(client.capabilities?.saya.mcp?.signIn).toBeUndefined()
            await expect(signIn.start(SERVER)).rejects.toBeInstanceOf(CapabilityError)
            await expect(signIn.cancel('team')).rejects.toBeInstanceOf(CapabilityError)
            await expect(signIn.address('team')).rejects.toBeInstanceOf(CapabilityError)
            await expect(signIn.out('team')).rejects.toBeInstanceOf(CapabilityError)
            expect(agent.received.filter(f => /sign/i.test(String(f.method)))).toEqual([])
        }
    })

    it('looks up first, signs in to what was found, and reads how it ended', async () => {
        const { agent, signIn } = await ready()
        agent.on('_saya/mcp/signIn', () => ({ ok: true }))
        const lookedUp = vi.fn(() => expect(sent(agent, '_saya/mcp/signIn')).toEqual([]))
        expect(await signIn.start(SERVER, lookedUp)).toEqual({ ok: true })
        expect(lookedUp).toHaveBeenCalledOnce()
        expect(sent(agent, '_saya/mcp/lookUpSignIn')[0]?.params).toEqual(SERVER)
        const params = { ...SERVER, lookUpId: 'look-1' }
        expect(sent(agent, '_saya/mcp/signIn')[0]?.params).toEqual(params)
        for (const reason of ['cancelled', 'timed-out', 'failed']) {
            agent.on('_saya/mcp/signIn', () => ({ ok: false, reason, error: 'why' }))
            expect(await signIn.start(SERVER)).toEqual({ ok: false, reason, error: 'why' })
        }
    })

    it('does not sign in where the look-up found nothing', async () => {
        const { agent, signIn } = await ready()
        const lookedUp = vi.fn()
        agent.on('_saya/mcp/lookUpSignIn', () => ({ ok: false, error: 'x', needs: 'client-id' }))
        expect(await signIn.start(SERVER, lookedUp)).toMatchObject({ needs: 'client-id' })
        agent.on('_saya/mcp/lookUpSignIn', () => ({ ok: false, reason: 'cancelled', error: '' }))
        expect(await signIn.start(SERVER, lookedUp)).toMatchObject({ reason: 'cancelled' })
        agent.on('_saya/mcp/lookUpSignIn', () => ({ ok: true }))
        await expect(signIn.start(SERVER, lookedUp)).rejects.toThrow()
        expect(lookedUp).not.toHaveBeenCalled()
        expect(sent(agent, '_saya/mcp/signIn')).toEqual([])
    })

    it('takes anything but a plain yes as not signed in', async () => {
        const { agent, signIn } = await ready()
        for (const reply of [{}, { ok: 'true' }, { ok: 1, reason: 'new' }, { reason: 7 }]) {
            agent.on('_saya/mcp/signIn', () => reply)
            expect(await signIn.start(SERVER)).toEqual({ ok: false, reason: 'failed', error: '' })
        }
        agent.on('_saya/mcp/signIn', () => ({ ok: false, error: 'x'.repeat(9000) }))
        const long = await signIn.start(SERVER)
        expect(long.ok ? 0 : long.error.length).toBeLessThanOrEqual(500)
        agent.on('_saya/mcp/signIn', () => 'ok')
        await expect(signIn.start(SERVER)).rejects.toThrow()
    })

    it('gives the address only when it is a web address', async () => {
        const { agent, signIn } = await ready()
        const url = 'https://login.example.com/authorize?state=s'
        agent.on('_saya/mcp/signInAddress', () => ({ url }))
        expect(await signIn.address('team')).toBe(url)
        const hostile = [
            'javascript:alert(1)',
            'file:///etc/passwd',
            'not an address',
            `https://a.example/${'x'.repeat(20_000)}`,
            7,
            undefined,
        ]
        for (const bad of hostile) {
            agent.on('_saya/mcp/signInAddress', () => ({ url: bad }))
            const failed = await signIn.address('team').catch((e: unknown) => e)
            expect(failed).toBeInstanceOf(Error)
            expect(String(failed)).not.toContain('a.example')
        }
    })

    it('cancels and signs out by name', async () => {
        const { agent, signIn } = await ready()
        agent.on('_saya/mcp/cancelSignIn', () => ({ cancelled: true }))
        agent.on('_saya/mcp/signOut', () => ({ signedOut: true }))
        expect(await signIn.cancel('team')).toBe(true)
        expect(await signIn.out('team')).toBe(true)
        expect(sent(agent, '_saya/mcp/signOut')[0]?.params).toEqual({ name: 'team' })
    })

    it('reads how a listed server stands, and which passed variables are usual', async () => {
        const { client, agent } = await ready()
        const row = {
            name: 'team',
            kind: 'web',
            url: 'https://mcp.example.com/mcp',
            digest: 'd1',
            layer: 'user',
            used: true,
        }
        const program = {
            name: 'docs',
            kind: 'program',
            command: 'x',
            digest: 'd2',
            alsoPassed: ['PATH', 'TOKEN'],
            usualSettings: ['PATH', 'NOT_PASSED', 7],
        }
        agent.on('_saya/mcp/list', () => ({
            servers: [
                { ...row, signInState: 'needed' },
                { ...row, signInState: 'something else' },
                row,
                program,
                { ...program, usualSettings: undefined },
            ],
        }))
        const { servers } = await client.saya.mcp.list()
        expect(servers.map(s => s.signInState)).toEqual([
            'needed',
            undefined,
            undefined,
            undefined,
            undefined,
        ])
        expect(servers[3]).toMatchObject({ usualSettings: ['PATH'] })
        expect(servers[4]).not.toHaveProperty('usualSettings')
    })

    it('reads what a failed test or sign-in needs, and nothing it does not know', async () => {
        const { client, agent, signIn } = await ready()
        const needs = async (value: unknown, ok = false) => {
            agent.on('_saya/mcp/test', () => ({ ok, error: 'x', needs: value }))
            return (await client.saya.mcp.test({ name: 'a', digest: 'd' })).needs
        }
        expect(await needs('sign-in')).toBe('sign-in')
        expect(await needs('key')).toBe('key')
        for (const odd of ['browser', 7, null, { a: 1 }]) expect(await needs(odd)).toBeUndefined()
        expect(await needs('sign-in', true)).toBeUndefined()
        agent.on('_saya/mcp/signIn', () => ({ ok: false, error: 'x', needs: 'client-id' }))
        expect(await signIn.start(SERVER)).toMatchObject({ needs: 'client-id' })
        agent.on('_saya/mcp/signIn', () => ({ ok: false, error: 'x', needs: 'other' }))
        expect(await signIn.start(SERVER)).not.toHaveProperty('needs')
    })
})
