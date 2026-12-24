import { describe, expect, it } from 'vitest'
import { createFakeGit, createFakeShip, createFakeWorktrees } from './fake-workspace'

describe('the fake git host', () => {
    it('stages, commits only what is staged, and reports the new last commit', async () => {
        const git = createFakeGit()
        const write = git.write!
        await write.stage('/w', ['notes/summary.md'])
        const staged = (await git.status('/w')).changes.filter(c => c.staged)
        expect(staged.map(c => c.path)).toEqual(['notes/summary.md', 'notes/todo.md'])
        const made = await write.commit('/w', 'Tidy notes\n\nmore')
        expect(made.subject).toBe('Tidy notes')
        expect(await write.lastCommit('/w')).toEqual(made)
        expect((await git.status('/w')).changes.map(c => c.path)).toEqual(['notes/new.md'])
        await expect(write.commit('/w', 'again')).rejects.toThrow('Nothing is staged.')
    })

    it('refuses a bad branch name and switches on a good one', async () => {
        const write = createFakeGit().write!
        await expect(write.newBranch('/w', 'a b')).rejects.toThrow()
        await write.newBranch('/w', 'feature/x')
        expect(await write.branch('/w')).toBe('feature/x')
    })

    it('lists branches and switches to one that exists', async () => {
        const write = createFakeGit().write!
        await write.newBranch('/w', 'feature/x')
        expect(await write.branches('/w')).toEqual(['main', 'feature/x'])
        expect(await write.switchBranch('/w', 'main')).toBe('main')
        expect(await write.branch('/w')).toBe('main')
        await expect(write.switchBranch('/w', 'nope')).rejects.toThrow(/not a local branch/)
    })

    it('makes and removes worktrees', async () => {
        const wt = createFakeWorktrees()
        const made = await wt.create('/work/site')
        expect(made.branch).toMatch(/^saya\/chat-/)
        expect(await wt.list()).toEqual([made])
        expect(await wt.remove(made.path)).toBe(true)
        expect(await wt.list()).toEqual([])
    })
})

describe('the fake ship host', () => {
    it('pushes, opens a pull request and then reports it, with nothing leaving the page', async () => {
        const ship = createFakeShip()
        expect(await ship.prStatus('/w')).toBeNull()
        expect(await ship.push('/w')).toEqual({ pushed: true, branch: 'main', remote: 'origin' })
        const made = await ship.createPr('/w', 'Title', 'Body')
        expect(made.created).toBe(true)
        expect(await ship.prStatus('/w')).toMatchObject({ state: 'OPEN', url: made.url })
        ship.openPr(made.url!)
    })
})
