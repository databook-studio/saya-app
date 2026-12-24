import { describe, expect, it } from 'vitest'
import { loadTranscript, replay, TRANSCRIPTS_DIR } from './harness'

describe('f1_mcp_allowed', () => {
    it('puts an MCP tool call to the host with allow-once, allow-always and reject', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/f1_mcp_allowed.json`)
        const seen: unknown[] = []
        const { outcomes, transport } = await replay(entries, 3000, request => seen.push(request))
        expect(transport.mismatches).toEqual([])
        expect(outcomes.at(-1)).toMatchObject({ method: 'session/prompt', ok: true })
        expect(seen).toHaveLength(1)
        expect(seen[0]).toMatchObject({
            toolCall: { kind: 'other', title: expect.stringContaining('mcp__alpha__echo') },
            options: [
                { kind: 'allow_once', optionId: 'allow_once' },
                { kind: 'allow_always', optionId: 'allow_always' },
                { kind: 'reject_once', optionId: 'reject_once' },
            ],
        })
    })
})

describe('f1_mcp_rejected', () => {
    it('ends the call failed when the host rejects it', async () => {
        const entries = loadTranscript(`${TRANSCRIPTS_DIR}/f1_mcp_rejected.json`)
        const { events, outcomes, transport } = await replay(entries)
        expect(transport.mismatches).toEqual([])
        expect(outcomes.at(-1)).toMatchObject({ method: 'session/prompt', ok: true })
        const settled = events.flatMap(e =>
            e.type === 'session_update' && e.update.sessionUpdate === 'tool_call_update'
                ? [e.update.status]
                : []
        )
        expect(settled).toContain('failed')
    })
})
