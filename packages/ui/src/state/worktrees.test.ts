import { describe, expect, it } from 'vitest'
import { foldWorktrees, hostError, shortBranch, toWorktreeMap } from './worktrees'

const map = toWorktreeMap([{ path: '/d/site/chat-1', branch: 'saya/chat-1', repo: '/w/site' }])
const row = (id: string, updatedAt?: string) => ({ id, updatedAt })

describe('worktrees', () => {
    it('folds a worktree folder into its repository, newest first, and drops it when empty', () => {
        const folded = foldWorktrees(
            [
                {
                    cwd: '/d/site/chat-1',
                    name: 'chat-1',
                    sessions: [row('wt', '2026-03-01T00:00:00Z')],
                },
                { cwd: '/w/site', name: 'site', sessions: [row('old', '2026-01-01T00:00:00Z')] },
                { cwd: '/d/site/chat-2', name: 'chat-2', sessions: [] },
            ],
            map
        )
        expect(folded.map(g => g.cwd)).toEqual(['/w/site', '/d/site/chat-2'])
        expect(folded[0]?.sessions.map(s => s.id)).toEqual(['wt', 'old'])
    })

    it('makes the repository folder when only the worktree has chats', () => {
        const folded = foldWorktrees(
            [{ cwd: '/d/site/chat-1', name: 'chat-1', sessions: [row('wt')] }],
            map
        )
        expect(folded).toMatchObject([{ cwd: '/w/site', name: 'site' }])
    })

    it('leaves everything alone without worktrees', () => {
        const groups = [{ cwd: '/w/a', name: 'a', sessions: [row('x')] }]
        expect(foldWorktrees(groups, new Map())).toBe(groups)
    })

    it('shortens the app’s branch names and reads host errors', () => {
        expect(shortBranch('saya/fix-login-1a2b')).toBe('fix-login-1a2b')
        expect(shortBranch('feature/x')).toBe('feature/x')
        expect(hostError({ kind: 'workspace', message: 'nope' })).toBe('nope')
        expect(hostError('plain')).toBe('plain')
        expect(hostError(null)).toBe('Something went wrong.')
    })
})
