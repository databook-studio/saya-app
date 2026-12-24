/** A scripted engine for the pictures: the frames a real one sends, with invented content. */
import type { MemoryEnd } from '@saya/acp-client'
import transcript from '../../contracts/transcripts/c1_initialize_and_new.json'
import lock from '../../engine.lock?raw'
import * as c from './content'

type Frame = Record<string, unknown>

const text = (t: string) => ({ type: 'text', text: t })
const output = (t: string) => [{ type: 'content', content: text(t) }]

const tool = (id: string, title: string, kind: string, path: string, content: unknown[]) => ({
    sessionUpdate: 'tool_call',
    toolCallId: id,
    title,
    kind,
    status: 'completed',
    locations: [{ path }],
    content,
})

const diff = (oldText: string | null, newText: string) => ({
    type: 'diff',
    path: 'summary.md',
    oldText,
    newText,
})

const HISTORY: Frame[] = [
    { sessionUpdate: 'user_message_chunk', content: text(c.ASKED) },
    tool('1', 'Read notes.md', 'read', 'notes.md', output(c.NOTES)),
    tool('2', 'Read budget.csv', 'read', 'budget.csv', output(c.BUDGET)),
    tool('3', 'Edit summary.md', 'edit', 'summary.md', [diff(null, c.SUMMARY)]),
    { sessionUpdate: 'agent_message_chunk', content: text(c.ANSWER) },
]

const MODES = [
    { id: 'ask', name: 'Ask' },
    { id: 'accept-edits', name: 'Accept edits' },
    { id: 'read-only', name: 'Read only' },
    { id: 'plan', name: 'Plan' },
]

const opened = (sessionId: string) => ({
    sessionId,
    modes: { currentModeId: 'ask', availableModes: MODES },
    configOptions: [
        {
            id: 'model',
            name: 'Model',
            type: 'select',
            currentValue: 'llama3.2',
            options: [{ value: 'llama3.2', name: 'llama3.2' }],
        },
    ],
})

// The handshake a real engine sends, as recorded in contracts/transcripts, so the app
// offers in the pictures what it offers for real.
const recorded = transcript.find(entry => entry.dir === 'agent')!.frame.result!
const engine = JSON.parse(lock) as { version: string }
const INIT = { ...recorded, agentInfo: { ...recorded.agentInfo, version: engine.version } }

export function scriptEngine(end: MemoryEnd): void {
    const send = (frame: Frame) => end.send(JSON.stringify({ jsonrpc: '2.0', ...frame }))
    const update = (sessionId: string, u: Frame) =>
        send({ method: 'session/update', params: { sessionId, update: u } })

    /** A turn that stops where the app asks: the edit waits, and is never answered. */
    const ask = (sessionId: string) => {
        update(sessionId, { sessionUpdate: 'agent_message_chunk', content: text(c.ASK_SAID) })
        const call = {
            toolCallId: 'ask',
            kind: 'edit',
            status: 'pending',
            content: [diff(c.SUMMARY, c.PAINTING)],
            locations: [{ path: 'summary.md' }],
            rawInput: { path: 'summary.md' },
        }
        update(sessionId, { sessionUpdate: 'tool_call', title: 'Edit summary.md', ...call })
        send({
            id: 'permission',
            method: 'session/request_permission',
            params: {
                sessionId,
                toolCall: { title: 'Write summary.md', ...call },
                options: [
                    { optionId: 'allow_once', name: 'Allow once', kind: 'allow_once' },
                    { optionId: 'reject_once', name: 'Reject', kind: 'reject_once' },
                ],
            },
        })
    }

    end.onLine(line => {
        const { id, method, params } = JSON.parse(line) as {
            id?: number
            method?: string
            params?: { sessionId: string }
        }
        const reply = (result: unknown) => send({ id, result })
        const session = params?.sessionId ?? 'new'
        if (method === 'initialize') reply(INIT)
        else if (method === 'session/list')
            reply({
                sessions: c.CHATS.map(chat => ({
                    sessionId: chat.sessionId,
                    cwd: chat.cwd,
                    title: chat.title,
                    updatedAt: new Date(Date.now() - chat.age * 3_600_000).toISOString(),
                })),
            })
        else if (method === 'session/load') {
            if (session === 'tidy') for (const frame of HISTORY) update(session, frame)
            reply(opened(session))
        } else if (method === 'session/new') reply(opened('new'))
        else if (method === 'session/prompt') ask(session)
        else if (id !== undefined && method) reply({})
    })
}
