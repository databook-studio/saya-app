import { renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import type { ChatHost } from './types'
import { useKeepAwake } from './useKeepAwake'

const setup = (running: boolean, enabled = true, withHost = true) => {
    const keepAwake = vi.fn()
    const host = (
        withHost ? { openExternal: vi.fn(), keepAwake } : { openExternal: vi.fn() }
    ) as ChatHost
    const view = renderHook(
        (props: { running: boolean; enabled: boolean }) =>
            useKeepAwake(host, props.running, props.enabled),
        { initialProps: { running, enabled } }
    )
    return { keepAwake, ...view }
}

describe('useKeepAwake', () => {
    it('holds the Mac awake from the moment a chat runs until none does, once each way', () => {
        const { keepAwake, rerender } = setup(false)
        expect(keepAwake).not.toHaveBeenCalled()
        rerender({ running: true, enabled: true })
        rerender({ running: true, enabled: true })
        expect(keepAwake.mock.calls).toEqual([[true]])
        rerender({ running: false, enabled: true })
        expect(keepAwake.mock.calls).toEqual([[true], [false]])
    })

    it('never holds it when the setting is off, and lets go when it is turned off mid-run', () => {
        const off = setup(true, false)
        expect(off.keepAwake).not.toHaveBeenCalled()
        const live = setup(true, true)
        live.rerender({ running: true, enabled: false })
        expect(live.keepAwake.mock.calls).toEqual([[true], [false]])
    })

    it('lets go when the chat view goes away, and does nothing without a host feature', () => {
        const { keepAwake, unmount } = setup(true)
        unmount()
        expect(keepAwake.mock.calls).toEqual([[true], [false]])
        expect(() => setup(true, true, false)).not.toThrow()
    })
})
