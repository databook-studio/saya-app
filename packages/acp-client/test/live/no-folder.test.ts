import { execFileSync } from 'node:child_process'
import {
    existsSync,
    mkdirSync,
    readFileSync,
    readdirSync,
    realpathSync,
    rmSync,
    writeFileSync,
} from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { noGit } from '../support/engine-env'
import { startProvider, type FakeProvider, type Step } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/**
 * A chat without a folder: the app works in a folder of its own, below the home folder, and
 * the home folder may itself be a git repository. The app puts a `.git` file pointing nowhere
 * into such a folder, so that neither the engine nor git takes the repository above for it.
 */
const bin = process.env.SAYA_BIN
const PLACEHOLDER = 'gitdir: ./.none\n'

describe.skipIf(!bin)('live engine, a chat without a folder (needs SAYA_BIN)', () => {
    const steps: Step[] = []
    let provider: FakeProvider
    let engine: LiveEngine
    let chats: string

    beforeAll(async () => {
        provider = await startProvider(steps)
        engine = startEngine(bin as string, 'no-folder', {
            engineElsewhere: true,
            modelBaseUrl: provider.baseUrl,
        })
        const home = join(engine.root, 'home')
        chats = join(home, 'app data', 'chats')
        mkdirSync(chats, { recursive: true })
        if (noGit) mkdirSync(join(home, '.git'))
        else execFileSync('git', ['init', '-q', home])
        await engine.client.initialize()
        allowOnce()
    })
    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    const asked: string[] = []
    const allowOnce = () =>
        engine.client.onPermissionRequest(async request => {
            asked.push(request.toolCall.title ?? '')
            return {
                outcome: 'selected',
                optionId: request.options.find(o => o.kind === 'allow_once')?.optionId ?? '',
            }
        })
    const folder = (name: string, placeholder: boolean) => {
        const path = join(chats, name)
        mkdirSync(path)
        if (placeholder) writeFileSync(join(path, '.git'), PLACEHOLDER)
        return path
    }
    const listed = async () => (await engine.client.listSessions()).map(s => s.sessionId)
    const results = () =>
        (
            JSON.parse(provider.requests.at(-1)!.body) as {
                messages: { role: string; content: unknown }[]
            }
        ).messages
            .filter(m => m.role === 'tool')
            .map(m => JSON.stringify(m.content))
            .join('\n')
    /** What the last command the model ran answered. */
    const shell = () =>
        JSON.parse(JSON.parse(results().split('\n').at(-1)!) as string) as {
            exit_code: number
            stdout: string
        }

    it('works in the chat’s own folder with the placeholder, and never in the repository above', async () => {
        const cwd = folder('2026-01-01-a', true)
        const { sessionId, modes } = await engine.client.newSession({ cwd })
        expect(modes?.currentModeId).toBe('ask')
        steps.push(
            { tool: 'write', args: { path: 'note.txt', content: 'kept here\n' } },
            { tool: 'shell', args: { command: 'git rev-parse --show-toplevel' } },
            { text: 'Done.' }
        )
        await engine.client.prompt(sessionId, 'write me a note and look for a repository')
        expect(readFileSync(join(cwd, 'note.txt'), 'utf8')).toBe('kept here\n')
        expect(asked.length).toBeGreaterThanOrEqual(2)
        if (!noGit) {
            // Git stops at the placeholder, in words that differ between its versions: what
            // counts is that it fails and names no working tree.
            expect(shell().exit_code).toBeGreaterThan(0)
            expect(shell().stdout).toBe('')
        }
        // Nothing else is left in the folder that would count as the person's files.
        expect(
            readdirSync(cwd)
                .filter(n => n !== '.saya')
                .sort()
        ).toEqual(['.git', 'note.txt'])
        expect(existsSync(join(engine.root, 'home', 'note.txt'))).toBe(false)
    }, 60_000)

    it.skipIf(noGit)(
        'would find the repository above without it',
        async () => {
            const cwd = folder('bare', false)
            const { sessionId } = await engine.client.newSession({ cwd })
            steps.push(
                { tool: 'shell', args: { command: 'git rev-parse --show-toplevel' } },
                { text: 'Done.' }
            )
            await engine.client.prompt(sessionId, 'look for a repository')
            // Git writes the folder its own way (forward slashes on Windows): compare the folders.
            expect(shell().exit_code).toBe(0)
            expect(realpathSync.native(shell().stdout.trim())).toBe(
                realpathSync.native(join(engine.root, 'home'))
            )
        },
        30_000
    )

    it('reopens after a restart, and a removed folder only once it is back', async () => {
        const cwd = folder('2026-01-01-b', true)
        const { sessionId } = await engine.client.newSession({ cwd })
        await engine.client.prompt(sessionId, 'remember the word heron')
        await engine.restart()
        await engine.client.initialize()
        expect(await listed()).toContain(sessionId)
        rmSync(cwd, { recursive: true })
        expect(await listed()).not.toContain(sessionId)
        await expect(engine.client.loadSession({ sessionId, cwd })).rejects.toThrow()
        folder('2026-01-01-b', true)
        expect(await listed()).toContain(sessionId)
        let replayed = ''
        const events = engine.client.events()
        const read = (async () => {
            for await (const event of events) {
                replayed += JSON.stringify(event)
                if (replayed.includes('heron')) break
            }
        })()
        await engine.client.loadSession({ sessionId, cwd })
        await read
        expect(replayed).toContain('heron')
    }, 60_000)
})
