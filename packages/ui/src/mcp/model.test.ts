import { describe, expect, it } from 'vitest'
import type { McpServerRow } from '@saya/acp-client'
import { draftOf, emptyDraft, entryOf, keyName, incomplete, notItsOwn, row } from './model'
import { parseSnippet } from './snippet'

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

describe('incomplete', () => {
    it('speaks only of what would be lost before the engine could see it', () => {
        const values = new Map<number, string>()
        const d = draft()
        expect(incomplete(d, values)).toBeUndefined()
        // Names, commands and addresses are the engine's to judge.
        expect(incomplete({ ...d, name: 'My Docs', command: '' }, values)).toBeUndefined()
        expect(incomplete({ ...d, kind: 'web', url: 'ftp://x' }, values)).toBeUndefined()
        const twice = [row('T', 'env', 'A'), row('T', 'env', 'B')]
        expect(incomplete({ ...d, keys: twice }, values)).toMatch(/twice/)
        const typed = row('TOKEN', 'new')
        expect(incomplete({ ...d, keys: [typed] }, values)).toMatch(/value for TOKEN/)
        values.set(typed.id, 'x')
        expect(incomplete({ ...d, keys: [typed] }, values)).toBeUndefined()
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

describe('notItsOwn', () => {
    it('names the keys the engine’s statement says are not the server’s own', () => {
        const key = (from: string, name: string, ownKey: boolean) => ({
            name: 'N',
            from,
            key: name,
            ownKey,
        })
        const statement = {
            kind: 'program' as const,
            env: [
                key('env', 'HOME_TOKEN', false),
                key('keyring', 'mcp.docs.c', true),
                key('keyring', 'anthropic', false),
            ],
        }
        expect(notItsOwn(statement as never)).toEqual([
            'the environment variable HOME_TOKEN',
            'the stored key anthropic',
        ])
        expect(notItsOwn(undefined)).toEqual([])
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
            name: 'My Tool',
            kind: 'program',
            command: 'npx',
            args: ['-y', 'x', '3'],
        })
        expect(out.draft.keys.map(k => [k.name, k.source, k.ref])).toEqual([
            ['TOKEN', 'new', ''],
            ['REF', 'new', ''],
        ])
        expect(out.values.get(out.draft.keys[0]!.id)).toBe('sk-secret')
        expect(out.values.get(out.draft.keys[1]!.id)).toBe('${HOME_TOKEN}')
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
