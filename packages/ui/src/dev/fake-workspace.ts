import type {
    FileContent,
    FilesHost,
    GitChange,
    GitCommit,
    GitHost,
    GitWriteHost,
    TerminalHost,
} from '../panel/host-types'
import type { ShipHost } from '../ship'
import type { WorktreeHost, WorktreeInfo } from '../state/worktrees'

/** In-memory stand-ins for the desktop host's workspace members, for the playground and tests. */
const TREE: Record<string, string | null> = {
    'README.md': '# Launch notes\n\nA fake workspace for the playground.\n',
    'notes/summary.md': 'Summary\n=======\n\n- one\n- two\n',
    'notes/todo.md': '- [ ] ship\n',
    'data/blob.bin': null,
}

export const fakeFiles: FilesHost = {
    async list(_cwd, dir) {
        const prefix = dir ? `${dir}/` : ''
        const seen = new Map<string, boolean>()
        for (const path of Object.keys(TREE)) {
            if (!path.startsWith(prefix)) continue
            const [name, ...rest] = path.slice(prefix.length).split('/')
            seen.set(name!, rest.length > 0)
        }
        const entries = [...seen].map(([name, isDir]) => ({ name, dir: isDir }))
        entries.sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name))
        return { entries, truncated: false }
    },
    async read(_cwd, path): Promise<FileContent> {
        const text = TREE[path]
        if (text === undefined) throw new Error('The path does not exist.')
        return text === null
            ? { kind: 'binary', size: 2048 }
            : { kind: 'text', text, size: text.length }
    },
}

const FIRST_CHANGES: GitChange[] = [
    { path: 'notes/summary.md', status: 'M', added: 2, removed: 1, staged: false, unstaged: true },
    { path: 'notes/todo.md', status: 'M', added: 1, removed: 0, staged: true, unstaged: false },
    {
        path: 'notes/new.md',
        status: 'U',
        added: null,
        removed: null,
        staged: false,
        unstaged: true,
    },
]

/** An in-memory repository: staging, commits, discards and branches really change what it reports. */
export function createFakeGit(): GitHost {
    let changes = FIRST_CHANGES.map(c => ({ ...c }))
    let branch = 'main'
    const known = ['main']
    let last: GitCommit | null = { sha: '3f9a1c2', subject: 'Start the launch notes' }
    const mark = (paths: string[], staged: boolean) => {
        changes = changes.map(c =>
            paths.includes(c.path) ? { ...c, staged, unstaged: !staged } : c
        )
    }
    const write: GitWriteHost = {
        stage: async (_cwd, paths) => mark(paths, true),
        unstage: async (_cwd, paths) => mark(paths, false),
        stageAll: async () =>
            mark(
                changes.map(c => c.path),
                true
            ),
        async commit(_cwd, message) {
            if (!changes.some(c => c.staged)) throw new Error('Nothing is staged.')
            changes = changes.filter(c => !c.staged)
            last = { sha: Math.random().toString(16).slice(2, 9), subject: message.split('\n')[0]! }
            return last
        },
        lastCommit: async () => last,
        async discard(_cwd, path) {
            changes = changes.filter(c => c.path !== path)
            return true
        },
        async newBranch(_cwd, name) {
            if (/[\s~^:?*[\\]|\.\./.test(name)) throw new Error('That is not a valid branch name.')
            branch = name
            if (!known.includes(name)) known.push(name)
            return name
        },
        branch: async () => branch,
        branches: async () => [...known],
        async switchBranch(_cwd, name) {
            if (!known.includes(name)) throw new Error('That is not a local branch.')
            branch = name
            return name
        },
    }
    return {
        status: async () => ({ changes: changes.map(c => ({ ...c })), truncated: false }),
        diff: async (_cwd, path) => ({
            text: `diff --git a/${path} b/${path}\n@@ -1,2 +1,3 @@\n Summary\n-old line\n+new line\n+another line\n`,
            truncated: false,
        }),
        write,
    }
}

export const fakeGit = createFakeGit()

/** In-memory worktrees: creating one hands back a new folder and branch; nothing touches a disk. */
export function createFakeWorktrees(): WorktreeHost {
    const made: WorktreeInfo[] = []
    return {
        async create(cwd) {
            const hex = Math.random().toString(16).slice(2, 6)
            const info = {
                path: `/app-data/worktrees/${cwd.split('/').pop()}/chat-${hex}`,
                branch: `saya/chat-${hex}`,
                repo: cwd,
            }
            made.push(info)
            return info
        },
        list: async () => [...made],
        async remove(path) {
            const at = made.findIndex(w => w.path === path)
            if (at >= 0) made.splice(at, 1)
            return true
        },
    }
}

/** A pretend shell: it echoes what you type and answers nothing. */
export function fakeTerminal(): TerminalHost {
    const data = new Set<(id: string, data: string) => void>()
    const emit = (id: string, text: string) => data.forEach(listener => listener(id, text))
    let next = 0
    return {
        async open() {
            const id = `fake-${++next}`
            setTimeout(() => emit(id, 'playground shell (nothing runs)\r\n$ '), 0)
            return id
        },
        write: (id, text) => emit(id, text.replace(/\r/g, '\r\n$ ')),
        resize: () => undefined,
        close: () => undefined,
        onData(listener) {
            data.add(listener)
            return () => data.delete(listener)
        },
        onExit: () => () => undefined,
    }
}

/** An in-memory publish host: a push succeeds, a pull request appears once one is "created". */
export function createFakeShip(): ShipHost {
    let url: string | null = null
    return {
        push: async () => ({ pushed: true, branch: 'main', remote: 'origin' }),
        async createPr() {
            url = 'https://github.com/example/notes/pull/1'
            return { created: true, url }
        },
        prStatus: async () =>
            url ? { state: 'OPEN' as const, url, checks: 'passing' as const } : null,
        openPr: () => undefined,
    }
}
