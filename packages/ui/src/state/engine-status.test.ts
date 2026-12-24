import { IncompatibleEngineError, RpcError, TransportClosedError } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { classifyEngineError, errorMessage, isEngineFailure } from './engine-status'

describe('classifyEngineError', () => {
    it('reports an incompatible engine with both versions', () => {
        const status = classifyEngineError(new IncompatibleEngineError(7, 1, 1, '9.0.0'))
        expect(status).toMatchObject({
            state: 'incompatible',
            engineProtocol: 7,
            supported: { min: 1, max: 1 },
            engineVersion: '9.0.0',
        })
    })

    it('reports a closed transport as a crash and keeps its message', () => {
        expect(classifyEngineError(new TransportClosedError('exit 1'))).toEqual({
            state: 'crashed',
            message: 'transport closed: exit 1',
        })
    })

    it("recognises a missing key and keeps the engine's own message", () => {
        const error = new RpcError(
            'session/new',
            -32000,
            'no API key is configured for the provider'
        )
        expect(classifyEngineError(error)).toEqual({
            state: 'missing_key',
            message: 'no API key is configured for the provider',
        })
    })

    it('treats other engine errors as a general problem', () => {
        expect(classifyEngineError(new RpcError('session/new', -32602, 'bad folder')).state).toBe(
            'error'
        )
        expect(classifyEngineError('weird')).toEqual({
            state: 'error',
            message: 'Something went wrong.',
        })
    })

    it('says which failures change the whole engine status', () => {
        expect(isEngineFailure(new TransportClosedError())).toBe(true)
        expect(isEngineFailure(new RpcError('m', 1, 'API key missing'))).toBe(true)
        expect(isEngineFailure(new RpcError('m', 1, 'nope'))).toBe(false)
    })

    it('reads messages from errors only', () => {
        expect(errorMessage(new Error('x'))).toBe('x')
        expect(errorMessage(3)).toBe('Something went wrong.')
    })
})

describe('an error about one turn (data.reason)', () => {
    const reasons = [
        'key_rejected',
        'no_credit',
        'access_denied',
        'model_unavailable',
        'context_too_long',
        'rate_limited',
        'provider_error',
        'request_rejected',
        'unreachable',
    ]

    it.each(reasons)('%s never changes the engine status', reason => {
        const error = new RpcError(
            'session/prompt',
            -32603,
            'the provider rejected the API key — check the key set for this provider',
            { reason }
        )
        expect(isEngineFailure(error)).toBe(false)
        expect(classifyEngineError(error).state).toBe('error')
    })

    it('leaves unknown data alone: a missing key is still a missing key', () => {
        const error = new RpcError('session/new', -32000, 'no API key is configured', {
            reason: 'something_else',
        })
        expect(classifyEngineError(error).state).toBe('missing_key')
        expect(classifyEngineError(new RpcError('m', 1, 'API key missing', null)).state).toBe(
            'missing_key'
        )
    })
})
