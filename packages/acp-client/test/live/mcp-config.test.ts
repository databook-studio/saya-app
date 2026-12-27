import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    symlinkSync,
    writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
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
        expect(tried, JSON.stringify(tried)).toMatchObject({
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

    it('cancels a running test, so that the next one starts at once', async ({ skip }) => {
        const { mcp, setup } = engine.client.saya
        if (!engine.client.capabilities?.saya.mcp?.config?.cancelTest) skip()
        const slow = { name: 'slow', command: process.execPath, args: [server, '600000'] }
        const quick = { name: 'quick', command: process.execPath, args: [server] }
        const first = await setup.plan({ mcp: [slow] })
        const waiting = mcp.test({ planId: first.planId, name: 'slow' })
        expect(await mcp.cancelTest('slow')).toBe(true)
        expect(await mcp.cancelTest('slow')).toBe(false)
        const second = await setup.plan({ mcp: [quick] })
        expect(await mcp.test({ planId: second.planId, name: 'quick' })).toMatchObject({ ok: true })
        expect(await waiting).toMatchObject({ ok: false, cancelled: true })
    })

    it('starts a server through npx, from a folder and with nothing fetched', async ({ skip }) => {
        // Not every Node comes with an npx.
        const beside = (name: string) => join(dirname(process.execPath), name)
        if (!can || !existsSync(beside('npx'))) skip()
        const folder = mkdtempSync(join(tmpdir(), 'saya npx '))
        try {
            // In a folder only this person writes to, as an installer leaves them: the engine
            // puts no other on a server's PATH, and this Node may lie in one anyone writes to.
            // Not on Windows: npx.cmd looks for its own files beside itself.
            const windows = process.platform === 'win32'
            const programs = windows ? dirname(process.execPath) : join(folder, 'programs')
            if (!windows) {
                mkdirSync(programs, { mode: 0o755 })
                for (const name of ['node', 'npx']) symlinkSync(beside(name), join(programs, name))
            }
            const npx = join(programs, 'npx')
            const lines = `#!/usr/bin/env node\n${readFileSync(server, 'utf8')}`
            writeFileSync(join(folder, 'server.mjs'), lines)
            const bin = { name: 'saya-npx-fixture', version: '1.0.0', bin: 'server.mjs' }
            writeFileSync(join(folder, 'package.json'), JSON.stringify(bin))
            const { mcp, setup } = engine.client.saya
            const args = ['--offline', '--yes', folder]
            const plan = await setup.plan({ mcp: [{ name: 'viax', command: npx, args }] })
            const [statement] = plan.mcp!
            // On Windows it is found as npx.cmd.
            const where = windows
                ? { foundAt: expect.any(String) }
                : { foundAt: npx, pathAdds: programs }
            expect(statement).toMatchObject({ found: true, ...where })
            const tried = await mcp.test({ planId: plan.planId, name: 'viax' })
            expect(tried, JSON.stringify(tried)).toMatchObject({
                ok: true,
                tools: [{ name: 'hello' }],
            })
        } finally {
            rmSync(folder, { recursive: true, force: true })
        }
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

    it('is the one that refuses a name, an address and a key not given by choice', async ({
        skip,
    }) => {
        if (!can) skip()
        const { setup } = engine.client.saya
        const refused = (entry: object) => expect(setup.plan({ mcp: [entry as never] })).rejects
        await refused({ name: 'My Docs', command: 'x' }).toThrow(/lowercase/)
        await refused({ name: 'a', url: 'http://example.com' }).toThrow(/https/)
        await refused({ name: 'a', command: 'x', env: { T: { env: 'HOME' } } }).toThrow(/chosen/)
        // What the app's review says "replaces" from.
        const entry = { name: 'twice', command: process.execPath, args: [server] }
        await setup.apply((await setup.plan({ mcp: [entry] })).planId)
        const again = await setup.plan({ mcp: [{ ...entry, args: [] }] })
        expect(again.changes).toContainEqual(
            expect.objectContaining({ path: 'mcp_servers.twice', before: expect.anything() })
        )
        await setup.apply((await setup.plan({ mcp: [{ name: 'twice', remove: true }] })).planId)
    })

    it('saves a search service and reports one it cannot reach', async ({ skip }) => {
        if (!can) skip()
        const { setup } = engine.client.saya
        const plan = await setup.plan({
            webSearch: { provider: 'searxng', endpoint: 'https://127.0.0.1:9/search' },
        })
        // What the app's native question for a search service is worded from.
        expect(plan.changes.map(c => c.path)).toContain('web_search.endpoint')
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
