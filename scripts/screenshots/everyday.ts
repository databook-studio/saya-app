/** The pictures of everyday work: a summary, a change that waits, and what changed. */
import * as c from './everyday-content'
import { agent, diff, output, tool, user } from './frames'
import type { Scene } from './scene-types'

const household: Omit<Scene, 'history'> = {
    folder: c.FOLDER,
    chats: [
        { sessionId: 'open', title: 'Summarise the notes and budget' },
        { sessionId: 'meals', title: "Plan next week's meals" },
        { sessionId: 'note', title: 'Draft a note to the neighbours' },
    ],
    other: {
        folder: '/home/Garden',
        chats: [{ sessionId: 'seeds', title: 'Make a seed order list' }],
    },
}

const history = [
    user(c.ASKED),
    tool('1', 'Read notes.md', 'read', output(c.NOTES)),
    agent('Now the budget.'),
    tool('2', 'Read budget.csv', 'read', output(c.BUDGET)),
    tool('3', 'Edit summary.md', 'edit', [diff('summary.md', null, c.SUMMARY)]),
    agent(c.ANSWER),
]

// summary.md is new in the folder: the chat wrote it.
const written = c.SUMMARY.split('\n').slice(0, -1)
const git = {
    status: async () => ({
        changes: [
            {
                path: 'summary.md',
                status: 'A' as const,
                added: written.length,
                removed: 0,
                staged: true,
                unstaged: false,
            },
        ],
        truncated: false,
    }),
    diff: async () => ({
        text: [
            'diff --git a/summary.md b/summary.md',
            'new file mode 100644',
            `@@ -0,0 +1,${written.length} @@`,
            ...written.map(line => `+${line}`),
            '',
        ].join('\n'),
        truncated: false,
    }),
}

export const chat: Scene = { ...household, history, host: { git } }

export const changes: Scene = { ...chat, pane: 'changes' }

/** A turn that stops where the app asks: the edit waits, and is never answered. */
export const ask: Scene = {
    ...chat,
    prompt: c.ASK_PROMPT,
    turn({ update, permission }) {
        update(agent(c.ASK_SAID))
        const call = {
            toolCallId: 'ask',
            kind: 'edit',
            status: 'pending',
            content: [diff('summary.md', c.SUMMARY, c.PAINTING)],
            locations: [{ path: 'summary.md' }],
            rawInput: { path: 'summary.md' },
        }
        update({ sessionUpdate: 'tool_call', title: 'Edit summary.md', ...call })
        permission({
            toolCall: { title: 'Write summary.md', ...call },
            options: [
                { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
                { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
            ],
        })
    },
}
