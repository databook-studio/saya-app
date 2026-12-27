import { describe, expect, it } from 'vitest'
import { withCleanup } from './cleanup.mjs'

describe('closing what a picture run opened', () => {
    it('closes everything, newest first, when the body fails', async () => {
        const closed = []
        const run = withCleanup(async defer => {
            defer(() => closed.push('server'))
            defer(() => closed.push('browser'))
            throw new Error('never: the scene')
        })
        await expect(run).rejects.toThrow('never: the scene')
        expect(closed).toEqual(['browser', 'server'])
    })

    it('closes everything after a good run and returns what the body gave', async () => {
        const closed = []
        const value = await withCleanup(async defer => {
            defer(async () => closed.push('server'))
            return 7
        })
        expect(value).toBe(7)
        expect(closed).toEqual(['server'])
    })

    it('goes on closing when one close fails, and keeps the first error', async () => {
        const closed = []
        const run = withCleanup(async defer => {
            defer(() => closed.push('server'))
            defer(() => {
                throw new Error('already gone')
            })
            throw new Error('the scene')
        })
        await expect(run).rejects.toThrow('the scene')
        expect(closed).toEqual(['server'])
    })
})
