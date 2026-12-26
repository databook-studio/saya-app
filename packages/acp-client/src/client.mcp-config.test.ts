import { describe, expect, it } from 'vitest'
import { CapabilityError } from './protocol/errors'
import { INIT_RESULT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const advertising = (saya: Record<string, unknown>) => ({
    ...INIT_RESULT,
    agentCapabilities: { ...INIT_RESULT.agentCapabilities, _meta: { saya } },
})

const NEW = {
    mcp: {
        maxServers: 32,
        maxErrorChars: 200,
        config: { version: 1, maxConfigured: 8, testSeconds: 30 },
    },
    setup: { version: 3, webSearch: { providers: ['searxng', 'brave', 'other'], test: true } },
}

async function ready(saya: Record<string, unknown> = NEW) {
    const ctx = setup()
    ctx.agent.on('initialize', () => advertising(saya))
    await ctx.client.initialize()
    return ctx
}

const PROGRAM = {
    name: 'docs',
    kind: 'program',
    command: 'npx',
    args: ['-y', 'docs'],
    folder: '/home/me',
    foundAt: '/usr/local/bin/npx',
    alsoPassed: ['PATH'],
    env: [{ name: 'T', from: 'keyring', key: 'mcp.docs.t', ownKey: true, resolves: true }],
    warnings: [{ field: 'args', reason: 'hidden-characters' }],
    digest: 'd1',
    layer: 'user',
    editable: true,
    used: true,
}
const WEB = {
    name: 'team',
    kind: 'web',
    url: 'https://mcp.example.com/mcp',
    reach: 'internet',
    encrypted: true,
    signIn: false,
    headers: [{ name: 'Authorization', from: 'env', key: 'TEAM', ownKey: false }],
    warnings: [],
    digest: 'd2',
    layer: 'project',
    editable: false,
    used: false,
    sameNameAsUsed: true,
}

describe('mcp configuration', () => {
    it('reads the capability and only offers it when the engine does', async () => {
        const fresh = await ready()
        expect(fresh.client.saya.mcp.configurable).toBe(true)
        expect(fresh.client.saya.setup.webSearch).toEqual({
            providers: ['searxng', 'brave'],
            test: true,
        })
        const old = await ready({
            mcp: { maxServers: 32, maxErrorChars: 200 },
            setup: { version: 3 },
        })
        expect(old.client.saya.mcp.configurable).toBe(false)
        expect(old.client.saya.setup.webSearch).toBeUndefined()
        await expect(old.client.saya.mcp.list()).rejects.toBeInstanceOf(CapabilityError)
        await expect(old.client.saya.mcp.test({ name: 'a', digest: 'd' })).rejects.toBeInstanceOf(
            CapabilityError
        )
        await expect(
            old.client.saya.setup.plan({ mcp: [{ name: 'a', remove: true }] })
        ).rejects.toBeInstanceOf(CapabilityError)
        await expect(
            old.client.saya.setup.plan({ webSearch: { remove: true } })
        ).rejects.toBeInstanceOf(CapabilityError)
        await expect(old.client.saya.setup.testWebSearch()).rejects.toBeInstanceOf(CapabilityError)
        expect(
            old.agent.received.filter(f => /_saya\/(mcp|setup|websearch)/.test(String(f.method)))
        ).toEqual([])
    })

    it('lists program and web servers', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/mcp/list', () => ({
            servers: [PROGRAM, WEB],
            truncated: false,
            projectProblem: 'bad file',
        }))
        const list = await client.saya.mcp.list('/work')
        expect(sent(agent, '_saya/mcp/list')[0]?.params).toEqual({ cwd: '/work' })
        expect(list.projectProblem).toBe('bad file')
        expect(list.servers[0]).toEqual(PROGRAM)
        expect(list.servers[1]).toEqual(WEB)
    })

    it('tests a planned or a saved server', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/mcp/test', () => ({
            ok: true,
            tools: [{ name: 'a', description: 'b' }],
            dropped: ['c'],
        }))
        expect(await client.saya.mcp.test({ planId: 'plan-1', name: 'docs' })).toEqual({
            ok: true,
            tools: [{ name: 'a', description: 'b' }],
            dropped: ['c'],
        })
        expect(sent(agent, '_saya/mcp/test')[0]?.params).toEqual({ planId: 'plan-1', name: 'docs' })
        agent.on('_saya/mcp/test', () => ({ ok: false, error: 'no' }))
        expect(await client.saya.mcp.test({ name: 'docs', digest: 'd1' })).toEqual({
            ok: false,
            error: 'no',
            tools: [],
            dropped: [],
        })
    })

    it('reads a test that was cancelled, or that ran out of time', async () => {
        const { client, agent } = await ready()
        const request = { name: 'docs', digest: 'd1' }
        agent.on('_saya/mcp/test', () => ({ ok: false, error: 'stopped', cancelled: true }))
        expect(await client.saya.mcp.test(request)).toMatchObject({ ok: false, cancelled: true })
        agent.on('_saya/mcp/test', () => ({ ok: false, error: 'no answer', timedOut: true }))
        const late = await client.saya.mcp.test(request)
        expect(late).toMatchObject({ ok: false, timedOut: true })
        expect(late).not.toHaveProperty('cancelled')
    })

    it('cancels a test only where the engine offers it', async () => {
        const { client, agent } = await ready()
        await expect(client.saya.mcp.cancelTest('docs')).rejects.toThrow(/cancelTest/)
        expect(sent(agent, '_saya/mcp/cancelTest')).toHaveLength(0)
        const config = { ...NEW.mcp.config, cancelTest: true }
        const next = await ready({ ...NEW, mcp: { ...NEW.mcp, config } })
        next.agent.on('_saya/mcp/cancelTest', () => ({ cancelled: true }))
        expect(await next.client.saya.mcp.cancelTest('docs')).toBe(true)
        expect(sent(next.agent, '_saya/mcp/cancelTest')[0]?.params).toEqual({ name: 'docs' })
    })

    it('plans servers and web search, and reads what they would be', async () => {
        const { client, agent } = await ready()
        const { layer: _l, editable: _e, used: _u, ...statement } = PROGRAM
        agent.on('_saya/setup/plan', () => ({
            planId: 'plan-2',
            changes: [{ path: 'mcp_servers.docs', after: 'program npx' }],
            mcp: [statement],
            keysNoLongerUsed: ['mcp.old.t'],
        }))
        const entry = {
            name: 'docs',
            command: 'npx',
            args: ['-y'],
            env: { T: { keyring: 'mcp.docs.t' } },
        }
        const plan = await client.saya.setup.plan({
            mcp: [entry],
            webSearch: { provider: 'brave', keyName: 'web_search.brave' },
        })
        expect(sent(agent, '_saya/setup/plan')[0]?.params).toEqual({
            mcp: [entry],
            webSearch: { provider: 'brave', keyName: 'web_search.brave' },
        })
        expect(plan.mcp).toEqual([statement])
        expect(plan.keysNoLongerUsed).toEqual(['mcp.old.t'])
    })

    it('reads the configured search service and tests it', async () => {
        const { client, agent } = await ready()
        const webSearch = {
            provider: 'brave',
            endpoint: 'https://api.search.brave.com/res/v1/web/search',
            key: { kind: 'keyring', name: 'web_search.brave', resolves: true },
            layer: 'user',
            editable: true,
        }
        agent.on('_saya/setup/status', () => ({
            configured: true,
            keySource: 'none',
            problems: [],
            webSearch,
        }))
        expect((await client.saya.setup.status()).webSearch).toEqual(webSearch)
        agent.on('_saya/websearch/test', () => ({ ok: true, results: 3 }))
        expect(await client.saya.setup.testWebSearch('plan-3')).toEqual({ ok: true, results: 3 })
        expect(sent(agent, '_saya/websearch/test')[0]?.params).toEqual({ planId: 'plan-3' })
    })
})
