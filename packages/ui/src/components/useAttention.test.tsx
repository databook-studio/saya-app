import { AcpClient, createMemoryPair, type AskUserRequest } from '@saya/acp-client'
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { brokerFor } from '../state/approvals'
import { withChild } from '../state/children'
import { withWorker } from '../state/team'
import { createChatClient, questionsFor } from '../state/questions'
import { asksFor, useAttention } from './useAttention'

const request = (sessionId: string): AskUserRequest => ({
    sessionId,
    question: 'Which?',
    options: [],
    allowFreeText: true,
})

describe('useAttention', () => {
    it('lists a question per chat, marks the chat as needing you and asking', async () => {
        const client = createChatClient({ transport: createMemoryPair().client })
        const { result, unmount } = renderHook(() => useAttention(client))
        let answer: Promise<unknown> = Promise.resolve()
        act(() => {
            answer = Promise.resolve(
                questionsFor(client).handler(request('b'), { signal: new AbortController().signal })
            )
        })
        expect(result.current.needsYou).toEqual(new Set(['b']))
        expect(result.current.asking).toEqual(new Set(['b']))
        const asks = asksFor(result.current, 'b')
        expect(asks.question?.request.question).toBe('Which?')
        expect(asks.waiting).toBe(0)
        expect(asksFor(result.current, 'a').question).toBeUndefined()
        unmount()
        await expect(answer).resolves.toEqual({ cancelled: true })
    })

    it('counts the other waiting things behind the first', () => {
        const client = new AcpClient({ transport: createMemoryPair().client })
        const { result } = renderHook(() => useAttention(client))
        act(() => {
            for (const _ of [1, 2])
                void questionsFor(client).handler(request('b'), {
                    signal: new AbortController().signal,
                })
        })
        expect(asksFor(result.current, 'b').waiting).toBe(1)
    })
})

describe('useAttention: team workers', () => {
    const ask = (sessionId: string, worker?: { id: string; label: string }) => ({
        sessionId,
        toolCall: { toolCallId: 't' },
        options: [],
        ...(worker ? { worker } : {}),
    })
    const signal = () => ({ signal: new AbortController().signal })
    const children = withChild(
        {},
        {
            parentSessionId: 'p',
            childSessionId: 'c1',
            title: 'backend',
            status: 'running',
            background: true,
        }
    )

    it("shows a worker's approval in the lead chat, and marks that chat", () => {
        const client = new AcpClient({ transport: createMemoryPair().client })
        const { result } = renderHook(() => useAttention(client, children))
        act(() => {
            void brokerFor(client).handler(ask('c1', { id: 'c1', label: 'backend' }), signal())
        })
        expect(result.current.needsYou).toEqual(new Set(['p']))
        expect(asksFor(result.current, 'p').approval?.request.worker?.label).toBe('backend')
        expect(asksFor(result.current, 'c1').approval).toBeUndefined()
    })

    it('leaves the lead own approval in its chat', () => {
        const client = new AcpClient({ transport: createMemoryPair().client })
        const { result } = renderHook(() => useAttention(client, children))
        act(() => {
            void brokerFor(client).handler(ask('p'), signal())
        })
        expect(result.current.needsYou).toEqual(new Set(['p']))
    })

    it('marks the chat of a worker that waits, before and without a request', () => {
        const client = new AcpClient({ transport: createMemoryPair().client })
        const waiting = withWorker(
            children,
            'p',
            {
                id: 'c1',
                label: 'backend',
                skills: [],
                allowWrite: false,
                background: true,
                status: 'waiting_approval',
                files: [],
            },
            5
        )
        const { result } = renderHook(() => useAttention(client, waiting))
        expect(result.current.needsYou).toEqual(new Set(['p']))
    })
})
