/** A scripted engine for the pictures: the frames a real one sends, with invented content. */
import type { MemoryEnd } from '@saya/acp-client'
import transcript from '../../contracts/transcripts/c1_initialize_and_new.json'
import lock from '../../engine.lock?raw'
import type { Frame } from './frames'
import type { Scene } from './scene-types'

const MODES = [
    { id: 'ask', name: 'Ask' },
    { id: 'accept-edits', name: 'Accept edits' },
    { id: 'read-only', name: 'Read only' },
    { id: 'plan', name: 'Plan' },
]

const opened = (sessionId: string, mode: string) => ({
    sessionId,
    modes: { currentModeId: mode, availableModes: MODES },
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

// An engine that marks what a command needs, as the next one does: the app then knows that
// an approved plan is carried out by itself.
const COMMANDS = {
    sessionUpdate: 'available_commands_update',
    availableCommands: [
        { name: 'review', description: 'Review the changes', _meta: { saya: { needs: 'git' } } },
    ],
}

// The handshake a real engine sends, as recorded in contracts/transcripts, so the app
// offers in the pictures what it offers for real. The recording predates the team and what
// the next engine adds: settings for MCP servers and web search, and reminders.
const recorded = transcript.find(entry => entry.dir === 'agent')!.frame.result!
const saya = recorded.agentCapabilities!._meta.saya
const INIT = {
    ...recorded,
    agentInfo: {
        ...recorded.agentInfo,
        version: (JSON.parse(lock) as { version: string }).version,
    },
    agentCapabilities: {
        ...recorded.agentCapabilities,
        _meta: {
            saya: {
                ...saya,
                childSessions: { maxChildren: 8 },
                setup: { version: 2, webSearch: { providers: ['searxng', 'brave'], test: true } },
                mcp: {
                    maxServers: 16,
                    maxErrorChars: 500,
                    config: { version: 1, maxConfigured: 16, testSeconds: 30 },
                },
                reminders: { version: 1 },
                team: { version: 2, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 },
            },
        },
    },
}

export function scriptEngine(end: MemoryEnd, scene: Scene): void {
    const send = (frame: Frame) => end.send(JSON.stringify({ jsonrpc: '2.0', ...frame }))
    const update = (sessionId: string, u: Frame) =>
        send({ method: 'session/update', params: { sessionId, update: u } })
    const listed = [
        ...scene.chats.map(chat => ({ ...chat, cwd: scene.folder })),
        ...(scene.other?.chats.map(chat => ({ ...chat, cwd: scene.other!.folder })) ?? []),
    ]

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
                sessions: listed.map((chat, age) => ({
                    sessionId: chat.sessionId,
                    cwd: chat.cwd,
                    title: chat.title,
                    updatedAt: new Date(Date.now() - (age + 1) * 3_600_000).toISOString(),
                })),
            })
        else if (method === 'session/load') {
            if (session === 'open') for (const frame of scene.history) update(session, frame)
            update(session, COMMANDS)
            reply(opened(session, scene.mode ?? 'ask'))
            if (session === 'open')
                for (const notice of scene.notices ?? []) setTimeout(() => send(notice), 50)
        } else if (method === 'session/new') reply(opened('new', 'ask'))
        else if (method === 'session/prompt')
            scene.turn?.({
                update: frame => update(session, frame),
                permission: asked =>
                    send({
                        id: 'permission',
                        method: 'session/request_permission',
                        params: { sessionId: session, ...asked },
                    }),
            })
        else if (id !== undefined && method)
            reply(scene.handle?.(method, params ?? {}) ?? scene.answers?.[method] ?? {})
    })
}
