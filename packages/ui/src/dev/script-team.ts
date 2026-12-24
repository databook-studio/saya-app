import type { Turn } from './script-details'
import type { Child, Ended } from './script-turns'
import { applyOf, refuse, reviewOf } from './script-team-review'
import type { Wire } from './script-wire'

/** The scripted engine's `initialize` answer with a team advertised at a version. */
export const withTeam = (
    init: { agentCapabilities: { _meta: { saya: object } } },
    version: 1 | 2
): unknown => ({
    ...init,
    agentCapabilities: {
        ...init.agentCapabilities,
        _meta: {
            saya: {
                ...init.agentCapabilities._meta.saya,
                team:
                    version === 1
                        ? { version, maxBackground: 3 }
                        : { version, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 },
            },
        },
    },
})

interface Member {
    id: string
    label: string
    profile: string
    provider: string
    model: string
    agentType: string
    skills: string[]
    allowWrite: boolean
    background: true
    status: string
    step: string | null
    files: string[]
    seq: number
    tokens: { input: number; output: number }
    startedAt: number
    endedAt?: number
    applied?: boolean
}

const SPECS = [
    {
        id: 'worker-backend',
        label: 'backend',
        profile: 'fast',
        provider: 'openai',
        model: 'gpt-x-mini',
        skills: ['review'],
        allowWrite: true,
    },
    {
        id: 'worker-docs',
        label: 'docs',
        profile: 'planner',
        provider: 'anthropic',
        model: 'claude-x',
        skills: [],
        allowWrite: false,
    },
]

const FINISHED = ['done', 'failed', 'cancelled']
const LIMIT = 2048
const PAUSE_MS = 150

/**
 * A team for the scripted engine (`?demo=team`): two background workers composed on different
 * models, an approval a worker asks for, and, at version 2, the list, messages, send and control
 * methods with live updates. It decides nothing beyond following the script.
 */
export class TeamScript {
    private readonly members = new Map<string, Member[]>()
    private readonly messages = new Map<string, object[]>()
    private seq = 0

    constructor(
        private readonly wire: Wire,
        private readonly version: 1 | 2,
        private readonly children: Map<string, Child>
    ) {}

    /** The lead starts both workers; one asks to edit a file; the writer keeps running. */
    async turn(sessionId: string, turn: Turn): Promise<Ended> {
        const members: Member[] = SPECS.map(spec => ({
            ...spec,
            agentType: 'general',
            background: true,
            status: 'running',
            step: 'Reading the notes',
            files: [],
            seq: 0,
            tokens: { input: 1200, output: 150 },
            startedAt: Date.now(),
        }))
        this.members.set(sessionId, members)
        const [backend, docs] = members as [Member, Member]
        for (const m of members) {
            this.children.set(m.id, {
                parent: sessionId,
                title: m.label,
                prompt: `Work on ${m.label}.`,
                summary: `${m.label} is working.`,
            })
            this.notice(sessionId, m, 'running')
            this.push(sessionId, m)
        }
        this.say(sessionId, 'lead', backend.id, 'Draft the launch notes and keep them short.')
        this.say(sessionId, 'lead', docs.id, 'Summarise the notes into docs/launch.md.')
        this.say(sessionId, backend.id, docs.id, 'Which heading should the ship date go under?')
        await this.wire.stream(sessionId, 'Two workers are on it. ', turn)
        docs.status = 'done'
        docs.step = null
        docs.endedAt = Date.now()
        this.notice(sessionId, docs, 'done', 'The notes are summarised in docs/launch.md.')
        this.say(sessionId, docs.id, 'lead', 'The notes are summarised in docs/launch.md.')
        this.push(sessionId, docs)
        backend.status = 'waiting_approval'
        backend.step = 'Waiting to edit notes/launch.md'
        this.push(sessionId, backend)
        const allowed = await this.askEdit(sessionId, backend, turn)
        backend.status = 'running'
        backend.step = allowed ? 'Editing notes/launch.md' : 'The edit was not approved'
        if (allowed) backend.files = ['notes/launch.md']
        this.push(sessionId, backend)
        const closing = 'The docs worker is done; the backend worker is still editing.'
        await this.wire.stream(sessionId, closing, turn)
        return { text: closing }
    }

