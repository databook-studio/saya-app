import { describe, expect, it } from 'vitest'
import type { ToolKind } from '@saya/acp-client'
import type { ToolCallView, TranscriptItem } from '../state/types'
import { footerText, formatDuration, groupLabel, groupRows } from './rows'

const tool = (id: string, kind: ToolKind, status: ToolCallView['status'] = 'completed') =>
    ({ id, title: id, kind, status, content: [], locations: [] }) satisfies ToolCallView
const item = (id: string, tid: string): TranscriptItem => ({ kind: 'tool', id, toolCallId: tid })
const text = (id: string): TranscriptItem => ({ kind: 'agent', id, text: id })

describe('groupRows', () => {
    it('groups two or more consecutive reads, and keeps other calls and lone reads single', () => {
        const tools = {
            a: tool('a', 'read'),
            b: tool('b', 'read'),
            c: tool('c', 'edit'),
            d: tool('d', 'read'),
            e: tool('e', 'edit'),
            f: tool('f', 'edit'),
        }
        const rows = groupRows(
            [
                item('1', 'a'),
                item('2', 'b'),
                item('3', 'c'),
                item('4', 'd'),
                item('5', 'e'),
                item('6', 'f'),
            ],
            tools
        )
        expect(rows.map(r => r.type)).toEqual(['group', 'item', 'item', 'item', 'item'])
        expect(rows[0]).toMatchObject({ type: 'group', id: '1', kind: 'read' })
        expect(rows[0]!.type === 'group' && rows[0]!.tools.map(t => t.id)).toEqual(['a', 'b'])
    })

    it('does not join reads across a message, or different kinds', () => {
        const tools = { a: tool('a', 'read'), b: tool('b', 'search'), c: tool('c', 'read') }
        const rows = groupRows([item('1', 'a'), item('2', 'b'), text('3'), item('4', 'c')], tools)
        expect(rows.every(r => r.type === 'item')).toBe(true)
    })

    it('ends a row with the ids it covers, so a footer can follow it', () => {
        const tools = { a: tool('a', 'read'), b: tool('b', 'read') }
        const [row] = groupRows([item('1', 'a'), item('2', 'b')], tools)
        expect(row!.ids).toEqual(['1', '2'])
    })

    it('skips a tool item whose call is unknown', () => {
        expect(groupRows([item('1', 'zz')], {})).toEqual([])
    })
})

describe('labels', () => {
    it('names a group by what it did', () => {
        expect(groupLabel('read', 4)).toBe('Read 4 files')
        expect(groupLabel('search', 3)).toBe('Searched 3 times')
        expect(groupLabel('fetch', 2)).toBe('Fetched 2 pages')
        expect(groupLabel('edit', 2)).toBe('2 tool calls')
    })

    it('formats durations', () => {
        expect(formatDuration(400)).toBe('<1s')
        expect(formatDuration(4200)).toBe('4s')
        expect(formatDuration(65_000)).toBe('1m 5s')
        expect(formatDuration(3_600_000)).toBe('60m')
    })

    it('shows the provider-reported input and output of a turn, and the cost only when sent', () => {
        const turn = { afterId: 'x', ms: 12_000, stopReason: 'end_turn' as const }
        expect(footerText({ ...turn, usage: { inputTokens: 1234, outputTokens: 56 } })).toBe(
            'Worked for 12s · 1.2k in · 56 out'
        )
        expect(
            footerText({
                ...turn,
                tokens: 999,
                usage: {
                    inputTokens: 10,
                    outputTokens: 5,
                    cost: { amount: 0.0021, currency: 'USD' },
                },
            })
        ).toBe('Worked for 12s · 10 in · 5 out · $0.0021')
        expect(
            footerText({
                ...turn,
                usage: { inputTokens: 1, outputTokens: 1, cost: { amount: 1.5, currency: 'USD' } },
            })
        ).toBe('Worked for 12s · 1 in · 1 out · $1.50')
        expect(
            footerText({
                ...turn,
                usage: { inputTokens: 1, outputTokens: 1, cost: { amount: 2, currency: 'EUR' } },
            })
        ).toBe('Worked for 12s · 1 in · 1 out · 2.00 EUR')
    })

    it('summarises a turn: time, tokens, and why it stopped when it was not a normal end', () => {
        expect(footerText({ afterId: 'x', ms: 12_000, tokens: 1234, stopReason: 'end_turn' })).toBe(
            'Worked for 12s · 1.2k tokens'
        )
        expect(footerText({ afterId: 'x', ms: 900, tokens: 80, stopReason: 'end_turn' })).toBe(
            'Worked for <1s · 80 tokens'
        )
        expect(footerText({ afterId: 'x', ms: 3000, stopReason: 'cancelled' })).toBe(
            // The reply’s own "Stopped." line already says it.
            'Worked for 3s'
        )
        expect(footerText({ afterId: 'x', ms: 3000, stopReason: 'max_tokens' })).toBe(
            'Worked for 3s · Reached the length limit'
        )
    })
})
