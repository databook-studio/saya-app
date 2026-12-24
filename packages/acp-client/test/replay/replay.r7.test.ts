import { describe, expect, it } from 'vitest'
import { loadTranscript, replay, TRANSCRIPTS_DIR } from './harness'

const load = (name: string) => loadTranscript(`${TRANSCRIPTS_DIR}/${name}`)

describe('r7_setup_profiles (real engine output)', () => {
    it('reads two profiles with their description, layer, usability and the plan role', async () => {
        const { outcomes } = await replay(load('r7_setup_profiles.json'))
        expect(outcomes[0]?.value).toMatchObject({
            capabilities: { saya: { setup: { version: 3 } } },
        })
        expect(outcomes[1]?.value).toEqual({
            profiles: [
                {
                    name: 'fast',
                    provider: 'ollama',
                    model: 'tiny',
                    layer: 'user',
                    editable: true,
                    usable: true,
                },
                {
                    name: 'planner',
                    provider: 'anthropic',
                    model: 'deep',
                    keyName: 'planner-key',
                    description: 'deep planning',
                    layer: 'user',
                    editable: true,
                    usable: true,
                },
            ],
            roles: { plan: { profile: 'planner', layer: 'user', editable: true } },
            reviewAuto: { value: 'off', layer: 'user', editable: true },
            escalateWhen: { value: 'off', layer: 'user', editable: true },
        })
    })

    it('plans a profile upsert with roles, applies it and reads the unusable profile back', async () => {
        const { outcomes } = await replay(load('r7_setup_profiles.json'))
        expect(outcomes[2]?.value).toMatchObject({
            changes: [
                { path: 'ai.endpoints.builder', after: 'openai gpt-x' },
                { path: 'ai.roles.build', after: 'builder' },
                { path: 'ai.roles.side', after: 'fast' },
            ],
        })
        expect(outcomes[3]?.value).toEqual({ written: ['<root>/config/config.toml'] })
        const after = outcomes[4]?.value as {
            profiles: Array<{ name: string; usable: boolean; problem?: string }>
            roles: Record<string, { profile: string }>
        }
        const builder = after.profiles.find(p => p.name === 'builder')
        expect(builder).toMatchObject({ usable: false })
        expect(builder?.problem).toMatch(/no API key/)
        expect(Object.keys(after.roles).sort()).toEqual(['build', 'plan', 'side'])
    })

    it('refuses an unknown role target and the removal of a profile a role uses, with codes', async () => {
        const { outcomes } = await replay(load('r7_setup_profiles.json'))
        expect(outcomes.slice(5).map(o => [o.ok, (o.value as { code: number }).code])).toEqual([
            [false, -32002],
            [false, -32002],
        ])
    })
})

describe('r7_phase_models (real engine output)', () => {
    it('reads the phases of a new chat, with the build phase active', async () => {
        const { outcomes } = await replay(load('r7_phase_models.json'))
        expect(outcomes[2]?.value).toMatchObject({
            active: 'build',
            build: { profile: 'builder', overridden: false },
            plan: { profile: 'planner', overridden: false },
            side: { profile: 'sider', overridden: false },
        })
    })

    it('shows the phase switch as a session update when the mode changes', async () => {
        const { events } = await replay(load('r7_phase_models.json'))
        const switches = events.flatMap(e =>
            e.type === 'session_update' &&
            e.update.sessionUpdate === 'session_info_update' &&
            e.update.phaseModel
                ? [e.update.phaseModel]
                : []
        )
        expect(switches).toEqual([
            {
                phase: 'plan',
                profile: 'planner',
                provider: 'openai_compatible',
                model: 'plan-model',
                reason: 'phase',
            },
            {
                phase: 'plan',
                profile: 'sider',
                provider: 'openai_compatible',
                model: 'side-model',
                reason: 'override',
            },
            {
                phase: 'build',
                profile: 'builder',
                provider: 'openai_compatible',
                model: 'build-model',
                reason: 'phase',
            },
        ])
    })

    it('overrides one phase for this chat, refuses a profile with no key, and keeps the override', async () => {
        const { outcomes } = await replay(load('r7_phase_models.json'))
        expect(outcomes[4]?.value).toMatchObject({
            active: 'plan',
            plan: { profile: 'sider', model: 'side-model', overridden: true },
        })
        expect(outcomes[5]).toMatchObject({ ok: false, value: { code: -32002 } })
        expect(outcomes.at(-1)?.value).toMatchObject({
            active: 'build',
            plan: { profile: 'sider', overridden: true },
        })
    })
})
