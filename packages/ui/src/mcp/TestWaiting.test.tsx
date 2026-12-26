import type { McpTestResult } from '@saya/acp-client'
import { act, render, renderHook, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { TestOutcome } from './TestOutcome'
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

describe('cancelling where the engine can stop the test', () => {
    const mount = () => {
        let answer: (found: McpTestResult) => void = () => undefined
        const test = vi.fn(
            (_request: object, signal: AbortSignal) =>
                new Promise<McpTestResult>((done, fail) => {
                    answer = done
                    signal.addEventListener('abort', () => fail(new Error('aborted')))
                })
        )
        let stopped: (cancelled: boolean) => void = () => undefined
        const cancelTest = vi.fn(() => new Promise<boolean>(done => (stopped = done)))
        const api = { test, cancelTest } as unknown as McpConfig
        const hook = renderHook(() => useServerTest(api))
        let found: Promise<McpTestResult | undefined> = Promise.resolve(undefined)
        act(() => void (found = hook.result.current.run(REQUEST)))
        return {
            ...hook,
            cancelTest,
            found: () => found,
            answer: (result: McpTestResult) => act(async () => answer(result)),
            stopped: () => act(async () => stopped(true)),
        }
    }

    it('asks it to, and is free for a new test once it has', async () => {
        const { result, cancelTest, found, stopped } = mount()
        act(() => result.current.cancel())
        expect(cancelTest).toHaveBeenCalledExactlyOnceWith('files')
        // Not before: a new test sent too early would be refused.
        expect(result.current.running).toBe(true)
        act(() => result.current.cancel())
        expect(cancelTest).toHaveBeenCalledTimes(1)
        await stopped()
        expect(result.current.running).toBe(false)
        expect(await found()).toBeUndefined()
    })

    it('takes an answer that says cancelled as no result', async () => {
        const { found, answer } = mount()
        await answer({ ok: false, error: 'x', cancelled: true, tools: [], dropped: [] })
        expect(await found()).toBeUndefined()
    })

    it('stops a test nobody waits for any more', () => {
        const { unmount, cancelTest } = mount()
        unmount()
        expect(cancelTest).toHaveBeenCalledExactlyOnceWith('files')
    })
})

it('a test that ran out of time says that a first start can be slow', () => {
    const late: McpTestResult = {
        ok: false,
        error: 'no answer',
        timedOut: true,
        tools: [],
        dropped: [],
    }
    render(<TestOutcome result={late} signsIn={false} />)
    expect(screen.getByRole('alert')).toHaveTextContent('It did not answer in time')
    expect(screen.getByRole('alert')).toHaveTextContent(/first start.*Test it again/)
})
