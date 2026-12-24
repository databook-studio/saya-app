import { beforeEach, describe, expect, it, vi } from 'vitest'

const invoke = vi.fn()
const listen = vi.fn()
vi.mock('@tauri-apps/api/core', () => ({ invoke: (...a: unknown[]) => invoke(...a) }))
vi.mock('@tauri-apps/api/event', () => ({ listen: (...a: unknown[]) => listen(...a) }))

const w = await import('./workspace')

beforeEach(() => {
    invoke.mockReset().mockResolvedValue(undefined)
    listen.mockReset()
})

describe('workspace adapters', () => {
    it('map each member to its command with only the documented arguments', async () => {
        await w.pickWorkspace()
        await w.requestWorkspace('/w')
        await w.files.list('/w', 'src')
        await w.files.read('/w', 'a.md')
        await w.git.status('/w')
        await w.git.diff('/w', 'a.md', true)
        await w.searchFiles('/w', 'ma', 20)
        await w.gitBranch('/w')
        await w.instructionFiles('/w')
        await w.terminal.open('/w', 80, 24)
        expect(invoke.mock.calls).toEqual([
            ['pick_workspace'],
            ['workspace_request', { folder: '/w' }],
            ['files_list', { cwd: '/w', dir: 'src' }],
            ['files_read', { cwd: '/w', path: 'a.md' }],
            ['git_status', { cwd: '/w' }],
            ['git_diff', { cwd: '/w', path: 'a.md', untracked: true }],
            ['files_search', { cwd: '/w', query: 'ma', limit: 20 }],
            ['git_branch', { cwd: '/w' }],
            ['instruction_files', { cwd: '/w' }],
            ['pty_open', { cwd: '/w', cols: 80, rows: 24 }],
        ])
    })

    it('git actions and worktrees map to their commands with only the documented arguments', async () => {
        await w.git.write!.stage('/w', ['a.md'])
        await w.git.write!.unstage('/w', ['a.md'])
        await w.git.write!.stageAll('/w')
        await w.git.write!.commit('/w', 'msg')
        await w.git.write!.lastCommit('/w')
        await w.git.write!.discard('/w', 'a.md')
        await w.git.write!.newBranch('/w', 'feature/x')
        await w.git.write!.branch('/w')
        await w.git.write!.branches('/w')
        await w.git.write!.switchBranch('/w', 'feature/x')
        await w.worktrees.create('/w', 'fix the login')
        await w.worktrees.list()
        await w.worktrees.remove('/data/wt/x')
        expect(invoke.mock.calls).toEqual([
            ['git_stage', { cwd: '/w', paths: ['a.md'] }],
            ['git_unstage', { cwd: '/w', paths: ['a.md'] }],
            ['git_stage_all', { cwd: '/w' }],
            ['git_commit', { cwd: '/w', message: 'msg' }],
            ['git_last_commit', { cwd: '/w' }],
            ['git_discard', { cwd: '/w', path: 'a.md' }],
            ['git_new_branch', { cwd: '/w', name: 'feature/x' }],
            ['git_branch', { cwd: '/w' }],
            ['git_branches', { cwd: '/w' }],
            ['git_switch', { cwd: '/w', branch: 'feature/x' }],
            ['worktree_create', { cwd: '/w', hint: 'fix the login' }],
            ['worktree_list'],
            ['worktree_remove', { path: '/data/wt/x' }],
        ])
    })

    it('publishing maps to its commands: a folder, and for a pull request only its title and body', async () => {
        invoke.mockResolvedValue(null)
        await w.ship.push('/w')
        await w.ship.createPr('/w', 'T', 'B')
        await w.ship.prStatus('/w')
        w.ship.openPr('https://github.com/o/r/pull/1')
        await Promise.resolve()
        expect(invoke.mock.calls).toEqual([
            ['git_push', { cwd: '/w' }],
            ['pr_create', { cwd: '/w', title: 'T', body: 'B' }],
            ['pr_status', { cwd: '/w' }],
            ['pr_open', { url: 'https://github.com/o/r/pull/1' }],
        ])
    })

    it('a pull request link that cannot be opened is swallowed, not left unhandled', async () => {
        invoke.mockRejectedValue({ kind: 'denied', message: 'x' })
        w.ship.openPr('https://github.com/o/r/pull/1')
        await Promise.resolve()
        expect(invoke).toHaveBeenCalledTimes(1)
    })

    it('terminal input, resize and close carry only an id and bytes or a size', () => {
        w.terminal.write('pty-1', 'ls\r')
        w.terminal.resize('pty-1', 90, 20)
        w.terminal.close('pty-1')
        expect(invoke.mock.calls).toEqual([
            ['pty_write', { id: 'pty-1', data: 'ls\r' }],
            ['pty_resize', { id: 'pty-1', cols: 90, rows: 20 }],
            ['pty_close', { id: 'pty-1' }],
        ])
    })

    it('opens an engine file by its path alone and passes the refusal on', async () => {
        invoke.mockResolvedValueOnce('ready')
        await expect(w.openEngineFile('/c/MEMORY.md', true)).resolves.toBe('ready')
        expect(invoke).toHaveBeenCalledWith('open_saya_file', {
            path: '/c/MEMORY.md',
            checkOnly: true,
        })
        invoke.mockRejectedValueOnce({ kind: 'denied', message: 'it is a link' })
        await expect(w.openEngineFile('/c/MEMORY.md', false)).rejects.toThrow('it is a link')
    })

    it('fire-and-forget calls swallow a rejection instead of leaking an unhandled one', async () => {
        invoke.mockRejectedValue({ kind: 'denied', message: 'x' })
        w.revealPath('/w')
        w.openInEditor('/w/a.md')
        w.terminal.write('pty-1', 'x')
        await Promise.resolve()
        expect(invoke).toHaveBeenCalledTimes(3)
    })

    it('listens to pty events and stops, even when unsubscribed before the listener registers', async () => {
        const off = vi.fn()
        let handler: (e: { payload: unknown }) => void = () => undefined
        listen.mockImplementation(async (_name: string, fn: typeof handler) => {
            handler = fn
            return off
        })
        const seen = vi.fn()
        const stop = w.terminal.onData(seen)
        await Promise.resolve()
        handler({ payload: { id: 'pty-1', data: 'hi' } })
        expect(seen).toHaveBeenCalledWith('pty-1', 'hi')
        expect(listen).toHaveBeenCalledWith('pty://data', expect.any(Function))
        stop()
        expect(off).toHaveBeenCalledTimes(1)
        const early = w.terminal.onExit(() => undefined)
        early()
        await Promise.resolve()
        await Promise.resolve()
        expect(off).toHaveBeenCalledTimes(2)
    })
})
