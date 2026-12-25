import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { AcpEvent } from '../../src'
import { noGit } from '../support/engine-env'
import { startProvider, type FakeProvider, type Step } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/**
 * What a person does in a day, in a plain folder and in one that holds `.git`, with a real
 * engine and a scripted model. Run it twice: as is, and with `SAYA_LIVE_NO_GIT=1`.
 */
const bin = process.env.SAYA_BIN

/** Windows line ends and no last newline: a rewind has to give back exactly this. */
const ORIGINAL = Buffer.from('March\r\nnotes, café')

/** A repository with one commit; by hand, and empty, where there is no git to make it. */
function makeRepository(folder: string) {
    const git = (...args: string[]) => execFileSync('git', ['-C', folder, ...args])
    try {
        git('init', '-q')
        git('config', 'core.autocrlf', 'false')
        git('add', '.')
        git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'init')
    } catch {
        for (const dir of ['objects', 'refs/heads'])
            mkdirSync(join(folder, '.git', dir), { recursive: true })
        writeFileSync(join(folder, '.git', 'HEAD'), 'ref: refs/heads/main\n')
    }
}

describe.skipIf(!bin).each(['a plain folder', 'a folder holding .git'])(
    'live everyday use in %s (needs SAYA_BIN)',
    kind => {
        const steps: Step[] = []
        const events: AcpEvent[] = []
        let provider: FakeProvider
        let engine: LiveEngine
        let folder = ''
        let sessionId = ''
        const file = () => join(folder, 'summary.md')

        const said = () =>
            events
                .flatMap(e =>
                    e.type === 'session_update' &&
                    e.update.sessionUpdate === 'agent_message_chunk' &&
                    e.update.content.type === 'text'
                        ? [e.update.content.text]
                        : []
                )
                .join('')
        const toolResults = () =>
            events.flatMap(e =>
                e.type === 'session_update' && e.update.sessionUpdate === 'tool_call_update'
                    ? [JSON.stringify(e.update)]
                    : []
            )
        const ask = async (words: string, ...replies: Step[]) => {
            steps.push(...replies)
            const result = await engine.client.prompt(sessionId, words)
            // A scripted reply left over would answer the next question instead.
            expect(steps).toEqual([])
            return result.stopReason
        }

        beforeAll(async () => {
            provider = await startProvider(steps)
            engine = startEngine(bin as string, 'everyday', { modelBaseUrl: provider.baseUrl })
            folder = join(engine.root, 'work folder')
            mkdirSync(join(folder, '.saya', 'skills', 'tidy'), { recursive: true })
            writeFileSync(
                join(folder, '.saya', 'skills', 'tidy', 'SKILL.md'),
                '---\nname: tidy\ndescription: Tidies notes\n---\nSort the lines by date.\n'
            )
            writeFileSync(file(), ORIGINAL)
            if (kind !== 'a plain folder') makeRepository(folder)
            engine.client.onEvent(event => events.push(event))
            engine.client.onPermissionRequest(async request => ({
                outcome: 'selected',
                optionId: request.options.find(o => o.kind === 'allow_once')?.optionId ?? '',
            }))
            await engine.client.initialize()
            sessionId = (await engine.client.newSession({ cwd: folder })).sessionId
        }, 60_000)

        afterAll(async () => {
            await engine?.stop()
            await provider?.stop()
        })

        it('edits a file and a rewind puts back the same bytes', async () => {
            const written = 'April\nnotes\n'
            await ask(
                'move the notes to April',
                { tool: 'read', args: { path: 'summary.md' } },
                { tool: 'write', args: { path: 'summary.md', content: written } },
                { text: 'Done.' }
            )
            expect(toolResults().join()).not.toContain('"status":"failed"')
            expect(readFileSync(file())).toEqual(Buffer.from(written))
            const request = { sessionId, messageId: 'msg-0', scope: 'both' as const }
            const preview = await engine.client.saya.rewind({ ...request, dryRun: true })
            expect(preview.files).toEqual(['summary.md'])
            await engine.client.saya.rewind({ ...request, dryRun: false })
            expect(readFileSync(file())).toEqual(ORIGINAL)
        })

        it('stops a turn and carries on', async () => {
            const asked = provider.requests.length
            steps.push({ hang: true })
            const turn = engine.client.prompt(sessionId, 'take your time')
            // A second, the default, is not enough on a busy runner.
            await expect
                .poll(() => provider.requests.length, { timeout: 20_000 })
                .toBeGreaterThan(asked)
            await engine.client.cancel(sessionId)
            expect((await turn).stopReason).toBe('cancelled')
            expect(await ask('and now?', { text: 'Carrying on.' })).toBe('end_turn')
            expect(said()).toContain('Carrying on.')
        })

        it('remembers a choice and forgets it', async () => {
            const { item } = await engine.client.saya.memoryAdd(sessionId, 'Use tabs', false)
            const { memory } = await engine.client.sessionDetails(sessionId)
            expect(memory.items.map(i => i.text)).toContain('Use tabs')
            expect(readFileSync(memory.file as string, 'utf8')).toContain('Use tabs')
            expect(await engine.client.saya.memoryForget(sessionId, item.id)).toBe(true)
            const after = await engine.client.sessionDetails(sessionId)
            expect(after.memory.items.map(i => i.text)).not.toContain('Use tabs')
        })

        it('runs a skill by its name', async () => {
            expect(await ask('/tidy the notes', { text: 'Sorted.' })).toBe('end_turn')
            expect(provider.requests.at(-1)?.body).toContain('Sort the lines by date.')
        })

        it('plans without changing anything', async () => {
            await engine.client.setMode(sessionId, 'plan')
            engine.client.onPermissionRequest(async request => ({
                outcome: 'selected',
                optionId: request.options.find(o => o.kind.startsWith('reject'))?.optionId ?? '',
            }))
            await ask('plan the tidy up', { text: '1. Sort the notes.' })
            const offered = provider.requests.at(-1)?.tools ?? []
            expect(offered).toContain('read')
            expect(offered).not.toContain('write')
            expect(readFileSync(file())).toEqual(ORIGINAL)
            await engine.client.setMode(sessionId, 'ask')
        })

        it('compacts the chat and still answers', async () => {
            for (const n of [1, 2, 3]) await ask(`question ${n}`, { text: `answer ${n}` })
            const asked = provider.requests.length
            expect((await engine.client.prompt(sessionId, '/compact')).stopReason).toBe('end_turn')
            expect(provider.requests.length).toBeGreaterThan(asked)
            expect(await ask('still there?', { text: 'Still here.' })).toBe('end_turn')
            expect(said()).toContain('Still here.')
        })

        it('says git is not installed for what needs it, when there is none', async ({ skip }) => {
            if (!noGit) skip()
            expect(existsSync(join(folder, '.git'))).toBe(kind !== 'a plain folder')
            const before = said().length
            await engine.client.prompt(sessionId, '/review').catch((e: unknown) => {
                events.push({
                    type: 'session_update',
                    sessionId,
                    update: {
                        sessionUpdate: 'agent_message_chunk',
                        content: { type: 'text', text: String(e) },
                    },
                })
            })
            expect(said().slice(before)).toMatch(/git is not installed/i)
        })
    }
)
