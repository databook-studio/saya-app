import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from './engine'

/**
 * Setting up tool servers and web search against a real engine in a throwaway home:
 * `SAYA_BIN=/path/to/saya npm run test:live`. No key, no model call, nothing leaves this
 * computer. An engine without these methods is only checked for saying so.
 */
const bin = process.env.SAYA_BIN
const server = fileURLToPath(new URL('../support/fake-mcp.mjs', import.meta.url))

describe.skipIf(!bin)('live engine: tool servers and web search (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    let can: boolean
    beforeAll(async () => {
        engine = startEngine(bin as string, 'mcp')
        await engine.client.initialize()
        can = engine.client.capabilities?.saya.mcp?.config !== undefined
    })
    afterAll(() => engine?.stop())

    it('plans, tests, saves, lists and removes a program', async ({ skip }) => {
        if (!can) skip()
        const { mcp, setup } = engine.client.saya
        const entry = { name: 'fake', command: process.execPath, args: [server] }
        const plan = await setup.plan({ mcp: [entry] })
        expect(plan.mcp).toMatchObject([
            { name: 'fake', kind: 'program', command: process.execPath, args: [server] },
        ])
        expect((await mcp.list()).servers).toEqual([])
        const tried = await mcp.test({ planId: plan.planId, name: 'fake' })
        expect(tried).toMatchObject({
            ok: true,
            tools: [{ name: 'hello', description: 'Says <b>hello</b>' }],
        })
        await setup.apply(plan.planId)
        const [saved] = (await mcp.list()).servers
        expect(saved).toMatchObject({ name: 'fake', editable: true, used: true })
        expect(await mcp.test({ name: 'fake', digest: saved!.digest })).toMatchObject({ ok: true })
        await setup.apply((await setup.plan({ mcp: [{ name: 'fake', remove: true }] })).planId)
        expect((await mcp.list()).servers).toEqual([])
    })

    it('names a key that is not the server’s own, and a program it cannot find', async ({
        skip,
    }) => {
        if (!can) skip()
        const { mcp, setup } = engine.client.saya
        const plan = await setup.plan({
            mcp: [
                {
                    name: 'gone',
                    command: 'no-such-program',
                    env: { TOKEN: { env: 'HOME', chosen: true } },
                },
            ],
        })
        const [statement] = plan.mcp!
        expect(statement).not.toHaveProperty('foundAt')
        expect(statement).toMatchObject({ env: [{ name: 'TOKEN', from: 'env', ownKey: false }] })
        const tried = await mcp.test({ planId: plan.planId, name: 'gone' })
        expect(tried.ok).toBe(false)
    })

    it('saves a search service and reports one it cannot reach', async ({ skip }) => {
        if (!can) skip()
        const { setup } = engine.client.saya
        const plan = await setup.plan({
            webSearch: { provider: 'searxng', endpoint: 'https://127.0.0.1:9/search' },
        })
        expect(await setup.testWebSearch(plan.planId)).toMatchObject({ ok: false })
        await setup.apply(plan.planId)
        expect((await setup.status()).webSearch).toMatchObject({
            provider: 'searxng',
            editable: true,
        })
        await setup.apply((await setup.plan({ webSearch: { remove: true } })).planId)
        expect((await setup.status()).webSearch).toBeUndefined()
    })
})
