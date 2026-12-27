import { describe, expect, it } from 'vitest'
import { listTranscripts, loadTranscript, replay, transcriptName, TRANSCRIPTS_DIR } from './harness'
import { ScriptedTransport } from './scripted-transport'

const transcripts = listTranscripts()

describe('transcript set', () => {
    it('finds the vendored transcripts (a vacuous run would pass with none)', () => {
        const names = transcripts.map(transcriptName)
        expect(names).toContain('e2_context_attach.json')
        expect(names).toContain('e4_insert_text.json')
        expect(names).toContain('e5_session_details.json')
        for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
            expect(names.some(name => name.startsWith(`c${n}_`))).toBe(true)
        }
        expect(TRANSCRIPTS_DIR).toMatch(/contracts[\\/]transcripts$/)
    })
})

describe.each(transcripts.map(path => [transcriptName(path), path] as const))(
    'replay %s',
    (_name, path) => {
        it('produces exactly the recorded client frames and parses every agent frame', async () => {
            const entries = loadTranscript(path)
            const { transport, events, outcomes } = await replay(entries)
            expect(transport.mismatches).toEqual([])
            expect(transport.done).toBe(true)
            const failures = outcomes.filter(
                o => !o.ok && !isRecordedError(entries, o.entry) && !isTrimmed(_name, o.method)
            )
            expect(failures).toEqual([])
            const malformed = events.filter(e => e.type === 'protocol_error')
            expect(malformed).toEqual([])
            // SAYA extension notifications (a child session's progress) are not yet parsed by the
            // client; any other unknown notification is still a failure.
            const unknown = events.filter(
                e => e.type === 'notification' && !e.method.startsWith('_saya/')
            )
            expect(unknown).toEqual([])
        })
    }
)

/**
 * The engine's hooks recording keeps only the `hooks` member of the session details, so the full
 * details parse cannot succeed on it; replay.r5.test.ts reads those hooks on their own.
 */
const isTrimmed = (name: string, method: string) =>
    name === 'r5_hooks.json' && method === '_saya/sessionDetails'

function isRecordedError(entries: ReturnType<typeof loadTranscript>, at: number): boolean {
    const id = entries[at]?.frame.id
    return entries.some(e => e.dir === 'agent' && e.frame.id === id && 'error' in e.frame)
}

const OPEN_XML = 'application/vnd.openxmlformats-officedocument.'

describe('e2_context_attach', () => {
    it('sends no client capabilities and attaches the context under _meta.saya.context', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/e2_context_attach.json`)
        const { outcomes, events } = await replay(entries)
        expect(outcomes.map(o => [o.method, o.ok])).toEqual([
            ['initialize', true],
            ['session/new', true],
            ['session/prompt', true],
        ])
        expect(outcomes[2]?.value).toEqual({ stopReason: 'end_turn' })
        const chunks = events.flatMap(e =>
            e.type === 'session_update' && e.update.sessionUpdate === 'agent_message_chunk'
                ? [e.update.content]
                : []
        )
        expect(chunks).toEqual([{ type: 'text', text: 'It sums orders.' }])
        const init = outcomes[0]?.value as { capabilities: { saya: unknown } }
        expect(init.capabilities.saya).toEqual({
            bypass: { allowed: false },
            commands: { byFolder: true },
            contextAttach: { maxItems: 8, maxItemBytes: 16384, maxTotalBytes: 65536 },
            documents: {
                maxBytes: 10485760,
                maxDocuments: 4,
                maxPages: 300,
                types: expect.arrayContaining([
                    'application/pdf',
                    `${OPEN_XML}spreadsheetml.sheet`,
                ]),
            },
            insertText: { targets: ['cursor', 'newCell'], maxBytes: 65536 },
            instructions: { maxBytes: 16384 },
            maxRequestBytes: 20971520,
            memory: { add: true, forget: true, scopes: ['everywhere', 'project'] },
            phaseModels: { version: 2 },
            sessionSearch: { maxHits: 50, maxQueryChars: 100, minQueryChars: 2 },
            skills: { byFolder: true, maxSkills: 50 },
            spending: expect.objectContaining({ maxPrices: 50, nearPercent: 80 }),
        })
    })
})

describe('e4_insert_text', () => {
    it('advertises insertText, answers the agent request and shows the tool call settle', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/e4_insert_text.json`)
        const { events, outcomes } = await replay(entries)
        expect(outcomes.at(-1)).toMatchObject({
            method: 'session/prompt',
            ok: true,
            value: { stopReason: 'end_turn' },
        })
        const updates = events.flatMap(e => (e.type === 'session_update' ? [e.update] : []))
        const call = updates.find(u => u.sessionUpdate === 'tool_call')
        expect(call).toMatchObject({
            toolCallId: 'call-1',
            title: 'insert_into_editor',
            kind: 'other',
            status: 'pending',
            rawInput: { language: 'sql', target: 'newCell', text: 'SELECT 1' },
        })
        const settled = updates.find(u => u.sessionUpdate === 'tool_call_update')
        expect(settled).toMatchObject({ status: 'completed' })
    })
})

