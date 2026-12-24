import { describe, expect, it } from 'vitest'
import { PHASES, phaseEngine } from '../../test/phase-engine'
import { begin, make, until } from '../../test/store-helpers'

const switched = (phase: string, profile: string | null, model: string, problem?: string) => ({
    sessionUpdate: 'session_info_update',
    _meta: {
        saya: {
            phaseModel: {
                phase,
                profile,
                provider: 'anthropic',
                model,
                ...(problem && { problem }),
            },
        },
    },
})

describe('SayaStore: phase models', () => {
    it('offers the feature only when the engine advertised it', async () => {
        const on = make(phaseEngine().client)
        await on.start('/w')
        expect(on.getSnapshot().features.phaseModels).toBe(true)
        const off = make(phaseEngine(false).client)
        await off.start('/w')
        expect(off.getSnapshot().features.phaseModels).toBeUndefined()
    })

    it('reads the chat phases from the engine and keeps them on the chat', async () => {
        const { client, engine } = phaseEngine()
        const store = make(client)
        await begin(store)
        await store.loadPhases()
        expect(store.active()?.phases).toEqual(PHASES)
        expect(engine.received.find(f => f.method === '_saya/session/phaseModels')?.params).toEqual(
            { sessionId: 's1' }
        )
    })

    it('does not ask an engine that did not advertise phases', async () => {
        const { client, engine } = phaseEngine(false)
        const store = make(client)
        await begin(store)
        await store.loadPhases()
        expect(store.active()?.phases).toBeUndefined()
        expect(engine.count('_saya/session/phaseModels')).toBe(0)
    })

    it('follows a switch: the active phase moves and the transcript says which model', async () => {
        const { client, engine } = phaseEngine()
        const store = make(client)
        await begin(store)
        await store.loadPhases()
        engine.update('s1', switched('plan', 'planner', 'claude-x'))
        await until(() => expect(store.active()?.phases?.active).toBe('plan'))
        engine.update('s1', switched('build', null, 'gpt-x'))
        await until(() => expect(store.active()?.phases?.active).toBe('build'))
        const notes = store
            .active()
            ?.items.filter(i => i.kind === 'notice')
            .map(i => (i as { text: string }).text)
        expect(notes).toEqual(['Planning with claude-x', 'Building with gpt-x'])
    })

    it('says so on a problem and stays on the current model', async () => {
        const { client, engine } = phaseEngine()
        const store = make(client)
        await begin(store)
        await store.loadPhases()
        engine.update('s1', switched('plan', 'planner', 'claude-x', 'No key for anthropic'))
        await until(() => expect(store.active()?.items.some(i => i.kind === 'notice')).toBe(true))
        const view = store.active()
        expect(view?.phases?.active).toBe('build')
        expect(view?.items.at(-1)).toMatchObject({
            kind: 'notice',
            level: 'error',
            text: 'The planning model is not available: No key for anthropic',
        })
    })

    it('sets one phase for this chat, then hands it back with a null profile', async () => {
        const { client, engine } = phaseEngine()
        engine.on('_saya/session/setPhaseModel', p => ({
            ...PHASES,
            build: {
                profile: p.profile,
                provider: 'openai',
                model: p.profile ? 'gpt-mini' : 'gpt-x',
                overridden: p.profile !== null,
            },
        }))
        const store = make(client)
        await begin(store)
        await store.setPhaseModel('build', 'fast')
        expect(store.active()?.phases?.build).toMatchObject({ profile: 'fast', overridden: true })
        await store.setPhaseModel('build', null)
        expect(store.active()?.phases?.build).toMatchObject({ profile: null, overridden: false })
        expect(
            engine.received
                .filter(f => f.method === '_saya/session/setPhaseModel')
                .map(f => f.params)
        ).toEqual([
            { sessionId: 's1', phase: 'build', profile: 'fast' },
            { sessionId: 's1', phase: 'build', profile: null },
        ])
    })

    it("shows the engine's reason when it refuses and leaves the phases as they were", async () => {
        const { client, engine } = phaseEngine()
        engine.on('_saya/session/setPhaseModel', () => {
            throw { code: -32002, message: 'profile broken is not usable: No key for mistral' }
        })
        const store = make(client)
        await begin(store)
        await store.loadPhases()
        await store.setPhaseModel('plan', 'broken')
        expect(store.getSnapshot().notice).toContain('No key for mistral')
        expect(store.active()?.phases).toEqual(PHASES)
    })

    it('lists the profiles a phase can use, usable ones only', async () => {
        const { client } = phaseEngine()
        const store = make(client)
        await begin(store)
        expect((await store.phaseInfo())?.profiles.map(p => p.name)).toEqual([
            'planner',
            'fast',
            'broken',
        ])
    })
})
