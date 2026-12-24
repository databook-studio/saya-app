/** The pictures of two workers with a review, and of a commit and pull request. */
import { agent, lines, tool, user } from './frames'
import type { Scene } from './scene-types'

const chats = (title: string) => [
    { sessionId: 'open', title },
    { sessionId: 'test', title: 'Fix the failing date test' },
    { sessionId: 'search', title: 'Add search to the recipe list' },
]

const worker = (id: string, label: string, file: string, seconds: number) => ({
    id,
    label,
    profile: 'local',
    provider: 'ollama',
    model: 'llama3.2',
    agentType: 'general',
    skills: [] as string[],
    allowWrite: true,
    background: true,
    status: 'done',
    step: null,
    files: [file],
    elapsedMs: seconds * 1000,
    tokens: null,
    seq: 1,
    hasChanges: true,
})

const WORKERS = [
    worker('tests', 'tests', 'test/shopping-list.test.js', 74),
    worker('docs', 'docs', 'README.md', 41),
]

const REVIEW = lines(
    'diff --git a/test/shopping-list.test.js b/test/shopping-list.test.js',
    '--- /dev/null',
    '+++ b/test/shopping-list.test.js',
    '@@ -0,0 +1,4 @@',
    "+import { shoppingList } from '../src/shopping-list.js'",
    "+test('adds up eggs from two recipes', () => {",
    '+    expect(shoppingList([{ eggs: 2 }, { eggs: 3 }]).eggs).toBe(5)',
    '+})'
)

export const team: Scene = {
    folder: '/home/recipe-box',
    chats: chats('Tests and docs for the shopping list'),
    history: [
        user(
            'Use two workers: one writes tests for the shopping list, the other documents it in the README.'
        ),
        tool('1', 'Helper Write tests for the shopping list', 'other'),
        tool('2', 'Helper Document the shopping list', 'other'),
        agent(
            'Both workers have finished. Each worked in its own copy, so your folder has not changed yet. Open **Team** to review what each made and apply it.'
        ),
    ],
    notices: WORKERS.map(w => ({
        method: '_saya/childSession',
        params: {
            sessionId: 'open',
            parentSessionId: 'open',
            childSessionId: w.id,
            title: w.label,
            status: 'done',
            background: true,
            label: w.label,
            profile: w.profile,
            provider: w.provider,
            model: w.model,
            agentType: w.agentType,
            skills: w.skills,
            allowWrite: true,
        },
    })),
    answers: {
        '_saya/team/list': { workers: WORKERS },
        '_saya/team/messages': { messages: [] },
        '_saya/team/review': {
            files: [{ path: 'test/shopping-list.test.js', added: 4, removed: 0 }],
            diff: REVIEW,
            truncated: false,
        },
    },
}

const CHANGED = [
    { path: 'src/card-date.js', added: 1, removed: 1 },
    { path: 'test/card-date.test.js', added: 4, removed: 0 },
]
const changes = CHANGED.map(c => ({ ...c, status: 'M' as const, staged: true, unstaged: false }))
const none = async () => undefined

export const pr: Scene = {
    folder: '/home/recipe-box',
    chats: chats('Commit message for the date fix'),
    history: [
        user('Write a commit message for what is staged.'),
        tool('1', 'Run git diff --staged', 'execute'),
        agent('Here is one you can use:\n\n```\nfix: read recipe card dates in UTC\n```'),
    ],
    pane: 'changes',
    host: {
        gitBranch: async () => 'card-date',
        git: {
            status: async () => ({ changes, truncated: false }),
            diff: async () => ({ text: '', truncated: false }),
            write: {
                stage: none,
                unstage: none,
                stageAll: none,
                commit: async () => ({ sha: '0000000', subject: '' }),
                lastCommit: async () => ({ sha: '3f9a1c2', subject: 'Add the shopping list' }),
                discard: async () => false,
                newBranch: async (_folder: string, name: string) => name,
                branch: async () => 'card-date',
                branches: async () => ['main', 'card-date'],
                switchBranch: async (_folder: string, name: string) => name,
            },
        },
        ship: {
            push: async () => ({ pushed: false, branch: 'card-date', remote: 'origin' }),
            createPr: async () => ({ created: false, url: null }),
            prStatus: async () => null,
            openPr: () => undefined,
        },
    },
}