describe('e5_session_details', () => {
    it('shows the title, the turn usage and the session details', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/e5_session_details.json`)
        const { events, outcomes } = await replay(entries)
        const updates = events.flatMap(e => (e.type === 'session_update' ? [e.update] : []))
        expect(updates).toContainEqual({
            sessionUpdate: 'session_info_update',
            title: 'tidy the parser',
        })
        expect(outcomes[2]?.value).toEqual({
            stopReason: 'end_turn',
            usage: { inputTokens: 10, outputTokens: 5 },
        })
        expect(outcomes[3]).toMatchObject({ method: '_saya/sessionDetails', ok: true })
        expect(outcomes[3]?.value).toMatchObject({
            instructionFiles: [{ path: 'AGENTS.md', bytes: 10 }],
            skills: [{ name: 'tidy', description: 'Tidies a parser' }],
            context: { windowTokens: 128000, usedTokens: 10 },
            memory: { enabled: false, mode: 'off' },
        })
        const init = outcomes[0]?.value as { capabilities: { saya: { sessionDetails: unknown } } }
        expect(init.capabilities.saya.sessionDetails).toEqual({
            maxInstructionFiles: 64,
            maxSkills: 256,
            maxDescriptionChars: 200,
        })
    })
})

describe('d1_ask_user', () => {
    it('advertises askUser, asks the person and settles the call with the answer', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/d1_ask_user.json`)
        const { events, outcomes, transport } = await replay(entries)
        expect(transport.mismatches).toEqual([])
        expect(outcomes.at(-1)).toMatchObject({ method: 'session/prompt', ok: true })
        const init = outcomes[0]?.value as { capabilities: { saya: { askUser: unknown } } }
        expect(init.capabilities.saya.askUser).toEqual({ maxQuestionChars: 1000, maxOptions: 6 })
        const updates = events.flatMap(e => (e.type === 'session_update' ? [e.update] : []))
        expect(updates.find(u => u.sessionUpdate === 'tool_call')).toMatchObject({
            title: 'ask_user',
        })
        expect(updates.find(u => u.sessionUpdate === 'tool_call_update')).toMatchObject({
            status: 'completed',
        })
    })
})

describe('d1_plan_approval', () => {
    it('offers the plan as a switch_mode request with approve and keep options', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/d1_plan_approval.json`)
        const seen: unknown[] = []
        const { outcomes } = await replay(entries, 3000, request => seen.push(request))
        expect(outcomes.at(-1)).toMatchObject({ method: 'session/prompt', ok: true })
        expect(seen).toHaveLength(1)
        expect(seen[0]).toMatchObject({
            toolCall: { kind: 'switch_mode', title: 'Approve plan' },
            options: [{ optionId: 'approve_plan' }, { optionId: 'keep_planning' }],
        })
    })
})

describe('d1_effort', () => {
    it('sets the effort option on a model that offers it', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/d1_effort.json`)
        const { outcomes } = await replay(entries)
        const last = outcomes.at(-1)
        expect(last).toMatchObject({ method: 'session/set_config_option', ok: true })
        const options = last?.value as Array<{ id: string; currentValue: string }>
        expect(options.find(o => o.id === 'effort')?.currentValue).toBe('high')
    })
})

describe('the harness itself', () => {
    it('fails when the client writes a frame that differs from the recording', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/e2_context_attach.json`)
        const tampered = structuredClone(entries)
        const first = tampered[0]
        if (first) first.frame.params = { clientCapabilities: {}, protocolVersion: 2 }
        const { transport, outcomes } = await replay(tampered)
        expect(transport.mismatches[0]).toContain('protocolVersion')
        expect(outcomes[0]?.ok).toBe(false)
    })

    it('fails on a method with no driver', async () => {
        const entries = [
            {
                dir: 'client' as const,
                frame: { jsonrpc: '2.0', id: 1, method: 'fs/read', params: {} },
            },
        ]
        await expect(replay(entries)).rejects.toThrow('no replay driver for fs/read')
    })

    it('rejects a client frame where the transcript expects the agent', () => {
        const script = new ScriptedTransport([
            { dir: 'agent', frame: { jsonrpc: '2.0', method: 'n' } },
        ])
        expect(() => script.send('{"jsonrpc":"2.0","method":"early"}')).toThrow(/agent frame/)
    })

    it("answers a request under the client's id when the recording used another", async () => {
        const request = (id: number, params: unknown) => ({
            dir: 'client' as const,
            frame: { jsonrpc: '2.0', id, method: 'initialize', params },
        })
        const params = { clientCapabilities: {}, protocolVersion: 1 }
        const entries = [
            request(70, params),
            {
                dir: 'agent' as const,
                frame: {
                    jsonrpc: '2.0',
                    id: 70,
                    result: { protocolVersion: 1, agentCapabilities: {} },
                },
            },
        ]
        const { outcomes, transport } = await replay(entries)
        expect(transport.mismatches).toEqual([])
        expect(outcomes[0]).toMatchObject({ method: 'initialize', ok: true })
    })

    it('still compares everything but the id', async () => {
        const entries = [
            {
                dir: 'client' as const,
                frame: {
                    jsonrpc: '2.0',
                    id: 70,
                    method: 'initialize',
                    params: { clientCapabilities: {}, protocolVersion: 9 },
                },
            },
        ]
        const { transport } = await replay(entries)
        expect(transport.mismatches[0]).toContain('protocolVersion')
    })

    it('reports a stall instead of hanging', async () => {
        const entries = [
            {
                dir: 'client' as const,
                frame: {
                    jsonrpc: '2.0',
                    id: 1,
                    method: 'initialize',
                    params: { clientCapabilities: {}, protocolVersion: 1 },
                },
            },
            {
                dir: 'client' as const,
                frame: { jsonrpc: '2.0', method: 'session/cancel', params: { sessionId: 'x' } },
            },
        ]
        await expect(replay(entries, 100)).rejects.toThrow(/stalled at frame/)
    })
})
