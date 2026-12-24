import { describe, expect, it } from 'vitest'
import { changeSentence, keySentence, valueWords } from './change-words'

describe('a planned change in words', () => {
    it.each<[string, Parameters<typeof changeSentence>[0], string]>([
        ['a model', { path: 'ai.model', before: 'a', after: 'b' }, 'Model changes from a to b.'],
        [
            'a removed address',
            { path: 'ai.base_url', before: 'https://x.example', after: null },
            'Custom address https://x.example is removed.',
        ],
        [
            'a new saved model',
            { path: 'ai.endpoints.writer', after: 'openai gpt-y' },
            'Adds the saved model “writer”: openai gpt-y.',
        ],
        [
            'a removed saved model',
            { path: 'ai.endpoints.fast', before: 'openai m', after: null },
            'Removes the saved model “fast”.',
        ],
        ['a job', { path: 'ai.roles.build', after: 'fast' }, 'Doing the work will use fast.'],
        [
            'a job given back',
            { path: 'ai.roles.plan', before: 'planner', after: null },
            'Planning goes back to the default model.',
        ],
        [
            'an on/off setting',
            { path: 'permissions.allow_bypass_in_editors', before: 'false', after: 'true' },
            'Allow Bypass permissions in chats is turned on.',
        ],
    ])('says %s', (_, change, words) => {
        expect(changeSentence(change)).toBe(words)
    })

    it('words a key reference, never as configuration text', () => {
        expect(valueWords('ai.api_key', '{ keyring = "mistral" }', 'Keychain')).toBe(
            'Kept in Keychain as “mistral”'
        )
        expect(valueWords('ai.api_key', '{ env = "X_KEY" }', 'Keychain')).toBe('Read from X_KEY')
    })

    it('says where the key is kept, and nothing when it does not know', () => {
        expect(keySentence('mistral', undefined, 'Keychain')).toBe(
            'Your key is kept in your Keychain as “mistral”.'
        )
        expect(keySentence(undefined, 'X_KEY', 'Keychain')).toBe(
            'Your key is read from X_KEY on this computer.'
        )
        expect(keySentence(undefined, undefined, 'Keychain')).toBeUndefined()
    })
})
