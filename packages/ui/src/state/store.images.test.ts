import { describe, expect, it } from 'vitest'
import { fakeSetup } from '../../test/fake-engine'
import { begin, make } from '../../test/store-helpers'
import { MAX_IMAGES, MAX_KEPT_PICTURES } from './limits'
import type { ImageAttachment } from './types'

const image = (name: string): ImageAttachment => ({ name, mimeType: 'image/png', data: 'AAAA' })

const prompts = (engine: ReturnType<typeof fakeSetup>['engine']) =>
    engine.received
        .filter(f => f.method === 'session/prompt')
        .map(f => f.params as { prompt: unknown[] })

describe('SayaStore: prompts with images', () => {
    it('sends text and image blocks together, and keeps the pictures for a saved copy', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const store = make(client)
        await begin(store)
        await store.send('what is this?', [image('a.png')])
        expect(prompts(engine)[0]!.prompt).toEqual([
            { type: 'text', text: 'what is this?' },
            { type: 'image', data: 'AAAA', mimeType: 'image/png' },
        ])
        const item = store.active()!.items[0]
        // In memory only: chat items are never written to disk.
        expect(item).toMatchObject({
            kind: 'user',
            images: ['a.png'],
            pictures: ['data:image/png;base64,AAAA'],
        })
    })

    it('can send an image without text', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const store = make(client)
        await begin(store)
        await store.send('  ', [image('a.png')])
        expect(prompts(engine)[0]!.prompt).toEqual([
            { type: 'image', data: 'AAAA', mimeType: 'image/png' },
        ])
    })

    it('never sends more than the limit', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const store = make(client)
        await begin(store)
        await store.send(
            'x',
            Array.from({ length: MAX_IMAGES + 2 }, (_, i) => image(`${i}.png`))
        )
        expect(prompts(engine)[0]!.prompt).toHaveLength(MAX_IMAGES + 1)
    })

    it('drops images when the model does not take them', async () => {
        const { client, engine } = fakeSetup()
        engine.on('initialize', () => ({
            protocolVersion: 1,
            agentCapabilities: { sessionCapabilities: { close: {}, list: {} }, loadSession: true },
        }))
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const store = make(client)
        await begin(store)
        await store.send('x', [image('a.png')])
        expect(prompts(engine)[0]!.prompt).toEqual([{ type: 'text', text: 'x' }])
    })

    it('starts a chat in a folder without opening anything', async () => {
        const { client, engine } = fakeSetup()
        const store = make(client)
        await store.start('/w')
        store.newChatIn('/other')
        expect(store.getSnapshot()).toMatchObject({ workspace: '/other', activeId: undefined })
        expect(engine.count('session/new')).toBe(0)
    })
})

describe('SayaStore: prompts with mentioned files', () => {
    const link = {
        type: 'resource_link' as const,
        uri: 'file:///w/src/app.ts',
        name: 'app.ts',
    }

    it('sends the text, then the resource links, then the images; the bubble lists the names', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const store = make(client)
        await begin(store)
        await store.send('explain', [image('a.png')], [link])
        expect(prompts(engine)[0]!.prompt).toEqual([
            { type: 'text', text: 'explain' },
            link,
            { type: 'image', data: 'AAAA', mimeType: 'image/png' },
        ])
        expect(store.active()!.items[0]).toMatchObject({ images: ['app.ts', 'a.png'] })
    })

    it('can send a mention without text, and sends no blocks for plain text', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const store = make(client)
        await begin(store)
        await store.send('', [], [link])
        expect(prompts(engine)[0]!.prompt).toEqual([link])
    })

    it('keeps only the newest pictures once they pass the limit, and their names', async () => {
        const { client, engine } = fakeSetup()
        engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
        const store = make(client)
        await begin(store)
        const big = (name: string) => ({ ...image(name), data: 'A'.repeat(MAX_KEPT_PICTURES / 2) })
        for (const name of ['1.png', '2.png', '3.png']) await store.send(name, [big(name)])
        const session = Object.values(store.getSnapshot().sessions)[0]!
        const mine = session.items.filter(item => item.kind === 'user')
        expect(mine.map(item => item.pictures?.length ?? 0)).toEqual([0, 0, 1])
        expect(mine.map(item => item.images)).toEqual([['1.png'], ['2.png'], ['3.png']])
    })
})
