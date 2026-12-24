import { describe, expect, it } from 'vitest'
import type { AcpEvent, PermissionRequest, TeamMessage, Worker } from '../../src'
import { RpcError } from '../../src'
import { loadTranscript, replay, TRANSCRIPTS_DIR } from './harness'

const run = (name: string) => {
    const permissions: PermissionRequest[] = []
    const result = replay(loadTranscript(`${TRANSCRIPTS_DIR}/${name}`), 3000, r =>
        permissions.push(r)
    )
    return result.then(r => ({ ...r, permissions }))
}

const teamUpdates = (events: AcpEvent[]) =>
    events.flatMap(e =>
        e.type === 'session_update' &&
        e.update.sessionUpdate === 'session_info_update' &&
        e.update.team
            ? [e.update.team]
            : []
    )
const workerUpdates = (events: AcpEvent[]): Worker[] =>
    teamUpdates(events).flatMap(t => ('worker' in t ? [t.worker] : []))
const messageUpdates = (events: AcpEvent[]): TeamMessage[] =>
    teamUpdates(events).flatMap(t => ('message' in t ? [t.message] : []))
const rpcError = (value: unknown) => {
    expect(value).toBeInstanceOf(RpcError)
    return value as RpcError
}

describe('r8_team_list (real engine output)', () => {
    it('advertises team version 2 with its limits', async () => {
        const { outcomes } = await run('r8_team_list.json')
        expect(outcomes[0]?.value).toMatchObject({
            capabilities: {
                saya: {
                    team: { version: 2, maxBackground: 3, maxMessages: 32, maxMessageBytes: 2048 },
                },
            },
        })
    })

    it('lists both workers with profile, provider, model, kind and write flag', async () => {
        const { outcomes } = await run('r8_team_list.json')
        const first = outcomes.find(o => o.method === '_saya/team/list')?.value as Worker[]
        expect(first).toHaveLength(2)
        expect(first[0]).toMatchObject({
            label: 'worker one',
            profile: 'wone',
            provider: 'openai_compatible',
            model: 'worker-model',
            agentType: 'general',
            allowWrite: true,
            background: true,
            status: 'running',
            skills: [],
            files: [],
            hasChanges: false,
            elapsedMs: 0,
        })
        expect(first[1]).toMatchObject({ profile: 'wtwo', agentType: 'explore', allowWrite: false })
        // `step: null` and `tokens: null` mean "none yet": the fields stay absent.
        expect(first[0]).not.toHaveProperty('step')
        expect(first[0]).not.toHaveProperty('tokens')
    })

    it('lists the finished worker with its files after the writer is done', async () => {
        const { outcomes } = await run('r8_team_list.json')
        const lists = outcomes.filter(o => o.method === '_saya/team/list')
        const after = lists[1]?.value as Worker[]
        expect(after.map(w => [w.label, w.status])).toEqual([
            ['worker one', 'done'],
            ['worker two', 'done'],
        ])
        expect(after[0]).toMatchObject({
            files: ['made.txt'],
            hasChanges: true,
            step: 'write made.txt',
        })
    })

    it('parses every live worker update, ending on done', async () => {
        const { events } = await run('r8_team_list.json')
        const statuses = workerUpdates(events).map(w => [w.label, w.status])
        expect(statuses[0]).toEqual(['worker one', 'running'])
        expect(statuses).toContainEqual(['worker one', 'waiting_approval'])
        expect(statuses.at(-1)).toEqual(['worker one', 'done'])
    })

    it("names the worker on the worker's permission request", async () => {
        const { permissions } = await run('r8_team_list.json')
        expect(permissions).toHaveLength(1)
        expect(permissions[0]?.worker).toMatchObject({ label: 'worker one' })
        expect(permissions[0]?.worker?.id).toMatch(/\S/)
    })
})

