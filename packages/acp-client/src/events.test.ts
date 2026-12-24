import { describe, expect, it, vi } from 'vitest'
import { EventQueue, matchesFilter, type AcpEvent } from './events'
import { LimitError } from './protocol/errors'

const note = (method: string): AcpEvent => ({ type: 'notification', method, params: null })

describe('EventQueue', () => {
    it('hands queued events out in order, then waits', async () => {
        const queue = new EventQueue(10, () => undefined)
        queue.push(note('a'))
        queue.push(note('b'))
        expect(await queue.next()).toEqual({ value: note('a'), done: false })
        expect(await queue.next()).toEqual({ value: note('b'), done: false })
        const waiting = queue.next()
        queue.push(note('c'))
        expect(await waiting).toEqual({ value: note('c'), done: false })
    })

    it('ends cleanly after the queue drains', async () => {
        const done = vi.fn()
        const queue = new EventQueue(10, done)
        queue.push(note('a'))
        queue.end()
        queue.end()
        expect(done).toHaveBeenCalledTimes(1)
        queue.push(note('ignored'))
        expect((await queue.next()).done).toBe(false)
        expect((await queue.next()).done).toBe(true)
    })

    it('ends a waiting reader', async () => {
        const queue = new EventQueue(10, () => undefined)
        const waiting = queue.next()
        queue.end()
        expect((await waiting).done).toBe(true)
    })

    it('ends with a LimitError when the consumer falls too far behind, after draining', async () => {
        const queue = new EventQueue(2, () => undefined)
        queue.push(note('1'))
        queue.push(note('2'))
        queue.push(note('3'))
        expect((await queue.next()).done).toBe(false)
        expect((await queue.next()).done).toBe(false)
        await expect(queue.next()).rejects.toBeInstanceOf(LimitError)
        expect((await queue.next()).done).toBe(true)
    })

    it('rejects a waiting reader when it ends with an error', async () => {
        const queue = new EventQueue(2, () => undefined)
        const waiting = queue.next()
        queue.end(new Error('boom'))
        await expect(waiting).rejects.toThrow('boom')
    })

    it('return() stops the stream and releases the subscription', async () => {
        const done = vi.fn()
        const queue = new EventQueue(2, done)
        queue.push(note('a'))
        expect(await queue.return()).toEqual({ value: undefined, done: true })
        expect(done).toHaveBeenCalledTimes(1)
        expect((await queue.next()).done).toBe(true)
    })

    it('is its own async iterator', async () => {
        const queue = new EventQueue(5, () => undefined)
        queue.push(note('a'))
        queue.end()
        const seen: string[] = []
        for await (const event of queue) if (event.type === 'notification') seen.push(event.method)
        expect(seen).toEqual(['a'])
    })
})

describe('matchesFilter', () => {
    const update: AcpEvent = {
        type: 'session_update',
        sessionId: 's1',
        update: { sessionUpdate: 'usage_update', used: 1, size: 2 },
    }
    it('passes everything without a filter and only the session with one', () => {
        expect(matchesFilter(update, {})).toBe(true)
        expect(matchesFilter(update, { sessionId: 's1' })).toBe(true)
        expect(matchesFilter(update, { sessionId: 's2' })).toBe(false)
        expect(matchesFilter(note('x'), { sessionId: 's1' })).toBe(false)
        expect(matchesFilter(note('x'), {})).toBe(true)
    })
})
