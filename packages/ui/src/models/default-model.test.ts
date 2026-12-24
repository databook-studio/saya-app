import type { SetupStatus } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { CATALOGUE } from '../../test/providers-fakes'
import { defaultModelTarget } from './default-model'

const provider = (id: string) => CATALOGUE.find(p => p.id === id)!
const status = (over: Partial<SetupStatus> = {}): SetupStatus => ({
    configured: true,
    provider: 'openai',
    model: 'gpt-x',
    endpointHost: 'api.openai.example',
    keySource: 'keyring',
    keyName: 'openai',
    problems: [],
    ...over,
})

describe('changing the default model in place', () => {
    it('writes the key name back, and nothing about the address', () => {
        expect(defaultModelTarget(CATALOGUE, status())).toEqual({
            provider: provider('openai'),
            keyName: 'openai',
        })
    })

    it('accepts the provider variable, which the engine writes back by itself', () => {
        const target = defaultModelTarget(
            CATALOGUE,
            status({ keySource: 'env', keyName: 'OPENAI_API_KEY' })
        )
        expect(target).toEqual({ provider: provider('openai') })
    })

    it.each<[string, Partial<SetupStatus>]>([
        ['a custom address', { endpointHost: 'gateway.example' }],
        ['a key from a file', { keySource: 'file', keyName: undefined }],
        ['a variable of its own name', { keySource: 'env', keyName: 'MY_KEY' }],
        ['a missing required key', { keySource: 'none', keyName: undefined }],
        ['a company cloud', { provider: 'azure' }],
        ['a custom service', { provider: 'openai_compatible' }],
        ['no provider', { provider: undefined }],
    ])('refuses %s, so a save cannot drop it', (_, over) => {
        expect(defaultModelTarget(CATALOGUE, status(over))).toBeUndefined()
    })
})
