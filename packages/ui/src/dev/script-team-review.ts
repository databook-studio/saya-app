import type { Turn } from './script-details'
import type { Wire } from './script-wire'

export const refuse = (code: number, message: string): never => {
    throw { code, message }
}

/** What the review and apply of a scripted worker need to know of it. */
export interface Changing {
    id: string
    label: string
    allowWrite: boolean
    status: string
    files: string[]
    applied?: boolean
}

const DIFF = [
    'diff --git a/notes/launch.md b/notes/launch.md',
    '--- a/notes/launch.md',
    '+++ b/notes/launch.md',
    '@@ -1,2 +1,3 @@',
    ' # Launch notes',
    '-Ship date: TBD',
    '+Ship date: January 12',
    '+Owner: docs',
].join('\n')

/** The worker's change as `_saya/team/review` reports it; a worker with none is refused. */
export function reviewOf(m: Changing) {
    if (!m.allowWrite || m.files.length === 0 || m.applied)
        return refuse(-32002, `${m.label} has no changes to review.`)
    return {
        files: [{ path: 'notes/launch.md', added: 2, removed: 1 }],
        diff: DIFF,
        truncated: false,
    }
}

/** Asks the person (labelled with the worker), then applies; refuses with a sentence otherwise. */
export async function applyOf(wire: Wire, sessionId: string, m: Changing) {
    reviewOf(m)
    if (m.status === 'running' || m.status === 'waiting_approval' || m.status === 'paused')
        refuse(-32002, `${m.label} is still running; apply its changes when it has finished.`)
    const turn: Turn = { cancelled: false, wake: () => {} }
    const answer = (await wire.request(
        'session/request_permission',
        {
            sessionId,
            toolCall: {
                toolCallId: `apply-${m.id}`,
                title: `Apply ${m.label}'s changes to the folder`,
                kind: 'edit',
                status: 'pending',
            },
            options: [
                { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
                { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
            ],
            _meta: { saya: { worker: { id: m.id, label: m.label } } },
        },
        turn
    )) as { outcome?: { outcome?: string; optionId?: string } } | undefined
    if (answer?.outcome?.outcome !== 'selected' || answer.outcome.optionId !== 'allow')
        refuse(-32002, 'The changes were declined, so nothing was applied.')
    m.applied = true
    return { applied: true, files: [...m.files] }
}
