import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AbortedError, RequestTimeoutError, RpcError } from './protocol/errors'
import { INIT_RESULT, SILENT } from '../test/support/test-agent'
import { sent, setup } from '../test/support/client-setup'

const caps = {
    ...INIT_RESULT,
    agentCapabilities: {
        ...INIT_RESULT.agentCapabilities,
        _meta: {
            saya: {
                mcp: {
                    maxServers: 32,
                    maxErrorChars: 200,
                    signIn: { version: 1, seconds: 300 },
                },
                setup: { version: 2 },
                team: { version: 2 },
                phaseModels: { version: 2 },
                jobs: { maxOutputBytes: 1024, maxJobs: 4, maxCommandChars: 100 },
                rewind: { scopes: ['conversation', 'files', 'both'] },
            },
        },
    },
}

async function ready() {
    const ctx = setup()
    ctx.agent.on('initialize', () => caps)
    ctx.agent.on('_saya/mcp/lookUpSignIn', () => ({ ok: true, lookUpId: 'look-1' }))
    await ctx.client.initialize()
    return ctx
}

const WAIT_MS = 45_000

/** Class (a) waits for the user, class (b) is long engine work: neither has a client timeout. */
const untimed: [
    string,
    string,
    (c: Awaited<ReturnType<typeof ready>>['client']) => Promise<unknown>,
][] = [
    ['team.review', '_saya/team/review', c => c.saya.team.review('s1', 'w1')],
    ['team.apply', '_saya/team/apply', c => c.saya.team.apply('s1', 'w1')],
    ['setup.probe', '_saya/setup/probe', c => c.saya.setup.probe()],
    ['setup.models', '_saya/setup/models', c => c.saya.setup.models({ provider: 'p' })],
    ['setup.check', '_saya/setup/check', c => c.saya.setup.check({ provider: 'p', model: 'm' })],
    [
        'rewind',
        '_saya/rewind',
        c => c.saya.rewind({ sessionId: 's1', messageId: 'm', scope: 'files', dryRun: false }),
    ],
    ['mcp.signIn', '_saya/mcp/signIn', c => c.saya.mcp.signIn.start({ name: 'team', digest: 'd' })],
    [
        'mcp.lookUpSignIn',
        '_saya/mcp/lookUpSignIn',
        c => c.saya.mcp.signIn.start({ name: 'team', digest: 'd' }),
    ],
    ['session/load', 'session/load', c => c.loadSession({ sessionId: 's1', cwd: '/w' })],
    ['session/new', 'session/new', c => c.newSession({ cwd: '/w' })],
]

describe('requests that wait for the user or for long engine work', () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => void vi.useRealTimers())

    it.each(untimed)(
        '%s outlives the default timeout and ends with the engine answer',
        async (_n, method, run) => {
            const { client, agent } = await ready()
            agent.on(method, () => SILENT)
            const outcome = run(client).then(
                () => 'ok',
                (e: unknown) => e
            )
            await vi.advanceTimersByTimeAsync(WAIT_MS)
            agent.send({
                id: sent(agent, method)[0]?.id,
                error: { code: -32002, message: 'engine says' },
            })
            const settled = await outcome
            expect(settled).toBeInstanceOf(RpcError)
            expect(settled).not.toBeInstanceOf(RequestTimeoutError)
        }
    )

    it('a quick request still gives up at the default timeout', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/jobs/list', () => SILENT)
        const outcome = client.saya.jobsList('s1').catch((e: unknown) => e)
        await vi.advanceTimersByTimeAsync(31_000)
        expect(await outcome).toBeInstanceOf(RequestTimeoutError)
    })
})

describe('team requests across 30 s', () => {
    beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }))
    afterEach(() => void vi.useRealTimers())

    it('team.review resolves with the engine answer after 45 s', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/team/review', () => SILENT)
        const run = client.saya.team.review('s1', 'w1')
        await vi.advanceTimersByTimeAsync(WAIT_MS)
        agent.send({
            id: sent(agent, '_saya/team/review')[0]?.id,
            result: {
                files: [{ path: 'a.ts', added: 1, removed: 0 }],
                diff: 'd',
                truncated: false,
            },
        })
        await expect(run).resolves.toMatchObject({ files: [{ path: 'a.ts' }], diff: 'd' })
    })

    it('team.apply resolves with the engine answer after 45 s', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/team/apply', () => SILENT)
        const run = client.saya.team.apply('s1', 'w1')
        await vi.advanceTimersByTimeAsync(WAIT_MS)
        agent.send({
            id: sent(agent, '_saya/team/apply')[0]?.id,
            result: { applied: true, files: ['a.ts', 'b.ts'] },
        })
        await expect(run).resolves.toEqual({ applied: true, files: ['a.ts', 'b.ts'] })
    })

    it('an aborted team.review rejects at once and its late answer is ignored', async () => {
        const { client, agent } = await ready()
        agent.on('_saya/team/review', () => SILENT)
        const events: string[] = []
        client.onEvent(e => void events.push(e.type))
        const stop = new AbortController()
        const run = client.saya.team.review('s1', 'w1', stop.signal).catch((e: unknown) => e)
        await vi.advanceTimersByTimeAsync(1000)
        stop.abort()
        expect(await run).toBeInstanceOf(AbortedError)
        agent.send({
            id: sent(agent, '_saya/team/review')[0]?.id,
            result: { files: [], diff: '', truncated: false },
        })
        await vi.advanceTimersByTimeAsync(10)
        expect(events).not.toContain('protocol_error')
    })
})
