import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { PermissionRequest } from '../../src'
import { startProvider, type FakeProvider } from '../support/fake-provider'
import { startEngine, type LiveEngine } from './engine'

/** A sandboxed command's approval, then rewinding to before the first message. */
const bin = process.env.SAYA_BIN
const sandboxed = process.platform === 'darwin' || process.platform === 'linux'

describe.skipIf(!bin || !sandboxed)('live sandbox approval and rewind (needs SAYA_BIN)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    let sessionId = ''
    let advertised = false
    const asked: PermissionRequest[] = []

    beforeAll(async () => {
        provider = await startProvider([
            { tool: 'write', args: { path: 'made.txt', content: 'one\n' } },
            { tool: 'shell', args: { command: 'mktemp made.XXXXXX', sandbox: true } },
        ])
        engine = startEngine(bin as string, 'rewind', { modelBaseUrl: provider.baseUrl })
        writeFileSync(join(engine.workspace, 'kept.txt'), 'kept\n')
        engine.client.onPermissionRequest(async request => {
            asked.push(request)
            return { outcome: 'selected', optionId: 'allow_once' }
        })
        await engine.client.initialize()
        advertised = engine.client.capabilities?.saya.rewind?.beforeFirst === 'msg-0'
        sessionId = (await engine.client.newSession({ cwd: engine.workspace })).sessionId
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
        await provider?.stop()
    })

    it('asks about the sandboxed command, saying what it can do', async ({ skip }) => {
        if (!advertised) skip()
        await engine.client.prompt(sessionId, 'make the files')
        const command = asked.find(r => r.toolCall.kind === 'execute')
        expect(command?.toolCall.rawInput).toMatchObject({ sandbox: true })
        expect(JSON.stringify(command?.toolCall.content)).toContain('runs in the sandbox')
        expect(command?.options.map(o => o.kind)).toEqual([
            'allow_once',
            'allow_always',
            'reject_once',
        ])
    })

    it('rewinds to before the first message and says commands ran', async ({ skip }) => {
        if (!advertised) skip()
        const request = { sessionId, messageId: 'msg-0', scope: 'both' as const }
        const preview = await engine.client.saya.rewind({ ...request, dryRun: true })
        expect(preview).toMatchObject({ turnsRemoved: 1, commandsRan: true, files: ['made.txt'] })
        await engine.client.saya.rewind({ ...request, dryRun: false })
        expect(existsSync(join(engine.workspace, 'made.txt'))).toBe(false)
        await engine.client.closeSession(sessionId)
        await engine.client.loadSession({ sessionId, cwd: engine.workspace })
    })
})
