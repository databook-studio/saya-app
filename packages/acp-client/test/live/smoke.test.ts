import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AcpClient, RpcError, SUPPORTED_ACP_RANGE } from '../../src'
import { ProcessTransport } from '../../src/node'
import { engineEnv } from '../support/engine-env'

/**
 * Talks to a real engine binary: `SAYA_BIN=/path/to/saya npm run test:live`. It runs in an
 * isolated HOME and an empty workspace, and sends no prompt, so it needs no provider key.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine smoke (needs SAYA_BIN)', () => {
    let root: string
    let workspace: string
    let transport: ProcessTransport
    let client: AcpClient

    beforeAll(() => {
        root = realpathSync.native(mkdtempSync(join(tmpdir(), 'saya-app-live-')))
        const home = join(root, 'home')
        workspace = join(root, 'workspace')
        mkdirSync(home)
        mkdirSync(workspace)
        transport = new ProcessTransport({
            command: bin as string,
            args: ['acp'],
            cwd: workspace,
            env: engineEnv(home, root),
        })
        client = new AcpClient({
            transport,
            clientInfo: { name: 'saya-app-live-smoke', version: '0.0.0' },
        })
    })

    afterAll(async () => {
        await client?.close()
        rmSync(root, { recursive: true, force: true })
    })

    it('initializes within the supported protocol range and reports capabilities', async () => {
        const result = await client.initialize()
        expect(result.protocolVersion).toBeGreaterThanOrEqual(SUPPORTED_ACP_RANGE.min)
        expect(result.protocolVersion).toBeLessThanOrEqual(SUPPORTED_ACP_RANGE.max)
        expect(result.agentInfo?.name).toBe('saya')
        expect(client.capabilities).toMatchObject({
            loadSession: true,
            sessions: { list: true, close: true },
        })
        expect(client.capabilities?.saya.contextAttach).toBeDefined()
        expect(client.capabilities?.saya.insertText).toBeDefined()
    })

    let sessionId = ''

    it('opens a session over the workspace with the four modes and never bypass', async () => {
        const opened = await client.newSession({ cwd: workspace })
        sessionId = opened.sessionId
        expect(sessionId).not.toBe('')
        const modes = opened.modes?.availableModes.map(m => m.id) ?? []
        expect(modes).toEqual(['ask', 'accept-edits', 'read-only', 'plan'])
        // With no key and one usable provider there is nothing to switch to: no `provider` option.
        expect(opened.configOptions.map(o => o.id)).toEqual(['mode', 'model'])
        const model = opened.configOptions.find(o => o.id === 'model')
        expect(model).toMatchObject({ type: 'select', category: 'model' })
    })

    it('lists sessions for the workspace without error', async () => {
        const sessions = await client.listSessions({ cwd: workspace })
        expect(Array.isArray(sessions)).toBe(true)
        for (const s of sessions) expect(s.cwd).toBe(workspace)
    })

    it('closes the session, after which the id is not found', async () => {
        await client.closeSession(sessionId)
        const error = await client.closeSession(sessionId).catch((e: unknown) => e)
        expect(error).toBeInstanceOf(RpcError)
        expect((error as RpcError).code).toBe(-32002)
    })

    it('shuts the engine down cleanly when the client closes', async () => {
        await client.close()
        expect(client.closed).toBe(true)
        expect(transport.stderrTail).not.toMatch(/panic/i)
    })
})
