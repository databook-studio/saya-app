// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { noGit } from '../../../acp-client/test/support/engine-env'
import {
    startProvider,
    type FakeProvider,
    type Step,
} from '../../../acp-client/test/support/fake-provider'
import { startEngine, type LiveEngine } from '../../../acp-client/test/live/engine'
import type { ChatFolderHost } from '../../src/state/chat-folders'
import { SayaStore } from '../../src/state/store'

/**
 * The store's chat without a folder against a real engine, in a throwaway home that is itself a
 * git repository. The folders are made here the way the shell makes them (the shell's own rules
 * are tested in Rust). `SAYA_BIN=/path/to/saya npm run test:live --workspace @saya/ui`.
 */
const bin = process.env.SAYA_BIN
const WAIT = { timeout: 20_000, interval: 50 }
const NAME = '2026-01-02-0a1b2c3d'

describe.skipIf(!bin)('live engine: a chat without a folder (needs SAYA_BIN)', () => {
    const steps: Step[] = []
    let provider: FakeProvider
    let engine: LiveEngine
    let folder: string
    let folders: ChatFolderHost
    const stores: SayaStore[] = []
    const asked: string[] = []

    const start = async () => {
        engine.client.onPermissionRequest(async request => {
            asked.push(request.toolCall.title ?? '')
            const once = request.options.find(o => o.kind === 'allow_once')
            return { outcome: 'selected', optionId: once?.optionId ?? '' }
        })
        const store = new SayaStore(engine.client)
        stores.push(store)
        store.setChatFolders(folders)
        store.setNewChatDefaults({ mode: 'accept-edits' })
        await store.start()
        expect(store.getSnapshot().engine.state).toBe('ready')
        return store
    }

    beforeAll(async () => {
        provider = await startProvider(steps)
        engine = startEngine(bin as string, 'no-folder-store', {
            engineElsewhere: true,
            modelBaseUrl: provider.baseUrl,
        })
        const home = join(engine.root, 'home')
        const root = join(home, 'app data', 'chats')
        mkdirSync(root, { recursive: true })
        if (noGit) mkdirSync(join(home, '.git'))
        else execFileSync('git', ['init', '-q', home])
        folder = join(root, NAME)
        const make = () => {
            mkdirSync(folder)
            writeFileSync(join(folder, '.git'), 'gitdir: ./.none\n')
        }
        let gone = false
        folders = {
            root: async () => root,
            create: async () => (make(), folder),
            open: async () => {
                if (!existsSync(folder)) {
                    make()
                    gone = true
                }
                return gone
            },
            save: async () => null,
            remove: async () => 'deleted',
        }
    })
    afterAll(async () => {
        for (const store of stores) store.stop()
        await engine?.stop()
        await provider?.stop()
    })

    it('starts in Ask, writes after approval, reopens, and reads on without its files', async () => {
        const store = await start()
        steps.push(
            { tool: 'write', args: { path: 'note.txt', content: 'heron\n' } },
            { text: 'Done.' }
        )
        expect(await store.send('write the word heron to a note')).toBe(true)
        const id = store.getSnapshot().activeId!
        const view = () => store.getSnapshot().sessions[id]!
        expect(view().cwd).toBe(folder)
        expect(view().modes?.currentModeId).toBe('ask')
        expect(asked).not.toHaveLength(0)
        expect(readFileSync(join(folder, 'note.txt'), 'utf8')).toBe('heron\n')
        expect(store.getSnapshot().workspace).toBe('')

        const again = async () => {
            await engine.restart()
            const next = await start()
            await vi.waitFor(() => {
                const { list } = next.getSnapshot()
                expect(list.status === 'ready' && list.items.map(i => i.sessionId)).toContain(id)
            }, WAIT)
            await next.openSession(id)
            await vi.waitFor(
                () =>
                    expect(JSON.stringify(next.getSnapshot().sessions[id]?.items)).toContain(
                        'heron'
                    ),
                WAIT
            )
            return next
        }
        const reopened = await again()
        expect(reopened.getSnapshot().sessions[id]?.cwd).toBe(folder)
        expect(reopened.getSnapshot().gone).toBeUndefined()

        rmSync(folder, { recursive: true })
        await engine.restart()
        await folders.open(folder) // what the shell does at its start
        const after = await again()
        expect(after.getSnapshot().gone).toEqual({ [folder]: true })
        expect(await after.send('are you there?')).toBe(false)
    }, 90_000)
})
