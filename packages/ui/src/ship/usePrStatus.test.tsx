import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { notifyShipped } from './events'
import type { PrStatus } from './types'
import { usePrStatus } from './usePrStatus'

const OPEN: PrStatus = { state: 'OPEN', url: 'https://github.com/o/r/pull/1', checks: 'passing' }
let focused = true
const prStatus = vi.fn<(cwd: string) => Promise<PrStatus | null>>()
const ship = { prStatus }

const settle = () => act(() => vi.advanceTimersByTimeAsync(0))
const later = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms))

beforeEach(() => {
    vi.useFakeTimers()
    focused = true
    prStatus.mockReset().mockResolvedValue(OPEN)
    vi.spyOn(document, 'hasFocus').mockImplementation(() => focused)
})
afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
})

describe('usePrStatus', () => {
    it('reads the pull request of the folder once when the window is focused', async () => {
        const { result } = renderHook(() => usePrStatus(ship, '/w', true))
        await settle()
        expect(prStatus).toHaveBeenCalledExactlyOnceWith('/w')
        expect(result.current).toEqual(OPEN)
    })

    it('asks nothing while the window is not focused, then reads when it is', async () => {
        focused = false
        const { result } = renderHook(() => usePrStatus(ship, '/w', true))
        await later(120_000)
        expect(prStatus).not.toHaveBeenCalled()
        focused = true
        act(() => void window.dispatchEvent(new Event('focus')))
        await settle()
        expect(prStatus).toHaveBeenCalledTimes(1)
        expect(result.current).toEqual(OPEN)
    })

    it('polls at most once a minute, and only while focused', async () => {
        renderHook(() => usePrStatus(ship, '/w', true))
        await settle()
        await later(59_000)
        expect(prStatus).toHaveBeenCalledTimes(1)
        await later(1_000)
        expect(prStatus).toHaveBeenCalledTimes(2)
        focused = false
        await later(180_000)
        expect(prStatus).toHaveBeenCalledTimes(2)
    })

    it('does not read again on a quick return to the window', async () => {
        renderHook(() => usePrStatus(ship, '/w', true))
        await settle()
        for (let i = 0; i < 3; i++) act(() => void window.dispatchEvent(new Event('focus')))
        await settle()
        expect(prStatus).toHaveBeenCalledTimes(1)
        await later(61_000)
        act(() => void window.dispatchEvent(new Event('focus')))
        await settle()
        expect(prStatus.mock.calls.length).toBeGreaterThanOrEqual(2)
    })

    it('never reads for a chat that is not in view, or without a host or folder', async () => {
        const hidden = renderHook(() => usePrStatus(ship, '/w', false))
        const bare = renderHook(() => usePrStatus(undefined, '/w', true))
        const none = renderHook(() => usePrStatus(ship, '', true))
        await later(130_000)
        expect(prStatus).not.toHaveBeenCalled()
        expect([hidden, bare, none].map(h => h.result.current)).toEqual([null, null, null])
    })

    it('reads the new folder at once and shows nothing of the old one meanwhile', async () => {
        const { result, rerender } = renderHook(({ f }) => usePrStatus(ship, f, true), {
            initialProps: { f: '/a' },
        })
        await settle()
        prStatus.mockImplementation(() => new Promise(() => undefined))
        rerender({ f: '/b' })
        expect(result.current).toBeNull()
        await settle()
        expect(prStatus).toHaveBeenLastCalledWith('/b')
    })

    it('shows no chip when the read fails or there is no pull request', async () => {
        prStatus.mockRejectedValueOnce(new Error('x'))
        const { result } = renderHook(() => usePrStatus(ship, '/w', true))
        await settle()
        expect(result.current).toBeNull()
    })

    it('reads again right after the user pushed or opened a pull request', async () => {
        renderHook(() => usePrStatus(ship, '/w', true))
        await settle()
        act(() => notifyShipped())
        await settle()
        expect(prStatus).toHaveBeenCalledTimes(2)
    })

    it('stops when it unmounts', async () => {
        const { unmount } = renderHook(() => usePrStatus(ship, '/w', true))
        await settle()
        unmount()
        await later(300_000)
        act(() => void window.dispatchEvent(new Event('focus')))
        expect(prStatus).toHaveBeenCalledTimes(1)
    })
})
