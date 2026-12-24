import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RpcError } from '../../src'
import { startEngine, type LiveEngine } from './engine'

/**
 * Advanced settings and plan v2 against a real engine: `SAYA_BIN=/path/to/saya npm run test:live`.
 * The plans are written to the throwaway config folder only.
 */
const bin = process.env.SAYA_BIN

const PATHS = [
    'ai.small_model',
    'ai.temperature',
    'ai.max_output_tokens',
    'ai.context_window_tokens',
    'ai.accepts_images',
    'ai.price_input_per_mtok',
    'ai.price_output_per_mtok',
    'ai.price_cached_input_per_mtok',
    'ai.api',
    'ai.timeout_seconds',
    'ai.request_timeout_seconds',
    'ai.reasoning_effort',
    'ai.show_thinking',
    'ai.compaction',
    'ai.compaction_trigger_percent',
    'ai.allow_data_sharing',
    'ai.app_attribution',
]

describe.skipIf(!bin)('live engine settings and plan v2 (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    const setup = () => engine.client.saya.setup
    /** The default `ai.temperature` the engine reports before anything is set. */
    let initial: unknown

    beforeAll(async () => {
        engine = startEngine(bin as string, 'settings')
        await engine.client.initialize()
    })
    afterAll(() => engine?.stop())

    it('reads the seventeen settings, each with the layer that set it', async () => {
        const { values } = await setup().settings()
        expect(values.map(v => v.path)).toEqual(PATHS)
        // Nothing is set in a fresh home: every value is the default and can be edited.
        for (const v of values) {
            expect(v.layer, v.path).toBe('default')
            expect(v.editable, v.path).toBe(true)
        }
        expect(values.find(v => v.path === 'ai.api')?.value).toBe('chat')
        initial = values.find(v => v.path === 'ai.temperature')?.value
    })

    it('plans a change to settings alone, writes it, and reads it back from the user layer', async () => {
        const plan = await setup().plan({ settings: { 'ai.temperature': 0.2 } })
        expect(plan.created).toBe(true)
        expect(plan.changes).toEqual([{ path: 'ai.temperature', after: '0.2' }])
        expect(existsSync(plan.file)).toBe(false)
        const { written } = await setup().apply(plan.planId)
        expect(realpathSync(written[0] as string).startsWith(engine.root)).toBe(true)
        expect(readFileSync(written[0] as string, 'utf8')).toContain('temperature = 0.2')
        const after = (await setup().settings()).values.find(v => v.path === 'ai.temperature')
        expect(after).toMatchObject({ value: 0.2, layer: 'user', editable: true })
    })

    it('removes a setting with null, back to its default', async () => {
        const plan = await setup().plan({ settings: { 'ai.temperature': null } })
        expect(plan.changes).toEqual([{ path: 'ai.temperature', before: '0.2', after: null }])
        await setup().apply(plan.planId)
        const after = (await setup().settings()).values.find(v => v.path === 'ai.temperature')
        expect(after).toMatchObject({ value: initial, layer: 'default' })
    })

    it('names a key from the environment when a key provider is planned with no key name', async () => {
        const plan = await setup().plan({ provider: 'anthropic', model: 'claude-x' })
        const key = plan.changes.find(c => c.path === 'ai.api_key')
        expect(key?.after).toBe('{ env = "ANTHROPIC_API_KEY" }')
    })

    it('plans a cloud route from its answers, and says what a required one is missing', async () => {
        const plan = await setup().plan({
            provider: 'azure',
            model: 'my-deployment',
            cloud: { baseUrl: 'https://res.openai.azure.com', api_version: '2024-10-21' },
        })
        const paths = plan.changes.map(c => c.path)
        expect(paths).toEqual(expect.arrayContaining(['ai.provider', 'ai.base_url']))
        expect(paths).toContain('ai.cloud.api_version')
        const error = await setup()
            .plan({ provider: 'vertex', model: 'm', cloud: { location: 'us-central1' } })
            .catch((e: unknown) => e)
        expect(error).toBeInstanceOf(RpcError)
        expect((error as RpcError).code).toBe(-32002)
        expect((error as RpcError).detail).toMatch(/project/)
    })

    it('refuses a path that is not on the allow-list and a value out of bounds', async () => {
        await expect(
            setup().plan({ settings: { 'ai.base_url': 'https://x.example' } })
        ).rejects.toMatchObject({ code: -32602 })
        await expect(
            setup().plan({ settings: { 'ai.compaction_trigger_percent': 150 } })
        ).rejects.toMatchObject({ code: -32002 })
    })
})
