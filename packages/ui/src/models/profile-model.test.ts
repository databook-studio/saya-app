import { describe, expect, it } from 'vitest'
import { preset } from '../../test/providers-fakes'
import {
    connectedProviders,
    descriptionProblem,
    nameProblem,
    removeRequest,
    roleChanges,
    upsertRequest,
} from './profile-model'

describe('nameProblem', () => {
    it('accepts a name-shaped name', () => {
        expect(nameProblem('planner', [])).toBeUndefined()
        expect(nameProblem('deep-plan_2', ['fast'])).toBeUndefined()
    })

    it.each([
        ['', /name/i],
        ['has space', /letters, digits/i],
        ['-leading', /letters, digits/i],
        ['x'.repeat(49), /letters, digits/i],
        ['orchestrator', /reserved/i],
    ])('refuses %j', (name, reason) => {
        expect(nameProblem(name, [])).toMatch(reason)
    })

    it('refuses a name another profile has', () => {
        expect(nameProblem('fast', ['fast'])).toMatch(/already/i)
    })
})

describe('descriptionProblem', () => {
    it('allows nothing or one short line', () => {
        expect(descriptionProblem('')).toBeUndefined()
        expect(descriptionProblem('deep planning')).toBeUndefined()
    })
    it('refuses a second line or more than 200 characters', () => {
        expect(descriptionProblem('a\nb')).toMatch(/one line/i)
        expect(descriptionProblem('x'.repeat(201))).toMatch(/200/)
        expect(descriptionProblem('x'.repeat(200))).toBeUndefined()
    })
})

describe('requests', () => {
    it('writes a profile with the key the key store holds, and a trimmed description', () => {
        expect(
            upsertRequest({
                name: 'planner',
                provider: preset('openai'),
                model: ' gpt-x ',
                baseUrl: '',
                description: ' deep planning ',
            })
        ).toEqual({
            profiles: {
                upsert: [
                    {
                        name: 'planner',
                        provider: 'openai',
                        model: 'gpt-x',
                        keyName: 'openai',
                        description: 'deep planning',
                    },
                ],
            },
        })
    })

    it('names no key for a provider whose key is only in the environment, and keeps an address', () => {
        const request = upsertRequest({
            name: 'p',
            provider: preset('anthropic'),
            model: 'm',
            baseUrl: 'https://gw.example.test/v1',
            description: '',
        })
        expect(request.profiles?.upsert?.[0]).toEqual({
            name: 'p',
            provider: 'anthropic',
            model: 'm',
            baseUrl: 'https://gw.example.test/v1',
        })
    })

    it('removes by name', () => {
        expect(removeRequest('fast')).toEqual({ profiles: { remove: ['fast'] } })
    })

    it('sends only the roles that changed, and null for "Main model"', () => {
        const before = { plan: { profile: 'planner', layer: 'user', editable: true } }
        expect(roleChanges(before, { plan: 'planner', build: '', side: '' })).toEqual({})
        expect(roleChanges(before, { plan: '', build: 'fast', side: '' })).toEqual({
            plan: null,
            build: 'fast',
        })
    })
})

describe('connectedProviders', () => {
    it('keeps providers with a key or a local or custom endpoint, not ones with nothing set', () => {
        const ids = connectedProviders(
            ['openai', 'anthropic', 'ollama', 'groq', 'mistral', 'openai_compatible'].map(preset)
        ).map(p => p.id)
        expect(ids).toEqual(['openai', 'anthropic', 'ollama', 'groq', 'openai_compatible'])
    })
})
