import { describe, expect, it } from 'vitest'
import { ProtocolError } from './errors'
import { parseSessionUpdate } from './updates'

const wrap = (update: unknown) => ({ sessionId: 's1', update })

describe('parseSessionUpdate', () => {
    it('parses the engine title and tolerates a cleared one', () => {
        expect(
            parseSessionUpdate(wrap({ sessionUpdate: 'session_info_update', title: 'tidy' }))
        ).toEqual({
            sessionId: 's1',
            update: { sessionUpdate: 'session_info_update', title: 'tidy' },
        })
        expect(
            parseSessionUpdate(wrap({ sessionUpdate: 'session_info_update', title: null })).update
        ).toEqual({ sessionUpdate: 'session_info_update' })
    })

    it('parses message, thought and user chunks', () => {
        const text = { type: 'text', text: 'hi' }
        for (const kind of ['agent_message_chunk', 'agent_thought_chunk', 'user_message_chunk']) {
            expect(parseSessionUpdate(wrap({ sessionUpdate: kind, content: text }))).toEqual({
                sessionId: 's1',
                update: { sessionUpdate: kind, content: text },
            })
        }
    })

    it('parses a tool call with every optional field', () => {
        const parsed = parseSessionUpdate(
            wrap({
                sessionUpdate: 'tool_call',
                toolCallId: 'c1',
                title: 'read a.txt',
                kind: 'read',
                status: 'pending',
                locations: [{ path: '/w/a.txt', line: 3 }, { path: '/w/b.txt' }],
                content: [
                    { type: 'content', content: { type: 'text', text: 'out' } },
                    { type: 'diff', path: '/w/a.txt', oldText: null, newText: 'x' },
                    { type: 'terminal', terminalId: 't1' },
                    { type: 'future', a: 1 },
                ],
                rawInput: { path: 'a.txt' },
                rawOutput: 'ok',
                _meta: { saya: { x: 1 } },
            })
        )
        expect(parsed.update).toEqual({
            sessionUpdate: 'tool_call',
            toolCallId: 'c1',
            title: 'read a.txt',
            kind: 'read',
            status: 'pending',
            locations: [{ path: '/w/a.txt', line: 3 }, { path: '/w/b.txt' }],
            content: [
                { type: 'content', content: { type: 'text', text: 'out' } },
                { type: 'diff', path: '/w/a.txt', oldText: null, newText: 'x' },
                { type: 'terminal', terminalId: 't1' },
                { type: 'unknown', raw: { type: 'future', a: 1 } },
            ],
            rawInput: { path: 'a.txt' },
            rawOutput: 'ok',
            meta: { saya: { x: 1 } },
        })
    })

    it('parses a minimal tool_call_update', () => {
        expect(
            parseSessionUpdate(
                wrap({ sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'failed' })
            ).update
        ).toEqual({ sessionUpdate: 'tool_call_update', toolCallId: 'c1', status: 'failed' })
    })

    it('parses plan, usage, commands, mode and config option updates', () => {
        expect(
            parseSessionUpdate(
                wrap({
                    sessionUpdate: 'plan',
                    entries: [{ content: 'a', priority: 'medium', status: 'in_progress' }],
                })
            ).update
        ).toEqual({
            sessionUpdate: 'plan',
            entries: [{ content: 'a', priority: 'medium', status: 'in_progress' }],
        })
        expect(
            parseSessionUpdate(wrap({ sessionUpdate: 'usage_update', used: 10, size: 100 })).update
        ).toEqual({
            sessionUpdate: 'usage_update',
            used: 10,
            size: 100,
        })
        expect(
            parseSessionUpdate(
                wrap({
                    sessionUpdate: 'available_commands_update',
                    availableCommands: [{ name: 'help' }],
                })
            ).update
        ).toEqual({
            sessionUpdate: 'available_commands_update',
            availableCommands: [{ name: 'help', description: '' }],
        })
        expect(
            parseSessionUpdate(
                wrap({
                    sessionUpdate: 'available_commands_update',
                    availableCommands: [
                        { name: 'model', description: 'Switch', input: { hint: 'model name' } },
                        { name: 'odd', description: '', input: 'nope' },
                    ],
                })
            ).update
        ).toEqual({
            sessionUpdate: 'available_commands_update',
            availableCommands: [
                { name: 'model', description: 'Switch', inputHint: 'model name' },
                { name: 'odd', description: '' },
            ],
        })
        expect(
            parseSessionUpdate(
                wrap({ sessionUpdate: 'current_mode_update', currentModeId: 'read-only' })
            ).update
        ).toEqual({ sessionUpdate: 'current_mode_update', currentModeId: 'read-only' })
        const option = {
            id: 'model',
            name: 'Model',
            category: 'model',
            type: 'select',
            currentValue: 'a',
            options: [{ value: 'a', name: 'A', description: 'd' }],
        }
        expect(
            parseSessionUpdate(
                wrap({
                    sessionUpdate: 'config_option_update',
                    configOptions: [option, { id: 'x', name: 'X', type: 'bool' }],
                })
            ).update
        ).toEqual({
            sessionUpdate: 'config_option_update',
            configOptions: [
                option,
                { type: 'unknown', id: 'x', name: 'X', raw: { id: 'x', name: 'X', type: 'bool' } },
            ],
        })
    })

    it('keeps an unknown update type raw instead of failing', () => {
        const raw = { sessionUpdate: 'future_thing', a: 1 }
        expect(parseSessionUpdate(wrap(raw)).update).toEqual({
            sessionUpdate: 'unknown',
            originalType: 'future_thing',
            raw,
        })
    })

    it.each([
        ['no session id', { update: { sessionUpdate: 'plan', entries: [] } }],
        ['update not an object', { sessionId: 's', update: 3 }],
        ['no discriminator', wrap({})],
        ['tool call without id', wrap({ sessionUpdate: 'tool_call', title: 't' })],
        ['tool call without title', wrap({ sessionUpdate: 'tool_call', toolCallId: 'c' })],
        [
            'bad tool kind',
            wrap({ sessionUpdate: 'tool_call_update', toolCallId: 'c', kind: 'zap' }),
        ],
        [
            'bad plan status',
            wrap({
                sessionUpdate: 'plan',
                entries: [{ content: 'a', priority: 'm', status: 'x' }],
            }),
        ],
        ['usage without size', wrap({ sessionUpdate: 'usage_update', used: 1 })],
        [
            'bad content block',
            wrap({ sessionUpdate: 'agent_message_chunk', content: { type: 'text' } }),
        ],
        [
            'bad diff',
            wrap({
                sessionUpdate: 'tool_call_update',
                toolCallId: 'c',
                content: [{ type: 'diff', path: 'p', oldText: 3, newText: 'n' }],
            }),
        ],
        [
            'bad location',
            wrap({ sessionUpdate: 'tool_call_update', toolCallId: 'c', locations: ['x'] }),
        ],
        ['bad config options', wrap({ sessionUpdate: 'config_option_update', configOptions: {} })],
    ])('rejects %s with an error naming session/update', (_name, params) => {
        try {
            parseSessionUpdate(params)
            expect.unreachable()
        } catch (error) {
            expect(error).toBeInstanceOf(ProtocolError)
            expect((error as ProtocolError).method).toBe('session/update')
        }
    })

    it('reads who refused a call only when the engine says so', () => {
        const end = { sessionUpdate: 'tool_call_update', toolCallId: 'c', status: 'failed' }
        const read = (saya: object) =>
            parseSessionUpdate(wrap({ ...end, _meta: { saya } })).update as { rejected?: true }
        expect(read({ rejected: true }).rejected).toBe(true)
        expect(read({ rejected: true, replayed: true })).toMatchObject({ rejected: true })
        expect(read({ rejected: 'yes' })).not.toHaveProperty('rejected')
        expect(read({})).not.toHaveProperty('rejected')
    })
})
