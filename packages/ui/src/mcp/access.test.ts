import { describe, expect, it } from 'vitest'
import type { McpServerRow } from '@saya/acp-client'
import { draftOf, emptyDraft, entryOf, incomplete, named, row, type Draft } from './model'
import { parseSnippet } from './snippet'

const URL = 'https://mcp.example.com/mcp'
const web = (patch: Partial<Draft>): Draft => ({
    ...emptyDraft(),
    name: 'team',
    kind: 'web',
    url: URL,
    ...patch,
})

describe('how a web server lets the person in', () => {
    it('is said whole to an engine that takes it, and not at all to an older one', () => {
        expect(entryOf(web({ access: 'signIn' }), true)).toEqual({
            name: 'team',
            url: URL,
            signIn: true,
        })
        expect(entryOf(web({ access: 'open' }), true)).toEqual({
            name: 'team',
            url: URL,
            signIn: false,
        })
        expect(entryOf(web({ access: 'open' }), false)).toEqual({ name: 'team', url: URL })
        const program = { ...emptyDraft(), name: 'a', command: 'x' }
        expect(entryOf(program, true)).not.toHaveProperty('signIn')
    })

    it('leaves out keys that are typed but not wanted: none is sent, stored or asked for', () => {
        const d = web({ access: 'open', keys: [row('Authorization', 'new')] })
        expect(entryOf(d, true)).not.toHaveProperty('headers')
        expect(named(d, []).store).toEqual([])
        expect(incomplete(d, new Map())).toBeUndefined()
        expect(incomplete({ ...d, access: 'key' }, new Map())).toMatch(/value for Authorization/)
    })

    it('is read back from a saved server', () => {
        const saved = (signIn: boolean, headers: object[]) =>
            draftOf({
                kind: 'web',
                name: 'team',
                url: URL,
                signIn,
                headers,
            } as never as McpServerRow).access
        const header = { name: 'X-Team', from: 'keyring', key: 'mcp.team.t', ownKey: true }
        expect(saved(false, [])).toBe('open')
        expect(saved(false, [header])).toBe('key')
        expect(saved(true, [header])).toBe('signIn')
    })

    it('is kept from a pasted description', () => {
        const pasted = (more: object) => {
            const read = parseSnippet(
                JSON.stringify({ mcpServers: { team: { url: URL, ...more } } })
            )
            return 'error' in read ? read.error : read.draft.access
        }
        expect(pasted({})).toBe('open')
        expect(pasted({ headers: { Authorization: 'Bearer x' } })).toBe('key')
        for (const more of [
            { auth: 'oauth' },
            { auth: { type: 'oauth' } },
            { oauth: true },
            { oauth: { scopes: ['a'] } },
            { auth: 'oauth', headers: { 'X-Team': 'a' } },
        ])
            expect(pasted(more)).toBe('signIn')
        for (const more of [{ auth: 'basic' }, { oauth: false }, { auth: null }])
            expect(pasted(more)).toBe('open')
    })
})
