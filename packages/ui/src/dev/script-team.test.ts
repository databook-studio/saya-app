import {
    AcpClient,
    createMemoryPair,
    type AcpEvent,
    type PermissionRequest,
    type Worker,
} from '@saya/acp-client'
import { describe, expect, it, vi } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

async function setup(team?: 1 | 2) {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, ...(team ? { team } : {}) })
    const permissions: PermissionRequest[] = []
    const client = new AcpClient({
        transport: pair.client,
        handlers: {
            requestPermission: request => {
                permissions.push(request)
                return { outcome: 'selected', optionId: request.options[0]!.optionId }
            },
        },
    })
    const events: AcpEvent[] = []
    client.onEvent(e => events.push(e))
    const init = await client.initialize()
    const opened = await client.newSession({ cwd: '/work/notes' })
    return { client, init, opened, events, permissions }
}

const start = (s: Awaited<ReturnType<typeof setup>>) =>
    s.client.prompt(s.opened.sessionId, [{ type: 'text', text: 'Start a team of workers.' }])

describe('ScriptedAgent: a team (?demo=team)', () => {
    it('advertises a team only when asked to', async () => {
        expect((await setup()).init.capabilities.saya.team).toBeUndefined()
        expect((await setup(1)).init.capabilities.saya.team?.version).toBe(1)
        expect((await setup(2)).init.capabilities.saya.team).toMatchObject({
            version: 2,
            maxMessageBytes: 2048,
        })
    })

    it('starts two background workers composed on different models', async () => {
        const s = await setup(1)
        await start(s)
        const notices = s.events.flatMap(e =>
            e.type === 'notification' && e.method === '_saya/childSession'
                ? [e.params as Record<string, unknown>]
                : []
        )
        const first = notices.filter(n => n.status === 'running')
        expect(first.map(n => n.label)).toEqual(['backend', 'docs'])
        expect(first[0]).toMatchObject({
            background: true,
            allowWrite: true,
            provider: 'openai',
            model: 'gpt-x-mini',
        })
        expect(first[1]).toMatchObject({ background: true, allowWrite: false })
    })

    it('asks the person about a worker edit and says which worker asks', async () => {
        const s = await setup(1)
        await start(s)
        expect(s.permissions).toHaveLength(1)
        expect(s.permissions[0]?.worker).toEqual({ id: expect.any(String), label: 'backend' })
    })

    it('lists the workers, accepts a message and controls them (version 2)', async () => {
        const s = await setup(2)
        await start(s)
        const id = s.opened.sessionId
        const workers = await s.client.saya.team.list(id)
        expect(workers.map(w => w.label)).toEqual(['backend', 'docs'])
        const backend = workers.find(w => w.label === 'backend') as Worker
        expect(backend.status).toBe('running')
        expect(await s.client.saya.team.send(id, backend.id, 'use the v2 api')).toBe(true)
        const messages = await s.client.saya.team.messages(id)
        expect(messages.at(-1)).toMatchObject({ from: 'user', to: backend.id })
        expect(await s.client.saya.team.control(id, backend.id, 'pause')).toBe('running')
        expect(await s.client.saya.team.control(id, backend.id, 'cancel')).toBe('cancelled')
        await expect(s.client.saya.team.send(id, backend.id, 'again')).rejects.toThrow(/finished/)
    })

    it('reports live worker changes as session_info_update', async () => {
        const s = await setup(2)
        await start(s)
        const live = s.events.flatMap(e =>
            e.type === 'session_update' &&
            e.update.sessionUpdate === 'session_info_update' &&
            e.update.team &&
            'worker' in e.update.team
                ? [e.update.team.worker.status]
                : []
        )
        expect(live).toContain('waiting_approval')
        expect(live).toContain('done')
    })

    it('numbers every worker update and announces paused after the control result', async () => {
        const s = await setup(2)
        await start(s)
        const id = s.opened.sessionId
        const backend = (await s.client.saya.team.list(id)).find(w => w.label === 'backend')!
        const seen = () =>
            s.events.flatMap(e =>
                e.type === 'session_update' &&
                e.update.sessionUpdate === 'session_info_update' &&
                e.update.team &&
                'worker' in e.update.team &&
                e.update.team.worker.id === backend.id
                    ? [e.update.team.worker]
                    : []
            )
        const before = seen()
        expect(before.every(w => typeof w.seq === 'number')).toBe(true)
        expect(before.map(w => w.seq)).toEqual([...before.map(w => w.seq!)].sort((a, b) => a - b))
        expect(await s.client.saya.team.control(id, backend.id, 'pause')).toBe('running')
        await vi.waitFor(() => expect(seen().at(-1)?.status).toBe('paused'))
        expect(seen().at(-1)!.seq!).toBeGreaterThan(before.at(-1)!.seq!)
        expect(seen().at(-1)?.tokens).toEqual({
            input: expect.any(Number),
            output: expect.any(Number),
        })
    })
})
