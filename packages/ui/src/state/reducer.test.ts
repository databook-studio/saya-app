import type { SessionUpdate } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { sessionReducer, type SessionAction } from './reducer'
import { emptySession } from './session-view'
import type { SessionView } from './types'

const fold = (actions: SessionAction[], from: SessionView = emptySession('s1', '/work')) =>
    actions.reduce(sessionReducer, from)
const up = (update: SessionUpdate): SessionAction => ({ type: 'update', update })
const text = (t: string) => ({ type: 'text' as const, text: t })
const agent = (t: string) => up({ sessionUpdate: 'agent_message_chunk', content: text(t) })

describe('sessionReducer: streaming text', () => {
    it('merges consecutive agent chunks into one message', () => {
        const view = fold([agent('Hel'), agent('lo '), agent('there')])
        expect(view.items).toHaveLength(1)
        expect(view.items[0]).toMatchObject({ kind: 'agent', text: 'Hello there' })
    })

    it('keeps thoughts apart from the answer', () => {
        const view = fold([
            up({ sessionUpdate: 'agent_thought_chunk', content: text('hmm') }),
            agent('Answer'),
        ])
        expect(view.items.map(i => i.kind)).toEqual(['thought', 'agent'])
    })

    it('starts a new message after a tool call', () => {
        const view = fold([
            agent('before'),
            up({ sessionUpdate: 'tool_call', toolCallId: 't', title: 'Read a.txt' }),
            agent('after'),
        ])
        expect(view.items.map(i => i.kind)).toEqual(['agent', 'tool', 'agent'])
    })

    it('describes non-text blocks as plain text and never as markup', () => {
        const view = fold([
            up({
                sessionUpdate: 'agent_message_chunk',
                content: { type: 'image', data: 'AAAA', mimeType: 'image/png' },
            }),
            up({ sessionUpdate: 'agent_message_chunk', content: { type: 'unknown', raw: {} } }),
        ])
        expect(view.items[0]).toMatchObject({ text: 'Image (not shown)' })
    })

    it('gives each item a stable id that does not change when it grows', () => {
        const first = fold([agent('a')])
        const id = first.items[0]!.id
        expect(fold([agent('b')], first).items[0]!.id).toBe(id)
    })

    it('does not mutate the previous view', () => {
        const before = fold([agent('a')])
        const snapshot = JSON.stringify(before)
        fold([agent('b')], before)
        expect(JSON.stringify(before)).toBe(snapshot)
    })
})

describe('sessionReducer: tool calls', () => {
    const call = (extra: object = {}): SessionAction =>
        up({
            sessionUpdate: 'tool_call',
            toolCallId: 't1',
            title: 'Edit a.md',
            kind: 'edit',
            status: 'pending',
            ...extra,
        })

    it('keys a tool call by id and merges its updates', () => {
        const view = fold([
            call({ locations: [{ path: '/work/a.md', line: 3 }], rawInput: { path: 'a.md' } }),
            up({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'in_progress' }),
            up({
                sessionUpdate: 'tool_call_update',
                toolCallId: 't1',
                status: 'completed',
                content: [{ type: 'diff', path: '/work/a.md', oldText: null, newText: 'x' }],
            }),
        ])
        expect(view.items.filter(i => i.kind === 'tool')).toHaveLength(1)
        expect(view.tools['t1']).toMatchObject({
            title: 'Edit a.md',
            kind: 'edit',
            status: 'completed',
            locations: [{ path: '/work/a.md', line: 3 }],
            rawInput: { path: 'a.md' },
        })
        expect(view.tools['t1']!.content).toHaveLength(1)
    })

    it('replaces content on update instead of appending', () => {
        const output = (t: string): SessionAction =>
            up({
                sessionUpdate: 'tool_call_update',
                toolCallId: 't1',
                content: [{ type: 'content', content: text(t) }],
            })
        const view = fold([call(), output('one'), output('two')])
        expect(view.tools['t1']!.content).toEqual([{ type: 'content', content: text('two') }])
    })

    it('shows an update that arrives before its call, without inventing facts', () => {
        const view = fold([
            up({ sessionUpdate: 'tool_call_update', toolCallId: 'x', status: 'failed' }),
        ])
        expect(view.tools['x']).toMatchObject({
            title: 'Tool call',
            kind: 'other',
            status: 'failed',
        })
        expect(view.items).toHaveLength(1)
    })
})