describe('r8_team_messages (real engine output)', () => {
    it('reads the messages newest last with from and to', async () => {
        const { outcomes } = await run('r8_team_messages.json')
        const read = outcomes.find(o => o.method === '_saya/team/messages')?.value as TeamMessage[]
        expect(read.map(m => [m.id, m.text])).toEqual([
            ['m1', 'start with the schema'],
            ['m2', 'api is ready'],
            ['m3', 'schema done'],
            ['m4', 'also write tests'],
        ])
        expect(read.map(m => m.from === 'lead' || m.from === 'user')).toEqual([
            true,
            false,
            false,
            true,
        ])
        expect(read[2]?.to).toBe('lead')
        expect(read[1]?.to).toBe(read[3]?.to)
        expect(read[0]?.to).toBe(read[1]?.from)
    })

    it('parses each live message update, in order', async () => {
        const { events } = await run('r8_team_messages.json')
        expect(messageUpdates(events).map(m => m.id)).toEqual(['m1', 'm2', 'm3', 'm4'])
    })

    it('queues a user message and refuses one to a finished worker with its sentence', async () => {
        const { outcomes } = await run('r8_team_messages.json')
        const sends = outcomes.filter(o => o.method === '_saya/team/send')
        expect(sends[0]).toMatchObject({ ok: true, value: true })
        expect(sends[1]?.ok).toBe(false)
        const err = rpcError(sends[1]?.value)
        expect(err.code).toBe(-32002)
        expect(err.detail).toBe('helper-1 has finished, so it cannot read a message')
    })
})

describe('r8_team_control (real engine output)', () => {
    it('returns the status now after pause (paused comes later as an update), resume and cancel', async () => {
        const { outcomes } = await run('r8_team_control.json')
        const controls = outcomes.filter(o => o.method === '_saya/team/control')
        expect(controls.slice(0, 3).map(o => o.value)).toEqual(['running', 'running', 'cancelled'])
    })

    it('refuses control of a finished worker as -32002 with the sentence', async () => {
        const { outcomes } = await run('r8_team_control.json')
        const last = outcomes.filter(o => o.method === '_saya/team/control').at(-1)
        const err = rpcError(last?.value)
        expect([err.code, err.detail]).toEqual([-32002, 'helper-1 has finished'])
    })

    it('lists the cancelled worker afterwards', async () => {
        const { outcomes } = await run('r8_team_control.json')
        const list = outcomes.find(o => o.method === '_saya/team/list')?.value as Worker[]
        expect(list.map(w => w.status)).toEqual(['cancelled'])
    })

    it('ends its live updates on cancelled', async () => {
        const { events } = await run('r8_team_control.json')
        expect(workerUpdates(events).at(-1)?.status).toBe('cancelled')
    })
})

describe('r8_team_review_apply (real engine output)', () => {
    it('reviews the files and the diff', async () => {
        const { outcomes } = await run('r8_team_review_apply.json')
        expect(outcomes.find(o => o.method === '_saya/team/review')?.value).toEqual({
            files: [{ path: 'made.txt', added: 1, removed: 0 }],
            diff: '--- a/made.txt\n+++ b/made.txt\n@@ -0,0 +1,1 @@\n+from the worker\n',
            truncated: false,
        })
    })

    it('declined apply is a -32002 error, the second apply succeeds', async () => {
        const { outcomes } = await run('r8_team_review_apply.json')
        const applies = outcomes.filter(o => o.method === '_saya/team/apply')
        const err = rpcError(applies[0]?.value)
        expect([err.code, err.detail]).toEqual([
            -32002,
            'applying the changes was declined, so nothing was applied',
        ])
        expect(applies[1]).toMatchObject({
            ok: true,
            value: { applied: true, files: ['made.txt'] },
        })
    })

    it('asks first for each apply, naming the worker and showing the diff', async () => {
        const { permissions } = await run('r8_team_review_apply.json')
        // one write request by the worker, then one per apply
        expect(permissions).toHaveLength(3)
        for (const p of permissions) expect(p.worker?.label).toBe('look around')
        expect(permissions[1]?.toolCall.title).toBe('Apply 1 file from look around: made.txt')
    })
})
