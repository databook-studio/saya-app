import { describe, expect, it } from 'vitest'
import { parsePermissionRequest } from '../protocol/permission'

const read = (mcp: unknown) =>
    parsePermissionRequest({
        sessionId: 's1',
        toolCall: { toolCallId: 'c' },
        options: [],
        _meta: { saya: { mcp } },
    }).mcp

describe('where an MCP call goes, in a request', () => {
    it('is read for a web server and for a program', () => {
        const web = { server: 'calendar', host: 'c.example.com', tool: 'today', title: 'Today' }
        expect(read(web)).toEqual(web)
        expect(read({ server: 'notes', tool: 'find' })).toEqual({ server: 'notes', tool: 'find' })
    })

    it('is one bounded line each, and a host keeps its end', () => {
        const got = read({
            server: `a\nb${'s'.repeat(500)}`,
            host: `${'x.'.repeat(300)}example.com`,
            tool: 't',
            title: `Allow this\n\nNow ${'y'.repeat(500)}`,
        })!
        expect(got.server).toMatch(/^a bs+…$/)
        expect(got.server.length).toBeLessThanOrEqual(80)
        expect(got.host).toMatch(/^….*example\.com$/)
        expect(got.host!.length).toBeLessThanOrEqual(120)
        expect(got.title).toMatch(/^Allow this Now y+…$/)
        expect(got.title!.length).toBeLessThanOrEqual(80)
    })

    it('is nothing when it cannot be read, so no web server passes for a program', () => {
        for (const odd of [
            undefined,
            'x',
            {},
            { server: 'a' },
            { server: 'a', tool: 't', host: 3 },
        ])
            expect(read(odd)).toBeUndefined()
        expect(read({ server: 'a', tool: 't', title: 7 })).toEqual({ server: 'a', tool: 't' })
    })
})
