import { describe, expect, it } from 'vitest'
import type { McpServerRow } from '@saya/acp-client'
import {
    borrowed,
    draftOf,
    emptyDraft,
    entryOf,
    keyName,
    parseSnippet,
    problemWith,
    row,
} from './model'

const draft = () => ({ ...emptyDraft(), name: 'docs', command: 'npx', args: ['-y', 'docs', ''] })

describe('keyName', () => {
    it('is the server’s own name in the key store, within its letters and length', () => {
        expect(keyName('github', 'GITHUB_TOKEN')).toBe('mcp.github.github_token')
        expect(keyName('a', 'X Api/Key')).toBe('mcp.a.x-api-key')
        const long = keyName('a'.repeat(32), 'V'.repeat(80))
        expect(long).toMatch(/^[a-z0-9][a-z0-9_.-]{0,63}$/)
        expect(long.startsWith(`mcp.${'a'.repeat(32)}.`)).toBe(true)
        expect(long).not.toBe(keyName('a'.repeat(32), 'V'.repeat(79) + 'W'))
    })
})

describe('problemWith', () => {
    it('says what is missing or not allowed, before anything is stored', () => {
        expect(problemWith(draft(), [])).toBeUndefined()
        expect(problemWith({ ...draft(), name: 'My Docs' }, [])).toMatch(/lowercase/)
        expect(problemWith({ ...draft(), name: 'a__b' }, [])).toMatch(/lowercase/)
        expect(problemWith(draft(), ['docs'])).toMatch(/already/)
        expect(problemWith({ ...draft(), command: ' ' }, [])).toMatch(/program/)
        expect(problemWith({ ...draft(), kind: 'web', url: 'http://example.com' }, [])).toMatch(
            /https/
        )
        expect(
            problemWith({ ...draft(), kind: 'web', url: 'http://127.0.0.1:8/mcp' }, [])
        ).toBeUndefined()
        expect(problemWith({ ...draft(), keys: [row('', 'new')] }, [])).toMatch(/name/)
        expect(problemWith({ ...draft(), keys: [row('T', 'new'), row('T', 'new')] }, [])).toMatch(
            /twice/
        )
        expect(problemWith({ ...draft(), keys: [row('T', 'env', '')] }, [])).toMatch(/environment/)
    })
})

describe('entryOf', () => {
    it('writes the whole of a program, with its keys by name only', () => {
        const d = { ...draft(), keys: [row('TOKEN', 'new'), row('OTHER', 'env', 'MY_TOKEN')] }
        expect(entryOf(d, 'mac')).toEqual({
            name: 'docs',
            command: 'npx',
            args: ['-y', 'docs'],
            env: {
                TOKEN: { keyring: 'mcp.docs.token' },
                OTHER: { env: 'MY_TOKEN', chosen: true },
            },
        })
        expect(entryOf(draft(), 'windows')).toMatchObject({ command: 'npx.cmd' })
        expect(entryOf({ ...draft(), command: '/usr/bin/npx' }, 'windows')).toMatchObject({
            command: '/usr/bin/npx',
        })
    })

    it('writes a web address with headers, keeping a stored key where it is', () => {
        const d = {
            ...emptyDraft(),
            name: 'team',
            kind: 'web' as const,
            url: ' https://mcp.example.com/mcp ',
            keys: [row('Authorization', 'keep', 'openai', { from: 'keyring', own: false })],
        }
        expect(entryOf(d, 'mac')).toEqual({
            name: 'team',
            url: 'https://mcp.example.com/mcp',
            headers: { Authorization: { keyring: 'openai', chosen: true } },
        })
    })
})

describe('borrowed', () => {
    it('names every key that is not the server’s own', () => {
        const d = {
            ...draft(),
            keys: [
                row('A', 'new'),
                row('B', 'env', 'HOME_TOKEN'),
                row('C', 'keep', 'mcp.docs.c', { from: 'keyring', own: true }),
                row('D', 'keep', 'anthropic', { from: 'keyring', own: false }),
            ],
        }
        expect(borrowed(d)).toEqual([
            'the environment variable HOME_TOKEN',
            'the stored key anthropic',
        ])
        expect(borrowed(draft())).toEqual([])
    })
})

describe('draftOf', () => {
    it('reads a saved server back without any value', () => {
        const server = {
            name: 'docs',
            kind: 'program',
            command: 'npx',
            args: ['-y'],
            folder: '/h',
            alsoPassed: ['PATH'],
            env: [{ name: 'T', from: 'keyring', key: 'mcp.docs.t', ownKey: true }],
            warnings: [],
            digest: 'd',
            layer: 'user',
            editable: true,
            used: true,
        } satisfies McpServerRow
        const d = draftOf(server)
        expect(d).toMatchObject({ name: 'docs', command: 'npx', args: ['-y'], original: 'docs' })
        expect(d.keys[0]).toMatchObject({ name: 'T', source: 'keep', ref: 'mcp.docs.t', own: true })
    })
})

describe('parseSnippet', () => {
    it('reads the common shapes and keeps values apart from the plan', () => {
        const text = JSON.stringify({
            mcpServers: {
                'My Tool': {
                    command: 'npx',
                    args: ['-y', 'x', 3],
                    env: { TOKEN: 'sk-secret', REF: '${HOME_TOKEN}' },
                },
                second: { command: 'y' },
            },
        })
        const out = parseSnippet(text)
        if ('error' in out) throw new Error(out.error)
        expect(out.draft).toMatchObject({
            name: 'my-tool',
            kind: 'program',
            command: 'npx',
            args: ['-y', 'x', '3'],
        })
        expect(out.draft.keys.map(k => [k.name, k.source, k.ref])).toEqual([
            ['TOKEN', 'new', ''],
            ['REF', 'env', 'HOME_TOKEN'],
        ])
        expect(out.values.get(out.draft.keys[0]!.id)).toBe('sk-secret')
        expect(JSON.stringify(out.draft)).not.toContain('sk-secret')
        expect(out.others).toBe(1)
    })

    it('takes a lone server, a web one, and refuses the rest in words', () => {
        const web = parseSnippet(
            '{"url":"https://x.example/mcp","headers":{"Authorization":"Bearer a"}}'
        )
        expect('draft' in web && web.draft.kind).toBe('web')
        const lone = parseSnippet('{"files":{"command":"f"}}')
        expect('draft' in lone && lone.draft.name).toBe('files')
        for (const bad of ['', 'nope', '[]', '{}', '{"mcpServers":{}}', '{"a":{"b":1}}'])
            expect('error' in parseSnippet(bad), bad).toBe(true)
    })
})
