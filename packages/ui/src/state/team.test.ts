import type { ChildSessionNotice, Worker } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { withChild, type ChildMap } from './children'
import { elapsedOf, routeOf, waitingParents, withStatus, withWorker, workersOf } from './team'

const notice = (over: Partial<ChildSessionNotice> = {}): ChildSessionNotice => ({
    parentSessionId: 'p',
    childSessionId: 'c1',
    title: 'backend',
    status: 'running',
    background: true,
    profile: 'fast',
    provider: 'openai',
    model: 'gpt-x-mini',
    skills: ['review'],
    allowWrite: true,
    ...over,
})

const worker = (over: Partial<Worker> = {}): Worker => ({
    id: 'c1',
    label: 'backend',
    skills: ['review'],
    allowWrite: true,
    background: true,
    status: 'running',
    files: [],
    ...over,
})

describe('workers in the child map', () => {
    it('keeps how a worker was composed from its announcement', () => {
        const map = withChild({}, notice(), 1000)
        expect(map['c1']).toMatchObject({
            background: true,
            profile: 'fast',
            provider: 'openai',
            model: 'gpt-x-mini',
            skills: ['review'],
            allowWrite: true,
            startedAt: 1000,
        })
    })

    it('uses the announced label as the card name', () => {
        expect(withChild({}, notice({ label: 'api', title: 'long title' }), 1)['c1']?.label).toBe(
            'api'
        )
    })

    it('folds a live worker in without losing what the announcement said', () => {
        const first = withChild({}, notice(), 1000)
        const next = withWorker(
            first,
            'p',
            worker({
                status: 'waiting_approval',
                step: 'Editing a.ts',
                files: ['a.ts'],
                elapsedMs: 5000,
            }),
            2000
        )
        expect(next['c1']).toMatchObject({
            parentId: 'p',
            status: 'waiting_approval',
            step: 'Editing a.ts',
            files: ['a.ts'],
            elapsedMs: 5000,
            updatedAt: 2000,
            startedAt: 1000,
            profile: 'fast',
        })
    })

    it('creates a worker the announcement never described', () => {
        const next = withWorker({}, 'p', worker({ profile: 'fast' }), 500)
        expect(next['c1']).toMatchObject({
            id: 'c1',
            parentId: 'p',
            title: 'backend',
            startedAt: 500,
        })
    })

    it('does not move a worker to another parent', () => {
        const first = withChild({}, notice(), 1)
        expect(withWorker(first, 'other', worker(), 2)['c1']?.parentId).toBe('p')
    })

    it('lists only the background workers of one chat, in the order they appeared', () => {
        let map: ChildMap = withChild({}, notice(), 1)
        map = withChild(map, notice({ childSessionId: 'c2', title: 'docs' }), 2)
        map = withChild(map, notice({ childSessionId: 'c3', background: false }), 3)
        map = withChild(map, notice({ childSessionId: 'c4', parentSessionId: 'q' }), 4)
        expect(workersOf(map, 'p').map(w => w.id)).toEqual(['c1', 'c2'])
    })
})

describe('elapsed time', () => {
    it('counts a running worker from when it was first seen', () => {
        const map = withChild({}, notice(), 1000)
        expect(elapsedOf(map['c1']!, 4000)).toBe(3000)
    })

    it('stops at the moment a worker finished', () => {
        const done = withChild(withChild({}, notice(), 1000), notice({ status: 'done' }), 3000)
        expect(elapsedOf(done['c1']!, 99_000)).toBe(2000)
    })

    it('adds the time since the engine reported to the engine figure while running', () => {
        const map = withWorker({}, 'p', worker({ elapsedMs: 5000 }), 1000)
        expect(elapsedOf(map['c1']!, 3500)).toBe(7500)
    })

    it('holds the engine figure while paused or finished', () => {
        const paused = withWorker({}, 'p', worker({ elapsedMs: 5000, status: 'paused' }), 1000)
        expect(elapsedOf(paused['c1']!, 9000)).toBe(5000)
    })
})

describe('where a worker approval is shown', () => {
    const map = withChild({}, notice(), 1)

    it('waits on the chat that owns the worker', () => {
        const waiting = withWorker(map, 'p', worker({ status: 'waiting_approval' }), 2)
        expect([...waitingParents(waiting)]).toEqual(['p'])
        expect(waitingParents(map).size).toBe(0)
    })

    it('routes a worker request to the lead chat, whichever id it carries', () => {
        expect(routeOf({ sessionId: 'c1', worker: { id: 'c1', label: 'x' } }, map)).toBe('p')
        expect(routeOf({ sessionId: 'p', worker: { id: 'c1', label: 'x' } }, map)).toBe('p')
    })

    it('leaves every other request where it is', () => {
        expect(routeOf({ sessionId: 'c1' }, map)).toBe('c1')
        expect(routeOf({ sessionId: 's9', worker: { id: 'zz', label: '' } }, map)).toBe('s9')
    })
})

describe('worker updates by seq', () => {
    const seen = (seq?: number, over: Partial<Worker> = {}) =>
        withWorker({}, 'p', worker({ ...(seq === undefined ? {} : { seq }), ...over }), 1)

    it('ignores an update whose seq is lower than the last applied', () => {
        const map = seen(5, { step: 'new' })
        expect(withWorker(map, 'p', worker({ seq: 4, step: 'old', status: 'paused' }), 2)).toBe(map)
    })

    it('applies an update with an equal or higher seq', () => {
        const map = seen(5)
        expect(withWorker(map, 'p', worker({ seq: 5, step: 'same' }), 2)['c1']?.step).toBe('same')
        expect(withWorker(map, 'p', worker({ seq: 6, status: 'paused' }), 2)['c1']).toMatchObject({
            status: 'paused',
            seq: 6,
        })
    })

    it("keeps today's behaviour without a seq, on either side", () => {
        const map = seen(5)
        expect(withWorker(map, 'p', worker({ status: 'paused' }), 2)['c1']?.status).toBe('paused')
        const bare = seen()
        expect(withWorker(bare, 'p', worker({ seq: 1, status: 'paused' }), 2)['c1']?.seq).toBe(1)
    })

    it('changes only the status when a control result is folded in', () => {
        const map = seen(5, { step: 'Reading', tokens: { input: 5, output: 1 } })
        const next = withStatus(map, 'c1', 'paused', 9)
        expect(next['c1']).toMatchObject({
            status: 'paused',
            seq: 5,
            step: 'Reading',
            updatedAt: 9,
        })
        expect(next['c1']?.tokens).toEqual({ input: 5, output: 1 })
        expect(withStatus(map, 'zz', 'paused', 9)).toBe(map)
    })
})

describe('worker tokens', () => {
    it('keeps the tokens a worker reported and drops them when it reports none', () => {
        const map = withWorker({}, 'p', worker({ tokens: { input: 12_300, output: 1100 } }), 1)
        expect(map['c1']?.tokens).toEqual({ input: 12_300, output: 1100 })
        expect(withWorker(map, 'p', worker(), 2)['c1']?.tokens).toBeUndefined()
    })
})
