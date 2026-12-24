import { describe, expect, it } from 'vitest'
import type { PhaseModelUpdate, PhaseModels } from '@saya/acp-client'
import { sessionReducer } from './reducer'
import { emptySession } from './session-view'

const slot = (model: string, provider = 'p') => ({
    profile: null,
    provider,
    model,
    overridden: false,
})
const phases: PhaseModels = {
    active: 'build',
    plan: slot('plan-m', 'anthropic'),
    build: slot('build-m', 'openai'),
}
const loaded = sessionReducer(emptySession('s1'), { type: 'phases', phases })

const apply = (update: PhaseModelUpdate, from = loaded) =>
    sessionReducer(from, {
        type: 'update',
        update: { sessionUpdate: 'session_info_update', phaseModel: update },
    })
const notes = (view: ReturnType<typeof apply>) =>
    view.items.flatMap(i => (i.kind === 'notice' ? [i.text] : []))

describe('phase updates with a reason', () => {
    it('says which provider was unavailable when the engine fell back, and keeps the role', () => {
        const view = apply({
            phase: 'build',
            reason: 'fallback',
            profile: 'backup',
            provider: 'groq',
            model: 'g-1',
        })
        expect(notes(view)).toEqual(['Switched to g-1: OpenAI was unavailable'])
        expect(view.phases?.build.model).toBe('build-m')
    })

    it('names no provider it does not know when no phases were loaded', () => {
        const view = apply(
            { phase: 'build', reason: 'fallback', profile: null, provider: 'groq', model: 'g-1' },
            emptySession('s1')
        )
        expect(notes(view)).toEqual(['Switched to g-1: the provider was unavailable'])
    })

    it('says a model was escalated to, and moves this chat there', () => {
        const view = apply({
            phase: 'build',
            reason: 'escalate',
            profile: 'strong',
            provider: 'anthropic',
            model: 'claude-x',
        })
        expect(notes(view)).toEqual(['Escalated to claude-x'])
        expect(view.phases?.build).toEqual({
            profile: 'strong',
            provider: 'anthropic',
            model: 'claude-x',
            overridden: true,
        })
        expect(view.phases?.escalated).toEqual({
            profile: 'strong',
            provider: 'anthropic',
            model: 'claude-x',
        })
    })

    it('says a review is under way without moving any phase', () => {
        const view = apply({
            phase: 'review',
            reason: 'review',
            profile: 'rev',
            provider: 'groq',
            model: 'r-1',
        })
        expect(notes(view)).toEqual(['Reviewing with r-1'])
        expect(view.phases).toEqual(phases)
    })

    it('still reports a problem and changes nothing', () => {
        const view = apply({
            phase: 'review',
            reason: 'review',
            profile: 'rev',
            provider: 'groq',
            model: 'r-1',
            problem: 'No key for groq',
        })
        expect(notes(view)).toEqual(['The review model is not available: No key for groq'])
        expect(view.phases).toEqual(phases)
    })

    it('treats an update without a reason, or with "phase", as the phase switch it always was', () => {
        const base = { phase: 'plan', profile: null, provider: 'p', model: 'x' } as const
        expect(notes(apply(base))).toEqual(['Planning with x'])
        expect(notes(apply({ ...base, reason: 'phase' }))).toEqual(['Planning with x'])
    })
})

describe('phases: the review model', () => {
    it('keeps the review slot and the escalation that the engine reports', () => {
        const next: PhaseModels = {
            ...phases,
            review: slot('r-1'),
            escalated: { profile: 'strong', provider: 'a', model: 'claude-x' },
        }
        expect(sessionReducer(loaded, { type: 'phases', phases: next }).phases).toEqual(next)
    })
})
