import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from './engine'

/** Commands and skills of a folder with no chat, against a real engine. */
const bin = process.env.SAYA_BIN

describe.skipIf(!bin)('live folder lists (needs SAYA_BIN)', () => {
    let engine: LiveEngine

    beforeAll(async () => {
        engine = startEngine(bin as string, 'folder-lists')
        const dir = join(engine.workspace, '.saya', 'skills', 'tidy')
        mkdirSync(dir, { recursive: true })
        writeFileSync(
            join(dir, 'SKILL.md'),
            '---\nname: tidy\ndescription: Tidies a parser\n---\nTidy.\n'
        )
        await engine.client.initialize()
    }, 60_000)

    afterAll(async () => {
        await engine?.stop()
    })

    it('lists a folder without making a chat', async ({ skip }) => {
        if (!engine.client.capabilities?.saya.commands?.byFolder) skip()
        const commands = await engine.client.saya.commandsIn(engine.workspace)
        expect(commands).toContainEqual(expect.objectContaining({ name: 'tidy', kind: 'skill' }))
        const { skills } = await engine.client.saya.skillsIn(engine.workspace)
        expect(skills).toMatchObject([{ name: 'tidy', scope: 'project' }])
        const sessions = await engine.client.listSessions()
        expect(sessions).toEqual([])
    })
})
