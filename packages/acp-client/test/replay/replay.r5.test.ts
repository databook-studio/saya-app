import { describe, expect, it } from 'vitest'
import { parseHooks } from '../../src'
import { loadTranscript, replay, TRANSCRIPTS_DIR } from './harness'

const load = (name: string) => loadTranscript(`${TRANSCRIPTS_DIR}/${name}`)

describe('r5_setup (real engine output)', () => {
    it('reads status, providers and the per-key plan through the typed methods', async () => {
        const { outcomes } = await replay(load('r5_setup.json'))
        const by = outcomes.map(o => o.value as Record<string, unknown>)
        expect(by[1]).toMatchObject({ configured: false, keySource: 'none', provider: 'openai' })
        const providers = by[2] as unknown as Array<{ id: string; keyEnvVar?: string }>
        expect(providers.map(p => p.id)).toContain('openai_compatible')
        expect(providers.find(p => p.id === 'openai_compatible')).not.toHaveProperty('keyEnvVar')
        expect(by[3]).toEqual({
            planId: 'plan-1',
            file: '<root>/config/config.toml',
            created: false,
            changes: [
                { path: 'ai.provider', before: 'openai', after: 'anthropic' },
                { path: 'ai.model', before: 'old', after: 'claude-x' },
                { path: 'ai.api_key', after: '{ keyring = "mine" }' },
            ],
        })
        expect(by[4]).toEqual({ written: ['<root>/config/config.toml'] })
        expect(by[5]).toMatchObject({ keySource: 'keyring', keyName: 'mine' })
    })

    it('reports the engine refusal of a bad key name as a coded error', async () => {
        const { outcomes } = await replay(load('r5_setup.json'))
        expect(outcomes.at(-1)).toMatchObject({ ok: false, value: { code: -32602 } })
    })
})

describe('r5_setup_probe', () => {
    it('reads the probe answer', async () => {
        const { outcomes } = await replay(load('r5_setup_probe.json'))
        expect(outcomes[1]?.value).toEqual({
            ok: true,
            code: 'ok',
            message: 'provider answered',
        })
    })
})

describe('r5_hooks', () => {
    it('reads the recorded hooks with the engine event spelling', () => {
        const frame = load('r5_hooks.json').find(
            e => e.dir === 'agent' && (e.frame.result as { hooks?: unknown } | undefined)?.hooks
        )
        const hooks = parseHooks((frame?.frame.result as { hooks: unknown }).hooks)
        expect(hooks).toEqual([
            { event: 'pre_tool_use', matcher: 'shell', command: './check.sh', source: 'user' },
            { event: 'stop', command: "'notify' 'done'", source: 'user' },
        ])
    })
})
