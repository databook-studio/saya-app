import { readFileSync, existsSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { RpcError } from '../../src'
import { startEngine, type LiveEngine } from './engine'

/** `_saya/instructions/*` against a real engine: `SAYA_BIN=/path/to/saya npm run test:live`. */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live instructions (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    let advertised = false

    beforeAll(async () => {
        engine = startEngine(bin as string, 'instructions')
        await engine.client.initialize()
        advertised = engine.client.capabilities?.saya.instructions !== undefined
    }, 60_000)

    afterAll(() => engine?.stop())

    it('saves, refuses a stale digest and removes the file when emptied', async ({ skip }) => {
        if (!advertised) skip()
        const { saya } = engine.client
        const before = await saya.instructionsGet()
        expect(before.text).toBe('')
        expect(before.file.startsWith(engine.root)).toBe(true)
        const saved = await saya.instructionsSet('Prefer tabs.\n', before.digest)
        expect(readFileSync(saved.file, 'utf8')).toBe('Prefer tabs.\n')
        const stale = await saya.instructionsSet('Other.\n', before.digest).catch((e: unknown) => e)
        expect(stale).toBeInstanceOf(RpcError)
        expect((await saya.instructionsGet()).text).toBe('Prefer tabs.\n')
        await saya.instructionsSet('', saved.digest)
        expect(existsSync(saved.file)).toBe(false)
    })
})
