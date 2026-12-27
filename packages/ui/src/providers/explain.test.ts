import type { CheckCode } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { explain } from './explain'

const say = (code: CheckCode, message: string) => explain({ code, message }, 'Mistral')

describe('a failed connection in words', () => {
    it.each<[CheckCode, string, string, string | undefined]>([
        ['auth', 'provider probe failed: HTTP 401', 'key', '401'],
        ['auth', 'The provider answered 403.', 'key', '403'],
        ['other', 'provider probe failed: HTTP 402', 'credit', '402'],
        ['rate_limit', 'provider probe failed: HTTP 429', 'busy', '429'],
        ['network', 'could not reach the provider', 'unreachable', undefined],
        ['endpoint', 'provider probe failed: HTTP 404', 'address', '404'],
        ['model', 'No model named x.', 'model', undefined],
        ['other', 'provider probe failed: HTTP 500', 'other', '500'],
    ])('%s "%s" is a %s problem', (code, message, kind, status) => {
        const said = say(code, message)
        expect(said.kind).toBe(kind)
        expect(said.status).toBe(status)
        expect(said.title).not.toBe('')
        expect(said.advice).not.toBe('')
    })

    it("keeps the provider's own words only for what it cannot name, and limits them", () => {
        expect(say('auth', 'secret words HTTP 401').detail).toBeUndefined()
        const long = say('other', 'x'.repeat(900))
        expect(long.detail!.length).toBeLessThanOrEqual(201)
    })

    it('says no key was found rather than that one was refused', () => {
        expect(say('auth', 'no API key found: store one').title).toBe('No key was found.')
    })
})
