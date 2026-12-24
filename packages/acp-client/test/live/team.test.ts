import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RpcError, type Worker } from '../../src'
import { startEngine, type LiveEngine } from './engine'

/**
 * The version 2 team surface against a real engine: `SAYA_BIN=/path/to/saya npm run test:live`.
 * They run only when the engine advertises team version 2 or later (an older engine skips with
 * the reason). Throwaway home, no key, no model call, so no worker can be started here: the
 * checks on a chat without workers always run; those on a running worker run when one exists.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine team v2 (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    let sessionId = ''
    let version = 0
    const team = () => engine.client.saya.team
    /** Skips with a clear reason when the engine has no version 2 team. */
    const needsV2 = (ctx: { skip: (note?: string) => never }) => {
        if (version < 2) ctx.skip(`the engine advertises team version ${version || 'none'}, not 2`)
    }
    /** A live worker, if the chat has one; else the test says why it did not run. */
    const worker = async (ctx: { skip: (note?: string) => never }): Promise<Worker> => {
        needsV2(ctx)
        const found = (await team().list(sessionId)).find(w => w.status === 'running')
        return found ?? ctx.skip('no running worker: starting one needs a model')
    }

    beforeAll(async () => {
        engine = startEngine(bin as string, 'team2')
        const init = await engine.client.initialize()
        version = init.capabilities.saya.team?.version ?? 0
        sessionId = (await engine.client.newSession({ cwd: engine.workspace })).sessionId
    })
    afterAll(() => engine?.stop())

    it('lists no workers and no messages in a chat that started none', async ctx => {
        needsV2(ctx)
        expect(await team().list(sessionId)).toEqual([])
        expect(await team().messages(sessionId)).toEqual([])
    })

    it('refuses to message, control, review or apply a worker that does not exist', async ctx => {
        needsV2(ctx)
        const calls = [
            () => team().send(sessionId, 'nobody', 'hello'),
            () => team().control(sessionId, 'nobody', 'pause'),
            () => team().review(sessionId, 'nobody'),
            () => team().apply(sessionId, 'nobody'),
        ]
        for (const call of calls) {
            const error = await call().then(
                () => undefined,
                (e: unknown) => e
            )
            expect(error).toBeInstanceOf(RpcError)
            expect((error as RpcError).detail.length).toBeGreaterThan(0)
        }
    })

    it('sends the person words to a worker and reports the message', async ctx => {
        const w = await worker(ctx)
        expect(await team().send(sessionId, w.id, 'hello from the test')).toBe(true)
        const messages = await team().messages(sessionId)
        expect(messages.at(-1)).toMatchObject({
            from: 'user',
            to: w.id,
            text: 'hello from the test',
        })
    })

    it('pauses and resumes a worker', async ctx => {
        const w = await worker(ctx)
        expect(await team().control(sessionId, w.id, 'pause')).toBe('paused')
        expect(await team().control(sessionId, w.id, 'resume')).toBe('running')
    })
})
