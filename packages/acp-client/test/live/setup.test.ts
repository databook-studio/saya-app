import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AcpClient, RpcError } from '../../src'
import { ProcessTransport } from '../../src/node'
import { engineEnv } from '../support/engine-env'

/**
 * Setup against a real engine: `SAYA_BIN=/path/to/saya npm run test:live`. The engine runs with
 * a throwaway config home and no environment of its own, so it never reads or writes the user's
 * settings or key store. No key is involved (the gateway preset needs none) and no probe is sent.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine setup (needs SAYA_BIN)', () => {
    let root: string
    let config: string
    let client: AcpClient

    beforeAll(() => {
        root = realpathSync.native(mkdtempSync(join(tmpdir(), 'saya-app-setup-')))
        const home = join(root, 'home')
        config = join(root, 'config')
        const workspace = join(root, 'workspace')
        for (const dir of [home, config, workspace]) mkdirSync(dir)
        client = new AcpClient({
            transport: new ProcessTransport({
                command: bin as string,
                args: ['acp'],
                cwd: workspace,
                env: { ...engineEnv(home, root), SAYA_CONFIG_HOME: config },
            }),
            clientInfo: { name: 'saya-app-live-setup', version: '0.0.0' },
        })
    })

    afterAll(async () => {
        await client?.close()
        rmSync(root, { recursive: true, force: true })
    })

    it('reads status and the provider presets, then plans and applies without a key', async () => {
        await client.initialize()
        const setup = client.saya.setup
        const status = await setup.status()
        expect(status.configured).toBe(false)

        const providers = await setup.providers()
        const gateway = providers.find(p => p.needsBaseUrl)
        expect(gateway).toBeDefined()
        for (const p of providers) expect(p.models?.length ?? 0).toBeLessThanOrEqual(24)

        const plan = await setup.plan({
            provider: gateway?.id as string,
            model: 'test-model',
            baseUrl: 'http://127.0.0.1:9/v1',
        })
        expect(plan.created).toBe(true)
        expect(plan.changes.map(c => c.path)).toEqual(
            expect.arrayContaining(['ai.provider', 'ai.model', 'ai.base_url'])
        )
        expect(plan.changes.map(c => c.path)).not.toContain('ai.api_key')
        expect(existsSync(plan.file)).toBe(false)

        const { written } = await setup.apply(plan.planId)
        expect(written.length).toBeGreaterThan(0)
        for (const file of written) expect(realpathSync(file).startsWith(root)).toBe(true)
        const text = readFileSync(written[0] as string, 'utf8')
        expect(text).toContain('test-model')
        expect(text).toContain('http://127.0.0.1:9/v1')
    })

    it('spends a plan: a second apply is refused as an unknown plan', async () => {
        const setup = client.saya.setup
        const plan = await setup.plan({ provider: 'ollama', model: 'm' })
        await setup.apply(plan.planId)
        await expect(setup.apply(plan.planId)).rejects.toMatchObject({
            code: -32002,
        })
        await expect(setup.apply(plan.planId)).rejects.toBeInstanceOf(RpcError)
    })
})
