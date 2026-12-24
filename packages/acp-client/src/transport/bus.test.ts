import { describe, expect, it, vi } from 'vitest'
import { LimitError } from '../protocol/errors'
import { TransportBus } from './bus'

describe('TransportBus', () => {
    it('holds lines until the first subscriber, then delivers them in order', () => {
        const bus = new TransportBus()
        bus.emitLine('a')
        bus.emitLine('b')
        const seen: string[] = []
        bus.onLine(line => seen.push(line))
        bus.emitLine('c')
        expect(seen).toEqual(['a', 'b', 'c'])
    })

    it('closes with a limit error when too many lines are held', () => {
        const bus = new TransportBus()
        const onClose = vi.fn()
        bus.onClose(onClose)
        for (let i = 0; i < 1100; i += 1) bus.emitLine('x')
        expect(onClose).toHaveBeenCalledTimes(1)
        expect(onClose.mock.calls[0]?.[0]).toBeInstanceOf(LimitError)
    })

    it('fires close once, and replays it to late subscribers', () => {
        const bus = new TransportBus()
        const first = vi.fn()
        bus.onClose(first)
        bus.emitClose()
        bus.emitClose(new Error('again'))
        expect(first).toHaveBeenCalledTimes(1)
        const late = vi.fn()
        bus.onClose(late)
        expect(late).toHaveBeenCalledWith(undefined)
        bus.emitLine('ignored')
    })

    it('stops delivering after unsubscribe', () => {
        const bus = new TransportBus()
        const seen: string[] = []
        const off = bus.onLine(line => seen.push(line))
        bus.emitLine('a')
        off()
        bus.onLine(() => undefined)
        bus.emitLine('b')
        expect(seen).toEqual(['a'])
        const closeOff = bus.onClose(() => seen.push('closed'))
        closeOff()
        bus.emitClose()
        expect(seen).toEqual(['a'])
    })
})
