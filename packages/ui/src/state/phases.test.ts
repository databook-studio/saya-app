import { describe, expect, it } from 'vitest'
import { sessionReducer } from './reducer'
import { emptySession } from './session-view'

const slot = (model: string) => ({ profile: null, provider: 'p', model, overridden: false })
const loaded = sessionReducer(
    { ...emptySession('s1'), title: 'Tidy notes' },
    { type: 'phases', phases: { active: 'build', plan: slot('a'), build: slot('b') } }
)

describe('phase updates in the reducer', () => {
    it('keeps the chat title when a switch carries none', () => {
        const view = sessionReducer(loaded, {
            type: 'update',
            update: {
                sessionUpdate: 'session_info_update',
                phaseModel: { phase: 'plan', profile: 'x', provider: 'p', model: 'm' },
            },
        })
        expect(view.title).toBe('Tidy notes')
        expect(view.phases).toMatchObject({ active: 'plan', plan: { profile: 'x', model: 'm' } })
    })

    it('adds no notice when the phase did not change', () => {
        const view = sessionReducer(loaded, {
            type: 'update',
            update: {
                sessionUpdate: 'session_info_update',
                phaseModel: { phase: 'build', profile: null, provider: 'p', model: 'b2' },
            },
        })
        expect(view.items).toEqual([])
        expect(view.phases?.build.model).toBe('b2')
    })

    it('keeps the override mark of a slot across a switch', () => {
        const marked = sessionReducer(loaded, {
            type: 'phases',
            phases: { active: 'build', plan: { ...slot('a'), overridden: true }, build: slot('b') },
        })
        const view = sessionReducer(marked, {
            type: 'update',
            update: {
                sessionUpdate: 'session_info_update',
                phaseModel: { phase: 'plan', profile: null, provider: 'p', model: 'a' },
            },
        })
        expect(view.phases?.plan.overridden).toBe(true)
    })
})