    /** The team methods of version 2; undefined for any other method. */
    handle(method: string, params: Record<string, unknown>): unknown {
        if (this.version < 2 || !method.startsWith('_saya/team/')) return undefined
        const sessionId = params.sessionId as string
        switch (method) {
            case '_saya/team/list':
                return { workers: (this.members.get(sessionId) ?? []).map(m => this.view(m)) }
            case '_saya/team/messages':
                return { messages: this.messages.get(sessionId) ?? [] }
            case '_saya/team/send':
                return this.send(sessionId, params.workerId as string, params.text as string)
            case '_saya/team/control':
                return this.control(sessionId, params.workerId as string, params.action as string)
            case '_saya/team/review':
                return reviewOf(this.find(sessionId, params.workerId as string))
            case '_saya/team/apply':
                return this.apply(sessionId, params.workerId as string)
            default:
                return undefined
        }
    }

    private find(sessionId: string, id: string): Member {
        return (
            this.members.get(sessionId)?.find(m => m.id === id) ??
            refuse(-32002, 'There is no such worker in this chat.')
        )
    }

    private send(sessionId: string, workerId: string, text: string) {
        const member = this.find(sessionId, workerId)
        if (FINISHED.includes(member.status)) refuse(-32002, 'That worker has finished.')
        if (new TextEncoder().encode(text).length > LIMIT)
            refuse(-32602, 'A message is at most 2048 bytes.')
        this.say(sessionId, 'user', workerId, text)
        return { queued: true }
    }

    /** One message in the session's timeline, reported live at version 2. */
    private say(sessionId: string, from: string, to: string, text: string): void {
        const list = this.messages.get(sessionId) ?? []
        const message = { id: `m${list.length + 1}`, from, to, text, at: new Date().toISOString() }
        this.messages.set(sessionId, [...list, message])
        if (this.version >= 2) this.wire.update(sessionId, this.info({ message }))
    }

    private async apply(sessionId: string, workerId: string) {
        const member = this.find(sessionId, workerId)
        const result = await applyOf(this.wire, sessionId, member)
        this.push(sessionId, member)
        return result
    }

    /** Reports the status now: a pause is announced a moment later, when the worker reaches it. */
    private control(sessionId: string, workerId: string, action: string) {
        const member = this.find(sessionId, workerId)
        if (FINISHED.includes(member.status)) refuse(-32002, 'That worker has finished.')
        if (action === 'pause') setTimeout(() => this.reachPause(sessionId, member), PAUSE_MS)
        else if (action === 'resume') {
            member.status = 'running'
            this.push(sessionId, member)
        } else {
            member.status = 'cancelled'
            member.step = null
            member.endedAt = Date.now()
            this.push(sessionId, member)
        }
        return { status: member.status }
    }

    private reachPause(sessionId: string, member: Member): void {
        if (member.status !== 'running') return
        member.status = 'paused'
        this.push(sessionId, member)
    }

    private async askEdit(sessionId: string, member: Member, turn: Turn): Promise<boolean> {
        const result = (await this.wire.request(
            'session/request_permission',
            {
                sessionId,
                toolCall: {
                    toolCallId: 'w1',
                    title: 'Edit notes/launch.md',
                    kind: 'edit',
                    status: 'pending',
                },
                options: [
                    { optionId: 'allow', name: 'Allow once', kind: 'allow_once' },
                    { optionId: 'reject', name: 'Reject', kind: 'reject_once' },
                ],
                _meta: { saya: { worker: { id: member.id, label: member.label } } },
            },
            turn
        )) as { outcome?: { outcome?: string; optionId?: string } } | undefined
        return result?.outcome?.outcome === 'selected' && result.outcome.optionId === 'allow'
    }

    private view(m: Member) {
        const { startedAt, endedAt, applied: _applied, ...rest } = m
        return {
            ...rest,
            elapsedMs: (endedAt ?? Date.now()) - startedAt,
            hasChanges: m.files.length > 0 && !m.applied,
        }
    }

    private info(team: object) {
        return { sessionUpdate: 'session_info_update', _meta: { saya: { team } } }
    }

    private push(sessionId: string, m: Member): void {
        m.seq = ++this.seq
        m.tokens = { input: m.tokens.input + 310, output: m.tokens.output + 42 }
        if (this.version >= 2) this.wire.update(sessionId, this.info({ worker: this.view(m) }))
    }

    private notice(sessionId: string, m: Member, status: string, summary?: string): void {
        this.wire.send({
            method: '_saya/childSession',
            params: {
                sessionId,
                parentSessionId: sessionId,
                childSessionId: m.id,
                title: m.label,
                status,
                ...(summary ? { summary } : {}),
                background: true,
                label: m.label,
                profile: m.profile,
                provider: m.provider,
                model: m.model,
                agentType: m.agentType,
                skills: m.skills,
                allowWrite: m.allowWrite,
            },
        })
    }
}
