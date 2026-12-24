import { describe, expect, it, vi } from 'vitest'
import { FakeEnginePort } from '@/test/fake-engine-port'
import type { AcpClient } from '@saya/acp-client'
import { advertisesAskUser, advertisesInsertText, runSmoke } from './smoke'

const attach = (client: AcpClient) => {
    const off = client.onPermissionRequest(() => ({ outcome: 'cancelled' }))
    return Promise.resolve(off)
}

describe('advertisesInsertText', () => {
    const init = (caps: unknown) => JSON.stringify({ method: 'initialize', params: caps })
    it('is false for plain client capabilities', () => {
        expect(advertisesInsertText(init({ clientCapabilities: {} }))).toBe(false)
    })
    it('is true when the saya insertText capability is declared', () => {
        const caps = { clientCapabilities: { _meta: { saya: { insertText: true } } } }
        expect(advertisesInsertText(init(caps))).toBe(true)
    })
    it('treats an unreadable frame as advertising, so the check fails closed', () => {
        expect(advertisesInsertText('not json')).toBe(true)
    })
})

describe('advertisesAskUser', () => {
    it('is true only when the saya askUser capability is declared as true', () => {
        const line = (saya: unknown) =>
            JSON.stringify({ params: { clientCapabilities: { _meta: { saya } } } })
        expect(advertisesAskUser(line({ askUser: true }))).toBe(true)
        expect(advertisesAskUser(line({ insertText: true }))).toBe(false)
        expect(advertisesAskUser('not json')).toBe(false)
    })
})

describe('runSmoke', () => {
    it('initializes, opens a session in the given folder and reports engine facts', async () => {
        const port = new FakeEnginePort()
        const finish = vi.fn().mockResolvedValue(undefined)
        await expect(
            runSmoke({ port, cwd: '/tmp/smoke', finish, mountChat: attach })
        ).resolves.toBe(true)
        expect(finish).toHaveBeenCalledTimes(1)
        const [ok, report] = finish.mock.calls[0] as [boolean, string]
        expect(ok).toBe(true)
        expect(report).toContain('engine: saya 0.5.8')
        expect(report).toContain('protocol: 1')
        expect(report).toContain('session: sess-1')
        expect(report).toContain('insertText: not advertised')
        expect(report).toContain('askUser: advertised')
        expect(report).toContain('approvals: handler attached')
        expect(report).toContain('launch: no session recorded')
        const frame = port.sent.find(l => l.includes('"session/new"')) ?? '{}'
        expect((JSON.parse(frame).params as { cwd: string }).cwd).toBe('/tmp/smoke')
    })

    it('fails when the chat mounted without attaching an approval handler', async () => {
        const port = new FakeEnginePort()
        const finish = vi.fn().mockResolvedValue(undefined)
        const mountChat = () => Promise.resolve(() => undefined)
        await expect(runSmoke({ port, cwd: '/tmp/smoke', finish, mountChat })).resolves.toBe(false)
        expect(finish.mock.calls[0]?.[1]).toMatch(/error: .*approval/i)
    })

    it('fails when mounting the chat already opened a session', async () => {
        const port = new FakeEnginePort()
        const finish = vi.fn().mockResolvedValue(undefined)
        const mountChat = async (client: AcpClient) => {
            await client.newSession({ cwd: '/tmp/smoke' })
            return attach(client)
        }
        await expect(runSmoke({ port, cwd: '/tmp/smoke', finish, mountChat })).resolves.toBe(false)
        expect(finish.mock.calls[0]?.[1]).toMatch(/error: .*session/i)
    })

    it('unmounts the chat before it finishes', async () => {
        const port = new FakeEnginePort()
        const finish = vi.fn().mockResolvedValue(undefined)
        const unmount = vi.fn()
        await runSmoke({
            port,
            cwd: '/tmp/smoke',
            finish,
            mountChat: async c => (await attach(c), unmount),
        })
        expect(unmount).toHaveBeenCalledOnce()
    })

    it('reports a failure with the engine error and stderr tail', async () => {
        const port = new FakeEnginePort()
        port.newSessionError = { code: -1, message: 'refused' }
        port.stderr = ['setup needed']
        const finish = vi.fn().mockResolvedValue(undefined)
        await expect(
            runSmoke({ port, cwd: '/tmp/smoke', finish, mountChat: attach })
        ).resolves.toBe(false)
        const [ok, report] = finish.mock.calls[0] as [boolean, string]
        expect(ok).toBe(false)
        expect(report).toMatch(/error: .*refused/)
        expect(report).toContain('stderr: setup needed')
    })

    it('reports an engine that cannot start', async () => {
        const port = new FakeEnginePort()
        port.startError = new Error('no sidecar')
        const finish = vi.fn().mockResolvedValue(undefined)
        await runSmoke({ port, cwd: '/tmp/smoke', finish, mountChat: attach })
        expect(finish.mock.calls[0]?.[0]).toBe(false)
        expect(finish.mock.calls[0]?.[1]).toContain('no sidecar')
    })
})