describe('sessionReducer: session state', () => {
    it('keeps the plan, usage and commands the engine reports', () => {
        const view = fold([
            up({
                sessionUpdate: 'plan',
                entries: [{ content: 'a', priority: 'high', status: 'pending' }],
            }),
            up({ sessionUpdate: 'usage_update', used: 10, size: 100 }),
            up({
                sessionUpdate: 'available_commands_update',
                availableCommands: [{ name: 'help', description: 'x' }],
            }),
        ])
        expect(view.plan).toHaveLength(1)
        expect(view.usage).toEqual({ used: 10, size: 100 })
        expect(view.commands).toEqual([{ name: 'help', description: 'x' }])
    })

    it('replaces the plan wholesale on each update', () => {
        const plan = (n: number): SessionAction =>
            up({
                sessionUpdate: 'plan',
                entries: Array.from({ length: n }, () => ({
                    content: 'a',
                    priority: 'low',
                    status: 'pending' as const,
                })),
            })
        expect(fold([plan(3), plan(1)]).plan).toHaveLength(1)
    })

    it('follows the mode through mode updates and the mode option', () => {
        const opened = fold([
            {
                type: 'opened',
                cwd: '/w',
                modes: { currentModeId: 'ask', availableModes: [{ id: 'ask', name: 'Ask' }] },
                configOptions: [],
            },
        ])
        const byMode = sessionReducer(
            opened,
            up({ sessionUpdate: 'current_mode_update', currentModeId: 'read-only' })
        )
        expect(byMode.modes?.currentModeId).toBe('read-only')
        const byOption = sessionReducer(
            opened,
            up({
                sessionUpdate: 'config_option_update',
                configOptions: [
                    {
                        type: 'select',
                        id: 'mode',
                        name: 'Mode',
                        currentValue: 'accept-edits',
                        options: [],
                    },
                ],
            })
        )
        expect(byOption.modes?.currentModeId).toBe('accept-edits')
    })

    it('ignores a mode update when the session reported no modes', () => {
        const view = fold([up({ sessionUpdate: 'current_mode_update', currentModeId: 'x' })])
        expect(view.modes).toBeUndefined()
    })

    it('tolerates updates it does not know', () => {
        const before = fold([agent('a')])
        expect(
            sessionReducer(
                before,
                up({ sessionUpdate: 'unknown', originalType: 'future', raw: {} })
            )
        ).toBe(before)
    })
})

