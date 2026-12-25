import { describe, expect, it } from 'vitest'
import { parseArgs } from './args.mjs'

const names = ['chat', 'test']

describe('the screenshot script arguments', () => {
    it('takes every scene when none is named', () => {
        expect(parseArgs([], names)).toEqual({ take: names })
    })

    it('takes only the scenes named, in the order given', () => {
        expect(parseArgs(['test'], names)).toEqual({ take: ['test'] })
        expect(parseArgs(['test', 'chat'], names)).toEqual({ take: ['test', 'chat'] })
    })

    it.each([['--help'], ['-h']])('%s only prints how to use it', flag => {
        const parsed = parseArgs(['chat', flag], names)
        expect(parsed.take).toEqual([])
        expect(parsed.message).toContain('chat test')
        expect(parsed.failed).toBeUndefined()
    })

    it.each([['nothing'], ['--all']])('takes nothing when it does not know %s', arg => {
        const parsed = parseArgs(['chat', arg], names)
        expect(parsed.take).toEqual([])
        expect(parsed.failed).toBe(true)
        expect(parsed.message).toContain(arg)
    })
})
