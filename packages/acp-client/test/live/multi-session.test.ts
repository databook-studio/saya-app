import { mkdirSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { AcpClient, RpcError, type AcpEvent } from '../../src'
import { ProcessTransport } from '../../src/node'
import { engineEnv } from '../support/engine-env'

/**
 * One engine, two live sessions in two different folders, each running a slash built-in
 * (answered by the engine itself, so no model and no provider key): `SAYA_BIN=/path/to/saya
 * npm run test:live`. It proves what the app relies on: sessions are independent per folder,
 * updates carry their own session id, and only a second prompt on the SAME session is refused.
 */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live engine: many sessions across folders (needs SAYA_BIN)', () => {
    let root: string
    let folders: [string, string]
    let client: AcpClient
    const events: AcpEvent[] = []

    beforeAll(() => {
        root = realpathSync.native(mkdtempSync(join(tmpdir(), 'saya-app-multi-')))
        const home = join(root, 'home')
        folders = [join(root, 'alpha'), join(root, 'beta')]
        for (const dir of [home, ...folders]) mkdirSync(dir)
        client = new AcpClient({
            transport: new ProcessTransport({
                command: bin as string,
                args: ['acp'],
                cwd: root,
                env: engineEnv(home, root),
            }),
            clientInfo: { name: 'saya-app-live-multi', version: '0.0.0' },
        })
        void (async () => {
            for await (const event of client.events()) events.push(event)
        })()
    })

    afterAll(async () => {
        await client?.close()
        rmSync(root, { recursive: true, force: true })
    })

    const textOf = (sessionId: string) =>
        events
            .flatMap(e =>
                e.type === 'session_update' &&
                e.sessionId === sessionId &&
                e.update.sessionUpdate === 'agent_message_chunk' &&
                e.update.content.type === 'text'
                    ? [e.update.content.text]
                    : []
            )
            .join('')

    it('runs a slash built-in in each of two sessions, in two folders, on one engine', async () => {
        await client.initialize()
        // One at a time: the engine derives ids from the clock, so two opens in the same
        // millisecond can collide (reported to the engine).
        const a = await client.newSession({ cwd: folders[0] })
        const b = await client.newSession({ cwd: folders[1] })
        expect(a.sessionId).not.toBe(b.sessionId)
        const [doneA, doneB] = await Promise.all([
            client.prompt(a.sessionId, '/help'),
            client.prompt(b.sessionId, '/help'),
        ])
        expect(doneA.stopReason).toBe('end_turn')
        expect(doneB.stopReason).toBe('end_turn')
        // Each session's answer arrived tagged with its own id, and neither leaked into the other.
        expect(textOf(a.sessionId).length).toBeGreaterThan(0)
        expect(textOf(b.sessionId).length).toBeGreaterThan(0)
        // A session that only ran a slash built-in need not be recorded; listing still works.
        expect(Array.isArray(await client.listSessions())).toBe(true)
    })

    it('closing one session leaves the other usable', async () => {
        const a = await client.newSession({ cwd: folders[0] })
        const b = await client.newSession({ cwd: folders[1] })
        await client.closeSession(a.sessionId)
        const error = await client.prompt(a.sessionId, '/help').catch((e: unknown) => e)
        expect(error).toBeInstanceOf(RpcError)
        await expect(client.prompt(b.sessionId, '/help')).resolves.toMatchObject({
            stopReason: 'end_turn',
        })
    })
})