describe('sessionReducer: turns', () => {
    it('echoes the prompt locally, runs, and ends idle', () => {
        const running = fold([{ type: 'prompt_sent', text: 'hi' }])
        expect(running.turn).toEqual({ status: 'running' })
        expect(running.items[0]).toMatchObject({ kind: 'user', text: 'hi', origin: 'local' })
        const done = sessionReducer(running, { type: 'prompt_done', stopReason: 'end_turn' })
        expect(done.turn).toEqual({ status: 'idle' })
        expect(done.items).toHaveLength(1)
    })

    it('goes through cancelling, and says so when the turn ends cancelled', () => {
        const cancelling = fold([{ type: 'prompt_sent', text: 'hi' }, { type: 'cancel_requested' }])
        expect(cancelling.turn).toEqual({ status: 'cancelling' })
        const done = sessionReducer(cancelling, { type: 'prompt_done', stopReason: 'cancelled' })
        expect(done.turn.status).toBe('idle')
        expect(done.items.at(-1)).toMatchObject({ kind: 'notice', text: 'Stopped.' })
    })

    it('ignores a cancel request when nothing is running', () => {
        const idle = fold([])
        expect(sessionReducer(idle, { type: 'cancel_requested' })).toBe(idle)
    })

    it('explains a stop that was not a normal end', () => {
        const view = fold([
            { type: 'prompt_sent', text: 'x' },
            { type: 'prompt_done', stopReason: 'max_tokens' },
        ])
        expect(view.items.at(-1)).toMatchObject({ kind: 'notice', level: 'info' })
    })

    it('records a failed prompt with its text so the draft can come back', () => {
        const view = fold([
            { type: 'prompt_sent', text: 'draft' },
            { type: 'prompt_failed', text: 'draft', message: 'engine said no' },
        ])
        expect(view.turn.status).toBe('idle')
        expect(view.items.at(-1)).toMatchObject({
            kind: 'notice',
            level: 'error',
            text: 'Engine said no',
        })
        expect(view.failedPrompt).toEqual({ text: 'draft', seq: 1 })
    })

    it("does not echo the engine's copy of a prompt while the local one is running", () => {
        const view = fold([
            { type: 'prompt_sent', text: 'hi' },
            up({ sessionUpdate: 'user_message_chunk', content: text('hi') }),
        ])
        expect(view.items.filter(i => i.kind === 'user')).toHaveLength(1)
    })

    it('shows replayed history as engine messages, merging its chunks', () => {
        const view = fold([
            { type: 'replay_started' },
            up({ sessionUpdate: 'user_message_chunk', content: text('Hel') }),
            up({ sessionUpdate: 'user_message_chunk', content: text('lo') }),
            agent('Hi'),
        ])
        expect(view.items[0]).toMatchObject({ kind: 'user', text: 'Hello', origin: 'engine' })
        expect(view.items).toHaveLength(2)
    })

    it('clears the old transcript when a replay starts but keeps the session settings', () => {
        const opened = fold([
            { type: 'opened', cwd: '/w', modes: undefined, configOptions: [] },
            agent('old'),
        ])
        const view = sessionReducer(opened, { type: 'replay_started' })
        expect(view.items).toEqual([])
        expect(view.cwd).toBe('/w')
    })

    it('tracks a pending settings change and adds notices', () => {
        const view = fold([
            { type: 'settings_pending', pending: true },
            { type: 'notice', level: 'info', text: 'hello' },
        ])
        expect(view.settingsPending).toBe(true)
        expect(view.items[0]).toMatchObject({ kind: 'notice', text: 'hello' })
    })
})

describe('sessionReducer: engine title', () => {
    it('keeps the title the engine sent and lets a later one replace it', () => {
        const first = fold([up({ sessionUpdate: 'session_info_update', title: 'Tidy' })])
        expect(first.title).toBe('Tidy')
        const again = sessionReducer(
            first,
            up({ sessionUpdate: 'session_info_update', title: 'B' })
        )
        expect(again.title).toBe('B')
    })

    it('keeps the title through a team update, which carries none', () => {
        const team = {
            message: { id: 'm1', from: 'lead', to: 'w1', text: 'go', at: '2026-01-01T00:00:00Z' },
        }
        const view = fold([
            up({ sessionUpdate: 'session_info_update', title: 'Tidy' }),
            up({ sessionUpdate: 'session_info_update', team }),
        ])
        expect(view.title).toBe('Tidy')
        const renamed = sessionReducer(
            view,
            up({ sessionUpdate: 'session_info_update', title: 'B', team })
        )
        expect(renamed.title).toBe('B')
    })

    it('does not add a transcript row for the title', () => {
        const view = fold([up({ sessionUpdate: 'session_info_update', title: 'Tidy' })])
        expect(view.items).toEqual([])
    })
})
