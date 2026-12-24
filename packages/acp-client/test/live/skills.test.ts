import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from './engine'

/** `_saya/skills/list` against a real engine: `SAYA_BIN=/path/to/saya npm run test:live`. */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live skills (needs SAYA_BIN)', () => {
    let engine: LiveEngine
    let advertised = false
    let sessionId = ''

    const skill = (dir: string, body: string) => {
        const folder = join(engine.workspace, '.saya', 'skills', dir)
        mkdirSync(folder, { recursive: true })
        writeFileSync(join(folder, 'SKILL.md'), body)
    }

    beforeAll(async () => {
        engine = startEngine(bin as string, 'skills')
        skill('tidy', '---\nname: tidy\ndescription: Tidies a parser\n---\nTidy it.\n')
        skill('broken', 'no front matter\n')
        await engine.client.initialize()
        advertised = engine.client.capabilities?.saya.skills !== undefined
        sessionId = (await engine.client.newSession({ cwd: engine.workspace })).sessionId
    }, 60_000)

    afterAll(() => engine?.stop())

    it('lists the folder skill and says why the broken one was skipped', async ({ skip }) => {
        if (!advertised) skip()
        const listed = await engine.client.saya.skillsList(sessionId)
        expect(listed.skills).toMatchObject([
            { name: 'tidy', description: 'Tidies a parser', scope: 'project' },
        ])
        expect(listed.skills[0]?.path).toContain(join('.saya', 'skills', 'tidy'))
        expect(listed.skipped).toHaveLength(1)
        expect(listed.skipped[0]?.reason).not.toBe('')
    })
})
