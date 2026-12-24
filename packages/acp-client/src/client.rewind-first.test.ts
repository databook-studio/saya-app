import { describe, expect, it } from 'vitest'
import { parseRewindResult } from './saya/rewind'
import { INIT_RESULT } from '../test/support/test-agent'
import { setup } from '../test/support/client-setup'

const RESULT = { dryRun: true, turnsRemoved: 1, files: [], skipped: [] }

describe('rewinding before the first message', () => {
    it('reads that the engine takes msg-0', async () => {
        const { client, agent } = setup()
        agent.on('initialize', () => ({
            ...INIT_RESULT,
            agentCapabilities: {
                ...INIT_RESULT.agentCapabilities,
                _meta: { saya: { rewind: { scopes: ['both'], beforeFirst: 'msg-0' } } },
            },
        }))
        const init = await client.initialize()
        expect(init.capabilities.saya.rewind).toEqual({ scopes: ['both'], beforeFirst: 'msg-0' })
    })

    it('says whether commands ran, only when the engine says', () => {
        expect(parseRewindResult({ ...RESULT, commandsRan: true }).commandsRan).toBe(true)
        expect(parseRewindResult({ ...RESULT, commandsRan: false }).commandsRan).toBe(false)
        expect(parseRewindResult(RESULT).commandsRan).toBeUndefined()
    })
})
