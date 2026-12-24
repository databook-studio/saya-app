import { describe, expect, it } from 'vitest'
import { loadTranscript, replay, TRANSCRIPTS_DIR } from './harness'

const load = (name: string) => loadTranscript(`${TRANSCRIPTS_DIR}/${name}`)
const values = async (name: string) => (await replay(load(name))).outcomes

describe('r6_setup_models (real engine output)', () => {
    it('reads a live list with facts, then the catalogue for a provider with no listing', async () => {
        const out = await values('r6_setup_models.json')
        expect(out[1]?.value).toMatchObject({
            live: true,
            models: [
                { id: 'alpha', contextWindow: 32000, source: 'live' },
                { id: 'beta', source: 'live' },
            ],
        })
        expect(out[2]?.value).toMatchObject({
            live: false,
            message: expect.stringContaining('catalogue') as string,
        })
    })

    it('reports an unknown provider as a coded refusal', async () => {
        const out = await values('r6_setup_models.json')
        expect(out.at(-1)).toMatchObject({ ok: false, value: { code: -32602 } })
    })
})

describe('r6_setup_local', () => {
    it('reads a runtime found on an added host and refuses a host that is not loopback', async () => {
        const out = await values('r6_setup_local.json')
        expect(out[1]?.value).toMatchObject({
            runtimes: [{ id: 'ollama', name: 'Ollama', models: ['qwen3:8b'] }],
        })
        expect(out[2]).toMatchObject({ ok: false, value: { code: -32602 } })
    })
})

describe('r6_setup_check', () => {
    it('classifies the answer and refuses a cloud auth mode the engine does not know', async () => {
        const out = await values('r6_setup_check.json')
        expect(out.slice(1, 4).map(o => (o.value as { code: string }).code)).toEqual([
            'ok',
            'auth',
            'auth',
        ])
        expect(out[4]).toMatchObject({ ok: false, value: { code: -32602 } })
    })
})

describe('r6_setup_plan_v2', () => {
    it('plans a cloud route and a key from the environment, and refuses the rest with codes', async () => {
        const out = await values('r6_setup_plan_v2.json')
        const azure = out[1]?.value as { changes: Array<{ path: string; after: string }> }
        expect(azure.changes.map(c => c.path)).toContain('ai.cloud.api_version')
        const env = out[2]?.value as { changes: Array<{ path: string; after: string }> }
        expect(env.changes.find(c => c.path === 'ai.api_key')?.after).toBe(
            '{ env = "ANTHROPIC_API_KEY" }'
        )
        expect(out.slice(3).map(o => [o.ok, (o.value as { code: number }).code])).toEqual([
            [false, -32002],
            [false, -32002],
            [false, -32602],
        ])
    })
})

describe('r6_setup_settings', () => {
    it('reads the settings with their layers, plans a change and refuses an env-set value', async () => {
        const out = await values('r6_setup_settings.json')
        const first = out[1]?.value as { values: Array<{ path: string; layer: string }> }
        expect(first.values).toHaveLength(17)
        expect(first.values[0]).toMatchObject({ path: 'ai.small_model', layer: 'user' })
        expect(out[2]?.value).toMatchObject({
            changes: [
                { path: 'ai.small_model', before: 'tiny', after: null },
                { path: 'ai.temperature', before: '0.3', after: '0.2' },
            ],
        })
        expect(out[4]).toMatchObject({ ok: false, value: { code: -32002 } })
    })
})

describe('r6_provider_option', () => {
    it('keeps the provider option next to the model option and follows a switch', async () => {
        const { outcomes } = await replay(load('r6_provider_option.json'))
        const opened = outcomes[1]?.value as {
            configOptions: Array<{ id: string; currentValue: string }>
        }
        expect(opened.configOptions.map(o => o.id)).toEqual(['mode', 'model', 'provider'])
        const switched = outcomes[2]?.value as Array<{ id: string; currentValue: string }>
        expect(switched.find(o => o.id === 'provider')?.currentValue).toBe('anthropic')
        expect(outcomes[3]).toMatchObject({ ok: false, value: { code: -32602 } })
    })
})
