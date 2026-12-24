import { INTRO, OUTRO, THOUGHT } from './script-data'
import { type Frame, type Turn, usage, usedAfter } from './script-details'
import { editCall, extraReads, planFrame, readFrames, shellFrames } from './script-frames'
import type { Ended } from './script-turns'
import type { Wire } from './script-wire'

export interface EditEnded extends Ended {
    cancelled: boolean
    /** The context size after the turn, when it got that far. */
    used?: number
}

const OPTIONS = [
    { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
    { optionId: 'allow-session', name: 'Allow for this session', kind: 'allow_always' },
    { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
]

/** Reasoning streamed before the reply, for turns that ask to research. */
async function think(wire: Wire, id: string): Promise<void> {
    for (const piece of THOUGHT) {
        wire.update(id, {
            sessionUpdate: 'agent_thought_chunk',
            content: { type: 'text', text: piece },
        })
        await wire.pause()
    }
}

/**
 * The default turn: read, a shell call, a plan, and an edit that waits for approval. `nth` is how
 * many turns the chat has answered, so later turns report a fuller context window.
 */
export async function editTurn(
    wire: Wire,
    id: string,
    turn: Turn,
    opts: { research: boolean; nth: number }
): Promise<EditEnded> {
    const stopped = (): EditEnded => ({ text: '', cancelled: true })
    if (opts.research) await think(wire, id)
    await wire.stream(id, INTRO, turn)
    if (turn.cancelled) return stopped()
    const [read] = readFrames()
    wire.update(id, { ...read, status: 'in_progress', content: [] })
    await wire.pause()
    wire.update(id, read!)
    if (opts.research) for (const frame of extraReads()) wire.update(id, frame)
    wire.update(id, planFrame('in_progress', 'pending'))
    const [shell] = shellFrames()
    wire.update(id, { ...shell, status: 'in_progress', content: [] })
    await wire.pause()
    wire.update(id, shell!)
    const call = editCall('pending')
    const diff = (call.content as Frame[])[0]!
    wire.update(id, { sessionUpdate: 'tool_call', ...call })
    const choice = await wire.permission(id, call, OPTIONS, turn)
    if (turn.cancelled) return stopped()
    const granted = choice?.startsWith('allow') === true
    wire.update(id, {
        sessionUpdate: 'tool_call_update',
        toolCallId: 't2',
        status: granted ? 'completed' : 'failed',
        content: granted
            ? [diff]
            : [
                  {
                      type: 'content',
                      content: { type: 'text', text: 'Rejected: the edit was not made.' },
                  },
              ],
    })
    // The last task finishes before the closing words, as the engine does.
    wire.update(id, planFrame('completed', granted ? 'completed' : 'in_progress'))
    const used = usedAfter(opts.nth)
    wire.update(id, usage(used))
    const closing = granted ? OUTRO : 'I did not change the file, as requested.'
    await wire.stream(id, closing, turn)
    if (turn.cancelled) return stopped()
    if (!granted) wire.update(id, planFrame('completed', 'completed'))
    return { text: closing, edited: granted, cancelled: false, used }
}
