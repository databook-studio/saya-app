import { createServer } from 'node:net'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RpcError } from '../../src'
import { startEngine, type LiveEngine } from './engine'

/**
 * The version 2 setup methods against a real engine: `SAYA_BIN=/path/to/saya npm run test:live`.
 * Throwaway home, no key, no model call. Nothing here reaches a provider: the check names a key
 * that does not exist, and the model list asked for has no live listing.
 */
const bin = process.env.SAYA_BIN

/** A loopback port nothing listens on, so a look at it finds nothing. */
async function freePort(): Promise<number> {
    const server = createServer()
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const { port } = server.address() as { port: number }
    await new Promise<void>(resolve => server.close(() => resolve()))
    return port
}

describe.skipIf(!bin)('live engine setup v2 (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    const setup = () => engine.client.saya.setup

    beforeAll(async () => {
        engine = startEngine(bin as string, 'setup2')
        await engine.client.initialize()
    })
    afterAll(() => engine?.stop())

    it('advertises version 2 or later', () => {
        expect(setup().version).toBeGreaterThanOrEqual(2)
    })

    it('lists every provider with a group, a kind and its connection, and the cloud questions', async () => {
        const providers = await setup().providers()
        expect(providers).toHaveLength(19)
        for (const p of providers) {
            expect(p.group, p.id).toBeDefined()
            expect(p.kind, p.id).toBeDefined()
            expect(p.connection, p.id).toBeDefined()
            // A throwaway home has no key stored and none in the environment it was given.
            expect(p.connection?.keyStored).toBe(false)
            expect(p.connection?.envKey).toBe(false)
        }
        const cloud = providers.filter(p => p.group === 'cloud')
        expect(cloud.map(p => p.id).sort()).toEqual(['azure', 'bedrock', 'vertex'])
        for (const p of cloud) {
            expect(p.kind).toBe('cloud')
            expect(p.cloud?.fields.length, p.id).toBeGreaterThan(0)
            for (const f of p.cloud?.fields ?? []) {
                expect(f.key).not.toBe('')
                expect(f.label).not.toBe('')
                expect(typeof f.required).toBe('boolean')
            }
        }
        const azure = cloud.find(p => p.id === 'azure')
        expect(azure?.cloud?.fields.find(f => f.key === 'baseUrl')?.required).toBe(true)
    })

    it('falls back to the catalogue for a provider with no model list to ask', async () => {
        const models = await setup().models({ provider: 'anthropic' })
        expect(models.live).toBe(false)
        expect(models.message).toMatch(/catalogue/)
        expect(models.models.length).toBeGreaterThan(0)
        expect(models.models.every(m => m.source === 'catalogue')).toBe(true)
    })

    it('refuses a provider it does not offer', async () => {
        await expect(setup().models({ provider: 'nope' })).rejects.toMatchObject({ code: -32602 })
    })

    it('finds nothing on a host that does not answer, and refuses a host off this computer', async () => {
        const dead = `http://127.0.0.1:${await freePort()}`
        const found = await setup().local([dead])
        expect(found.runtimes.filter(r => r.baseUrl.startsWith(dead))).toEqual([])
        for (const r of found.runtimes) expect(r.models.length).toBeLessThanOrEqual(200)
        // The three loopback spellings the app offers are all accepted.
        for (const host of ['localhost', '127.0.0.1', '[::1]'])
            await expect(
                setup().local([`http://${host}:${await freePort()}`])
            ).resolves.toBeDefined()
        await expect(setup().local(['http://192.168.1.20:11434'])).rejects.toMatchObject({
            code: -32602,
        })
    })

    it('classifies a missing key as auth without any network request', async () => {
        const checked = await setup().check({ provider: 'groq', model: 'm', keyName: 'absent' })
        expect(checked).toMatchObject({ ok: false, code: 'auth' })
        expect(checked.message).not.toBe('')
    })

    it('refuses a cloud sign-in mode it does not know', async () => {
        await expect(
            setup().check({ provider: 'azure', model: 'm', cloud: { auth: 'magic' } })
        ).rejects.toBeInstanceOf(RpcError)
    })
})
