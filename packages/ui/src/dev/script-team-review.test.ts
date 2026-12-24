import { AcpClient, createMemoryPair, type PermissionRequest, type Worker } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { ScriptedAgent } from './scripted-agent'

async function setup(answer: 'allow' | 'reject' = 'allow') {
    const pair = createMemoryPair()
    new ScriptedAgent(pair.agent, { delayMs: 0, team: 2 })
    const permissions: PermissionRequest[] = []
    const client = new AcpClient({
        transport: pair.client,
        handlers: {
            requestPermission: request => {
                permissions.push(request)
                const wanted = request.toolCall.title?.startsWith('Apply') ? answer : 'allow'
                const option = request.options.find(o => o.optionId === wanted)
                return { outcome: 'selected', optionId: option?.optionId ?? 'allow' }
            },
        },
    })
    await client.initialize()
    const { sessionId } = await client.newSession({ cwd: '/work/notes' })
    await client.prompt(sessionId, [{ type: 'text', text: 'Start a team of workers.' }])
    const workers = await client.saya.team.list(sessionId)
    const by = (label: string) => workers.find(w => w.label === label) as Worker
    return { client, sessionId, permissions, backend: by('backend'), docs: by('docs') }
}

describe('ScriptedAgent team: messages', () => {
    it('has the lead and the workers talk, so the timeline has something to show', async () => {
        const s = await setup()
        const messages = await s.client.saya.team.messages(s.sessionId)
        const kinds = messages.map(m => [m.from, m.to])
        expect(kinds).toContainEqual(['lead', s.backend.id])
        expect(kinds).toContainEqual([s.backend.id, s.docs.id])
        expect(kinds).toContainEqual([s.docs.id, 'lead'])
    })
})

describe('ScriptedAgent team: review and apply', () => {
    it('reviews what a writing worker changed', async () => {
        const s = await setup()
        const review = await s.client.saya.team.review(s.sessionId, s.backend.id)
        expect(review.files).toEqual([{ path: 'notes/launch.md', added: 2, removed: 1 }])
        expect(review.diff).toContain('+++ b/notes/launch.md')
        expect(review.truncated).toBe(false)
    })

    it('refuses to review a worker that cannot write, with a sentence', async () => {
        const s = await setup()
        await expect(s.client.saya.team.review(s.sessionId, s.docs.id)).rejects.toThrow(
            /no changes/
        )
    })

    it('refuses to apply while the worker is still running', async () => {
        const s = await setup()
        await expect(s.client.saya.team.apply(s.sessionId, s.backend.id)).rejects.toThrow(
            /still running/
        )
        expect(s.permissions).toHaveLength(1)
    })

    it('asks the person, labelled with the worker, then applies', async () => {
        const s = await setup()
        await s.client.saya.team.control(s.sessionId, s.backend.id, 'cancel')
        const result = await s.client.saya.team.apply(s.sessionId, s.backend.id)
        expect(s.permissions.at(-1)?.worker).toEqual({ id: s.backend.id, label: 'backend' })
        expect(result).toEqual({ applied: true, files: ['notes/launch.md'] })
        const after = await s.client.saya.team.list(s.sessionId)
        expect(after.find(w => w.id === s.backend.id)?.hasChanges).toBe(false)
    })

    it('refuses with a sentence when the person declines', async () => {
        const s = await setup('reject')
        await s.client.saya.team.control(s.sessionId, s.backend.id, 'cancel')
        await expect(s.client.saya.team.apply(s.sessionId, s.backend.id)).rejects.toThrow(
            /declined/
        )
    })
})
