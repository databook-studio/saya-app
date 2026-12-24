import { PrintView } from '../src/export/PrintView'
import { emptySession } from '../src/state/session-view'
import type { SessionView } from '../src/state/types'

const PICTURE = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="900" height="420"><rect width="900" height="420" fill="#4b3f8f"/><circle cx="450" cy="210" r="150" fill="#d9d4f2"/></svg>'
)}`

const ANSWER = `## Plan

Here is the order of work, with a long line of code that has to wrap on paper and a table.

\`\`\`sh
find . -name "*.md" -not -path "./node_modules/*" -print0 | xargs -0 grep -n "launch" | sort -t: -k1,1 -k2,2n | head -n 200
\`\`\`

| item | owner | due | note |
| - | - | - | - |
| Draft the summary | the team | March | [the brief](https://example.com/brief) |
| Check the figures | the team | April | price moved from $5 to $10 |
`

const session: SessionView = {
    ...emptySession('print'),
    items: Array.from({ length: 6 }, (_, n) => [
        {
            kind: 'user' as const,
            id: `u${n}`,
            origin: 'local' as const,
            text: `Message ${n + 1}: turn these dates into a plan.`,
            ...(n === 0 ? { images: ['whiteboard.svg'], pictures: [PICTURE] } : {}),
        },
        { kind: 'tool' as const, id: `t${n}`, toolCallId: 'read' },
        { kind: 'agent' as const, id: `a${n}`, text: ANSWER },
    ]).flat(),
    tools: {
        read: {
            id: 'read',
            title: 'Read notes.md',
            kind: 'read',
            status: 'completed',
            content: [],
            locations: [],
        },
    },
}

/** `?demo=print`: the printed copy of a long chat, for looking at it on paper. */
export const PrintDemo = () => <PrintView title="Turn these dates into a plan" session={session} />
