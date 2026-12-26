import { describe, expect, it } from 'vitest'
import { mcpCall, toolTitle } from './mcp-call'
import { replayedTitle } from './tool-labels'

describe('mcpCall', () => {
    it('reads the server and the tool, with or without arguments', () => {
        expect(mcpCall('mcp__calendar__today with {}')).toMatchObject({
            server: 'calendar',
            tool: 'today',
        })
        expect(mcpCall('mcp__a__b')).toEqual({ server: 'a', tool: 'b', name: 'mcp__a__b' })
        for (const other of ['Run ls', 'mcp__a', 'mcp____b', 'see mcp__a__b', undefined])
            expect(mcpCall(other)).toBeUndefined()
    })

    it('goes by the chat’s servers where a name holds the separator', () => {
        expect(mcpCall('mcp__a__b__c with {}', ['a', 'a__b'])).toMatchObject({
            server: 'a__b',
            tool: 'c',
        })
    })

    it('names a call in the chat by its tool and server', () => {
        expect(toolTitle('mcp__calendar__today')).toBe('today (calendar)')
        expect(toolTitle('Read notes.md')).toBe('Read notes.md')
    })
})

describe('replayedTitle', () => {
    it('has words for the steps a reopened chat names by the tool alone', () => {
        expect(replayedTitle('helpers')).toBe('Helper')
        expect(replayedTitle('read_attachment')).toBe('Read attached document')
        expect(replayedTitle('mcp__a__b')).toBe('b (a)')
        expect(replayedTitle('Run ls')).toBe('Run ls')
    })
})
