import type { SetupStatus } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { cleanService, ownName } from './own-service'

const status = (baseUrl?: string): SetupStatus => ({
    configured: true,
    keySource: 'none',
    problems: [],
    ...(baseUrl ? { baseUrl } : {}),
})

describe('the name of an own service', () => {
    it('is kept with its address, without what an address may hide', () => {
        expect(cleanService({ name: ' My machine ', baseUrl: 'http://h:1/v1/?token=x' })).toEqual({
            name: 'My machine',
            baseUrl: 'http://h:1/v1',
        })
        for (const bad of [
            null,
            { name: '', baseUrl: 'http://h' },
            { name: 'x', baseUrl: 'http://u:p@h' },
            { name: 'x', baseUrl: 'file:///etc' },
            { name: 'x' },
        ])
            expect(cleanService(bad)).toBeUndefined()
    })

    it('is used only while the engine is at that address', () => {
        const service = { name: 'My machine', baseUrl: 'http://h:1/v1' }
        expect(ownName(service, status('http://h:1/v1'))).toBe('My machine')
        expect(ownName(service, status('http://h:2/v1'))).toBeUndefined()
        expect(ownName(service, status())).toBeUndefined()
        expect(ownName(undefined, status('http://h:1/v1'))).toBeUndefined()
    })
})
