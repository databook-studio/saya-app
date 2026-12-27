import { describe, expect, it } from 'vitest'
import { fakeSetup, SILENT } from '../../test/fake-engine'
import { begin, make, until } from '../../test/store-helpers'
import type { Attachment } from '../composer/attachments'
import { NEW_CHAT } from './draft-book'

const image = (name: string, chars: number): Attachment => ({
    id: name,
    name,
    mimeType: 'image/png',
    data: 'A'.repeat(chars),
    preview: 'data:image/png;base64,AAAA',
})

async function chat() {
    const { client, engine, pair } = fakeSetup()
    engine.on('session/prompt', () => ({ stopReason: 'end_turn' }))
    const store = make(client)
    await begin(store)
    const { outbox } = store
    const id = store.getSnapshot().activeId!
    const box = () => outbox.book.get(id)
    const fill = (text: string, attachments: Attachment[]) =>
        outbox.book.update(id, d => ({ ...d, text, attachments }))
    return { engine, pair, store, outbox, id, box, fill }
}

describe('Outbox: a message the engine would not read', () => {
    it('is refused while it is still the draft, counting every part together', async () => {
        const { engine, outbox, id, box, fill } = await chat()
        fill('look', [image('a.png', 600_000), image('b.png', 600_000)])
        outbox.send(id)
        expect(box().refusal).toBe(
            'This message is too large to send. Remove an image or some text.'
        )
        expect(box().text).toBe('look')
        expect(box().attachments).toHaveLength(2)
        expect(engine.count('session/prompt')).toBe(0)
    })

    it('counts what escaping adds to the text', async () => {
        const { outbox, id, box, fill } = await chat()
        // 200 KB of quotes is 400 KB on the line.
        fill('"'.repeat(200_000), [image('a.png', 700_000)])
        outbox.send(id)
        expect(box().attachments).toHaveLength(1)
        expect(box().refusal).toMatch(/too large to send/)
    })

    it('waits while an image is still being made smaller', async () => {
        const { engine, outbox, id, box, fill } = await chat()
        fill('look', [])
        outbox.book.update(id, d => ({ ...d, preparing: 1 }))
        outbox.send(id)
        expect(box().text).toBe('look')
        expect(engine.count('session/prompt')).toBe(0)
    })

    it('gives everything back when the engine refuses it anyway, in plain words', async () => {
        const { engine, pair, store, outbox, id, box, fill } = await chat()
        await store.send('earlier')
        engine.on('session/prompt', () => SILENT)
        fill('look', [image('a.png', 100)])
        outbox.send(id)
        await until(() => expect(engine.count('session/prompt')).toBe(2))
        outbox.book.update(id, d => ({ ...d, text: 'typed meanwhile' }))
        pair.agent.send(
            JSON.stringify({
                jsonrpc: '2.0',
                id: null,
                error: { code: -32600, message: 'request too large' },
            })
        )
        await until(() => expect(box().attachments).toHaveLength(1))
        expect(box().text).toBe('look\ntyped meanwhile')
        const notices = store.active()!.items.filter(i => i.kind === 'notice')
        expect(JSON.stringify(notices)).toContain('too large to send')
        expect(JSON.stringify(notices)).not.toContain('-32600')
    })

    it('leaves room for images after the rest of the message', async () => {
        const { outbox, id, fill } = await chat()
        fill('', [])
        const empty = outbox.imageRoom(id)
        expect(empty).toBeGreaterThan(900_000)
        expect(empty).toBeLessThan(1024 * 1024)
        fill('x'.repeat(200_000), [])
        expect(outbox.imageRoom(id)).toBeLessThan(empty - 190_000)
        expect(outbox.imageRoom(NEW_CHAT)).toBe(empty)
    })
})
