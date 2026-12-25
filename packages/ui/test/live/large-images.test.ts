// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startEngine, type LiveEngine } from '../../../acp-client/test/live/engine'
import { startProvider, type FakeProvider } from '../../../acp-client/test/support/fake-provider'
import type { Attachment } from '../../src/composer/attachments'
import { inspect } from '../../src/composer/image-bytes'
import { TOO_LARGE_TO_SEND } from '../../src/state/request-size'
import { SayaStore } from '../../src/state/store'
import { chromeBin, openPage, type Page } from './chrome'

/**
 * Pictures too big for one request, made to fit by the app's own code in a real browser and
 * sent through the app's store to a real engine:
 * `SAYA_BIN=/path/to/saya npm run test:live --workspace @saya/ui`.
 */
const bin = process.env.SAYA_BIN

interface Attached {
    refused: { error: string }[]
    sizes: number[]
    items: Attachment[]
}

describe.skipIf(!bin || !chromeBin)('live engine: large images (needs SAYA_BIN, Chrome)', () => {
    let provider: FakeProvider
    let engine: LiveEngine
    let store: SayaStore
    let page: Page

    beforeAll(async () => {
        provider = await startProvider()
        engine = startEngine(bin as string, 'large-images', { modelBaseUrl: provider.baseUrl })
        store = new SayaStore(engine.client)
        await store.start(engine.workspace)
        expect(await store.newSession()).toBe(true)
        page = await openPage()
    }, 60_000)
    afterAll(async () => {
        store?.stop()
        await page?.close()
        await engine?.stop()
        await provider?.stop()
    })

    const id = () => store.getSnapshot().activeId!
    const box = () => store.outbox.book.get(id())
    const attach = (names: string[]) =>
        page.run<Attached>(
            `import('/test/live/page-images.ts').then(m => ` +
                `m.attach(${JSON.stringify(names)}, ${store.outbox.imageRoom(id())}))`
        )

    /** Sends the box and waits for the model to have been given every picture. */
    async function send(text: string, items: Attachment[]) {
        const before = provider.requests.length
        store.outbox.book.update(id(), d => ({ ...d, text, attachments: items }))
        store.outbox.send(id())
        expect(box().refusal).toBeUndefined()
        const deadline = Date.now() + 20_000
        while (store.getSnapshot().sessions[id()]!.turn.status !== 'idle') {
            expect(Date.now()).toBeLessThan(deadline)
            await new Promise(done => setTimeout(done, 50))
        }
        const notices = store.getSnapshot().sessions[id()]!.items.filter(i => i.kind === 'notice')
        expect(notices).toEqual([])
        expect(provider.requests.length).toBeGreaterThan(before)
        const body = provider.requests[before]!.body
        for (const item of items) expect(body).toContain(item.data.slice(-200))
    }

    const report = (names: string[], made: Attached) =>
        made.items.forEach((item, i) => {
            // The same size whatever the engine reads: it is sent again with every turn.
            expect(item.data.length).toBeLessThan(1024 * 1024)
            const bytes = Buffer.from(item.data, 'base64')
            const { width, height } = inspect(bytes)
            process.stdout.write(
                `${names.length} image(s): ${names[i]} ${made.sizes[i]} bytes -> ` +
                    `${bytes.length} bytes ${item.mimeType} ${width}x${height}\n`
            )
        })

    it('sends a 2 MB screenshot, which an engine that reads less refuses unshrunk', async () => {
        const made = await attach(['screen.png'])
        report(['screen.png'], made)
        expect(made.sizes[0]).toBeGreaterThan(1_500_000)
        expect(made.refused).toEqual([])
        const raw = 'A'.repeat(Math.ceil(made.sizes[0]! / 3) * 4)
        if (raw.length > store.requestLimit) {
            const whole = { ...made.items[0]!, data: raw }
            store.outbox.book.update(id(), d => ({ ...d, text: 'hi', attachments: [whole] }))
            store.outbox.send(id())
            expect(box().refusal).toBe(TOO_LARGE_TO_SEND)
            expect(box().attachments).toHaveLength(1)
        }
        await send('what does the terminal say?', made.items)
    }, 90_000)

    it('keeps a flat screenshot as PNG at a size that reads', async () => {
        const made = await attach(['flat.png'])
        report(['flat.png'], made)
        await send('read line 3', made.items)
    }, 90_000)

    it('sends a 12-megapixel photo upright and without its place', async () => {
        const made = await attach(['photo.jpg'])
        report(['photo.jpg'], made)
        const bytes = Buffer.from(made.items[0]!.data, 'base64')
        const { width, height } = inspect(bytes)
        expect(height).toBeGreaterThan(width!)
        expect(bytes.includes('GPS-51.5074N')).toBe(false)
        await send('where is this?', made.items)
    }, 90_000)

    it('sends four large pictures in one message with a long text', async () => {
        store.outbox.book.update(id(), d => ({ ...d, text: 'word "q" '.repeat(8000) }))
        const names = ['screen.png', 'photo.jpg', 'screen-2.png', 'photo-2.jpg']
        const made = await attach(names)
        report(names, made)
        expect(made.refused).toEqual([])
        await send(box().text, made.items)
    }, 120_000)

    it('does not hang when the engine refuses a line the app let through', async context => {
        // An engine that reads more than 8 MiB cannot be made to refuse one this way.
        context.skip(engine.client.requestLimit > 8 * 1024 * 1024)
        const image = { type: 'image' as const, mimeType: 'image/png', data: 'A'.repeat(1_100_000) }
        const client = engine.client as unknown as {
            conn: { limitRequests(bytes: number): void }
        }
        client.conn.limitRequests(8 * 1024 * 1024)
        const opened = await engine.client.newSession({ cwd: engine.workspace })
        await expect(
            engine.client.prompt(opened.sessionId, [image], { timeoutMs: 15_000 })
        ).rejects.toMatchObject({ code: -32600, detail: 'request too large' })
        client.conn.limitRequests(engine.client.requestLimit)
    }, 60_000)
})
