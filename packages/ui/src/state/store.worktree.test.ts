import { describe, expect, it, vi } from 'vitest'
import { fakeSetup } from '../../test/fake-engine'
import { make } from '../../test/store-helpers'

function chatty() {
    const setup = fakeSetup()
    setup.engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    return setup
}

const newCwd = (engine: ReturnType<typeof fakeSetup>['engine']) =>
    (engine.received.find(f => f.method === 'session/new')?.params as { cwd?: string } | undefined)
        ?.cwd

describe('SayaStore: a chat that works in a worktree', () => {
    it('makes the worktree on the first send, named from the prompt, and opens the chat there', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/w/site')
        const maker = vi.fn(async () => '/data/worktrees/site/fix-the-login-1a2b')
        store.setWorktreeMaker(maker)
        store.newWorktreeChat('/w/site')
        expect(store.getSnapshot().worktreeFor).toBe('/w/site')
        expect(maker).not.toHaveBeenCalled()
        expect(engine.count('session/new')).toBe(0)

        await expect(store.send('Fix the login')).resolves.toBe(true)
        expect(maker).toHaveBeenCalledOnce()
        expect(maker).toHaveBeenCalledWith('/w/site', 'Fix the login')
        expect(newCwd(engine)).toBe('/data/worktrees/site/fix-the-login-1a2b')
        expect(store.getSnapshot().worktreeFor).toBeUndefined()
        expect(store.active()?.cwd).toBe('/data/worktrees/site/fix-the-login-1a2b')
    })

    it('hands the host a bounded hint, never the whole prompt', async () => {
        const { client } = chatty()
        const store = make(client)
        await store.start('/w/site')
        const maker = vi.fn(async () => '/data/wt/x')
        store.setWorktreeMaker(maker)
        store.newWorktreeChat('/w/site')
        await store.send('word '.repeat(5000))
        const hint = (maker.mock.calls[0] as unknown as [string, string])[1]
        expect(hint.length).toBeLessThanOrEqual(200)
    })

    it('says why and keeps the intent when the worktree cannot be made; nothing is sent', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/w/site')
        store.setWorktreeMaker(() =>
            Promise.reject({
                kind: 'workspace',
                message: 'make a first commit before using worktrees',
            })
        )
        store.newWorktreeChat('/w/site')
        await expect(store.send('hello')).resolves.toBe(false)
        expect(store.getSnapshot().notice).toBe('make a first commit before using worktrees')
        expect(store.getSnapshot().worktreeFor).toBe('/w/site')
        expect(store.getSnapshot().workspace).toBe('/w/site')
        expect(engine.count('session/new')).toBe(0)
        expect(engine.count('session/prompt')).toBe(0)
    })

    it('later sends in that chat do not make another worktree', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/w/site')
        const maker = vi.fn(async () => '/data/wt/x')
        store.setWorktreeMaker(maker)
        store.newWorktreeChat('/w/site')
        await store.send('one')
        await store.send('two')
        expect(maker).toHaveBeenCalledOnce()
        expect(engine.count('session/new')).toBe(1)
    })

    it('leaving the empty chat drops the intent', async () => {
        const { client } = chatty()
        const store = make(client)
        await store.start('/w/site')
        for (const leave of [
            () => store.newChat(),
            () => store.newChatIn('/w/other'),
            () => void store.setWorkspace('/w/third'),
        ]) {
            store.newWorktreeChat('/w/site')
            leave()
            expect(store.getSnapshot().worktreeFor).toBeUndefined()
        }
    })

    it('without a maker the chat opens in the repository itself, never silently elsewhere', async () => {
        const { client, engine } = chatty()
        const store = make(client)
        await store.start('/w/site')
        store.newWorktreeChat('/w/site')
        await expect(store.send('hello')).resolves.toBe(false)
        expect(engine.count('session/new')).toBe(0)
    })
})
