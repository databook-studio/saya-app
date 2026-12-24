import {
    AcpClient,
    createMemoryPair,
    type AcpEvent,
    type PermissionRequest,
} from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

type Setup = Awaited<ReturnType<typeof setup>>

async function setup(options: { choose?: string; answer?: string } = {}) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0 })
    const permissions: PermissionRequest[] = []
    const questions: string[] = []
    const client = new AcpClient({
        transport: pair.client,
        handlers: {
            requestPermission: request => {
                permissions.push(request)
                const wanted = options.choose
                const pick = request.options.find(o => o.optionId === wanted) ?? request.options[0]!
                return { outcome: 'selected', optionId: pick.optionId }
            },
            askUser: request => {
                questions.push(request.question)
                return { answer: options.answer ?? request.options[0]?.label ?? 'ok' }
            },
        },
    })
    const events: AcpEvent[] = []
    client.onEvent(e => events.push(e))
    const init = await client.initialize()
    const opened = await client.newSession({ cwd: '/work/notes' })
    return { client, init, opened, events, permissions, questions }
}

type Loose = Record<string, unknown>
const updates = (s: Setup, kind: string): Loose[] =>
    s.events.flatMap(e =>
        e.type === 'session_update' && e.update.sessionUpdate === kind
            ? [e.update as unknown as Loose]
            : []
    )

const say = (s: Setup, text: string, sessionId = s.opened.sessionId) =>
    s.client.prompt(sessionId, [{ type: 'text', text }])

describe('ScriptedAgent: what the playground can demo', () => {
    it('advertises the question, history, helper and job extensions', async () => {
        const { init } = await setup()
        expect(init.capabilities.saya).toMatchObject({
            askUser: expect.any(Object),
            forkSession: expect.any(Object),
            rewind: { scopes: ['conversation', 'files', 'both'] },
            childSessions: expect.any(Object),
            jobs: expect.any(Object),
        })
    })

    it('asks a question card and settles the call with the answer', async () => {
        const s = await setup({ answer: 'March' })
        const result = await say(s, 'Ask me which month to use')
        expect(result.stopReason).toBe('end_turn')
        expect(s.questions).toHaveLength(1)
        const call = updates(s, 'tool_call').find(u => u.title === 'ask_user')
        expect(call).toBeDefined()
        const settled = updates(s, 'tool_call_update').find(u => u.toolCallId === call?.toolCallId)
        expect(settled).toMatchObject({ status: 'completed' })
    })

    it('puts a plan to the person for approval and leaves plan mode when approved', async () => {
        const s = await setup({ choose: 'approve_plan' })
        await say(s, 'Draft a plan for the launch')
        expect(s.permissions).toHaveLength(1)
        expect(s.permissions[0]?.toolCall.kind).toBe('switch_mode')
        expect(s.permissions[0]?.options.map(o => o.optionId)).toEqual([
            'approve_plan',
            'keep_planning',
        ])
        expect(updates(s, 'current_mode_update').map(u => u.currentModeId)).toContain('ask')
    })

    it('keeps planning when the plan is not approved', async () => {
        const s = await setup({ choose: 'keep_planning' })
        await say(s, 'Draft a plan for the launch')
        expect(updates(s, 'current_mode_update').map(u => u.currentModeId)).not.toContain('ask')
    })

    it('names every answered turn so a message can be forked or rewound', async () => {
        const s = await setup()
        const first = await say(s, '/help')
        const second = await say(s, '/help')
        expect([first.messageId, second.messageId]).toEqual(['msg-1', 'msg-2'])
    })

    it('forks a chat at a message into a new chat that holds only the turns up to it', async () => {
        const s = await setup()
        await say(s, '/help')
        await say(s, '/help')
        const fork = await s.client.saya.forkSession(s.opened.sessionId, 'msg-1')
        expect(fork.sessionId).not.toBe(s.opened.sessionId)
        await s.client.closeSession(fork.sessionId)
        s.events.length = 0
        await s.client.loadSession({ sessionId: fork.sessionId, cwd: '/work/notes' })
        expect(updates(s, 'user_message_chunk')).toHaveLength(1)
    })

    it('rewinds the conversation: a dry run counts, a real one drops the later turns', async () => {
        const s = await setup()
        await say(s, '/help')
        await say(s, '/help')
        const dry = await s.client.saya.rewind({
            sessionId: s.opened.sessionId,
            messageId: 'msg-1',
            scope: 'conversation',
            dryRun: true,
        })
        expect(dry).toMatchObject({ dryRun: true, turnsRemoved: 1 })
        const real = await s.client.saya.rewind({
            sessionId: s.opened.sessionId,
            messageId: 'msg-1',
            scope: 'both',
            dryRun: false,
        })
        expect(real).toMatchObject({ dryRun: false, turnsRemoved: 1 })
        await s.client.closeSession(s.opened.sessionId)
        s.events.length = 0
        await s.client.loadSession({ sessionId: s.opened.sessionId, cwd: '/work/notes' })
        expect(updates(s, 'user_message_chunk')).toHaveLength(1)
    })

    it('runs a job that can be listed, read and stopped', async () => {
        const s = await setup()
        await say(s, 'Start a job that watches the build')
        const id = s.opened.sessionId
        const jobs = await s.client.saya.jobsList(id)
        expect(jobs).toHaveLength(1)
        expect(jobs[0]).toMatchObject({ status: 'running' })
        const out = await s.client.saya.jobsOutput(jobs[0]!.id)
        expect(out.text.length).toBeGreaterThan(0)
        await expect(s.client.saya.jobsStop(jobs[0]!.id)).resolves.toMatchObject({
            status: 'killed',
        })
        expect((await s.client.saya.jobsList(id))[0]).toMatchObject({ status: 'killed' })
    })

    it('starts a helper whose own chat opens read-only under its parent', async () => {
        const s = await setup()
        await say(s, 'Use a helper to look around')
        const notices = s.events.flatMap(e =>
            e.type === 'notification' && e.method === '_saya/childSession' ? [e.params] : []
        )
        expect(notices.map(n => (n as { status: string }).status)).toEqual(['running', 'done'])
        const child = (notices[0] as { childSessionId: string }).childSessionId
        const opened = await s.client.loadSession({ sessionId: child, cwd: '/work/notes' })
        expect(opened.readOnly).toEqual({ parentSessionId: s.opened.sessionId })
    })
})
