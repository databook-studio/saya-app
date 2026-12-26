import type { McpTestResult } from '@saya/acp-client'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TestWaiting } from './TestWaiting'
import type { McpConfig } from './types'
import { useServerTest } from './useServerTest'

const REQUEST = { planId: 'p', name: 'files' }

describe('waiting for the test of a server', () => {
    it('says that a first start can take a while, how long at most, and offers Cancel', async () => {
        const onCancel = vi.fn()
        const { rerender } = render(<TestWaiting kind="program" seconds={60} onCancel={onCancel} />)
        expect(screen.getByRole('status')).toHaveTextContent(
            'The first start can take a minute, because it may download something. The test ends after a minute at most.'
        )
        await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
        expect(onCancel).toHaveBeenCalled()
        rerender(<TestWaiting kind="web" seconds={undefined} onCancel={onCancel} />)
        expect(screen.getByRole('status')).toHaveTextContent(/^Asking the server\.$/)
    })

    it('has no limit of its own, and drops an answer that comes after Cancel', async () => {
        vi.useFakeTimers()
        try {
            let answer: (found: McpTestResult) => void = () => undefined
            const test = vi.fn(
                (_request: object, _signal?: AbortSignal) =>
                    new Promise<McpTestResult>(done => (answer = done))
            )
            const { result } = renderHook(() => useServerTest({ test } as unknown as McpConfig))
            let found: Promise<McpTestResult | undefined> = Promise.resolve(undefined)
            act(() => void (found = result.current.run(REQUEST)))
            await act(() => vi.advanceTimersByTimeAsync(10 * 60_000))
            expect(result.current.running).toBe(true)
            act(() => result.current.cancel())
            expect(test.mock.calls[0]![1]!.aborted).toBe(true)
            await act(async () => answer({ ok: true, tools: [], dropped: [] }))
            expect(await found).toBeUndefined()
            expect(result.current.running).toBe(false)
        } finally {
            vi.useRealTimers()
        }
    })
})
