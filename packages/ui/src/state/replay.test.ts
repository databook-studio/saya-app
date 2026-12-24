import { AcpClient, createMemoryPair, type SessionUpdate } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { sessionReducer } from './reducer'
import { emptySession } from './session-view'

// The engine's recorded transcripts, vendored read-only. Every agent frame that is a
// session update is fed through the real client parser and then the reducer.
const transcripts = import.meta.glob('../../../../contracts/transcripts/*.json', {
    query: '?raw',
    import: 'default',
    eager: true,
}) as Record<string, string>

interface Entry {
    dir: 'client' | 'agent'
    frame: { method?: string; params?: unknown }
}

// An elided list is empty; an elided `currentValue` is one value, as it is on the wire.
const concrete = (raw: string): Entry[] =>
    JSON.parse(
        raw
            .replaceAll('"<session>"', '"s1"')
            .replace(/("currentValue":\s*)"<elided>"/g, '$1"elided"')
            .replaceAll('"<elided>"', '[]')
    ) as Entry[]

async function replay(raw: string) {
    const pair = createMemoryPair()
    const client = new AcpClient({ transport: pair.client })
    let view = emptySession('s1')
    const errors: Error[] = []
    client.onEvent(event => {
        if (event.type === 'session_update') {
            view = sessionReducer(view, { type: 'update', update: event.update })
        } else if (event.type === 'protocol_error') errors.push(event.error)
    })
    for (const entry of concrete(raw)) {
        if (entry.dir === 'agent' && entry.frame.method === 'session/update') {
            pair.agent.send(JSON.stringify({ jsonrpc: '2.0', ...entry.frame }))
        }
    }
    await new Promise(resolve => setTimeout(resolve, 5))
    return { view, errors }
}

const find = (suffix: string) => {
    const key = Object.keys(transcripts).find(k => k.endsWith(suffix))
    if (!key) throw new Error(`transcript ${suffix} is not vendored`)
    return transcripts[key]!
}

describe('reducer over the recorded engine transcripts', () => {
    it('has transcripts to replay', () => {
        expect(Object.keys(transcripts).length).toBeGreaterThanOrEqual(11)
    })

    it('every recorded update parses and folds without a protocol error', async () => {
        for (const raw of Object.values(transcripts)) {
            const { errors } = await replay(raw)
            expect(errors).toEqual([])
        }
    })

    it('e2_context_attach: the answer streams in as one message', async () => {
        const { view } = await replay(find('e2_context_attach.json'))
        expect(view.items).toEqual([
            expect.objectContaining({ kind: 'agent', text: 'It sums orders.' }),
        ])
    })

    it("e4_insert_text: the tool call settles with the engine's outcome, then the answer follows", async () => {
        const { view } = await replay(find('e4_insert_text.json'))
        expect(view.tools['call-1']).toMatchObject({
            title: 'insert_into_editor',
            status: 'completed',
        })
        expect(view.items.map(i => i.kind)).toEqual(['tool', 'agent'])
        expect(view.items[1]).toMatchObject({ text: 'Inserted.' })
    })

    it('c2_prompt_streaming: three chunks fold into one message and the usage is recorded', async () => {
        const { view } = await replay(find('c2_prompt_streaming.json'))
        expect(view.items).toEqual([
            expect.objectContaining({
                kind: 'agent',
                text: 'The orders table holds one row each.',
            }),
        ])
        expect(view.usage).toEqual({ used: 10, size: 128000 })
    })

    it('c3_tool_call_permission_allow: the edit goes pending, then completed, then the answer', async () => {
        const { view } = await replay(find('c3_tool_call_permission_allow.json'))
        expect(view.tools['call-1']).toMatchObject({ title: 'Edit out.txt', status: 'completed' })
        expect(view.items.map(i => i.kind)).toEqual(['tool', 'agent'])
    })

    it("c4_tool_call_permission_reject: the edit ends failed with the engine's own wording", async () => {
        const { view } = await replay(find('c4_tool_call_permission_reject.json'))
        expect(view.tools['call-1']).toMatchObject({ title: 'Edit out.txt', status: 'failed' })
        expect(JSON.stringify(view.tools['call-1'])).toContain('approval was not granted')
    })

    it('e5_session_details: the engine title becomes the chat title, with no row of its own', async () => {
        const { view } = await replay(find('e5_session_details.json'))
        expect(view.title).toBe('tidy the parser')
        expect(view.items.map(i => i.kind)).toEqual(['agent'])
        expect(view.usage).toEqual({ used: 10, size: 128000 })
    })

    it('c8_plan: the plan entries arrive with their statuses', async () => {
        const { view } = await replay(find('c8_plan.json'))
        expect(view.plan.map(p => p.status)).toEqual(['completed', 'in_progress', 'pending'])
    })

    it('an update type from a newer engine is tolerated', () => {
        const unknown: SessionUpdate = { sessionUpdate: 'unknown', originalType: 'later', raw: {} }
        const view = emptySession('s1')
        expect(sessionReducer(view, { type: 'update', update: unknown })).toBe(view)
    })
})
