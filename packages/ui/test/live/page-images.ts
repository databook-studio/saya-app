/** Runs in the browser: draws test pictures and attaches them as the composer does. */
import type { Attachment } from '../../src/composer/attachments'
import { fitAll } from '../../src/composer/image-room'
import { toBase64 } from '../../src/composer/image-fit'

function canvas(width: number, height: number) {
    const el = document.createElement('canvas')
    el.width = width
    el.height = height
    return [el, el.getContext('2d')!] as const
}

const noise = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => {
    const pixels = ctx.getImageData(x, y, w, h)
    let seed = 7
    for (let i = 0; i < pixels.data.length; i += 4) {
        seed = (seed * 75 + 74) % 65537
        for (let c = 0; c < 3; c++) pixels.data[i + c]! += (seed % 25) - 12
    }
    ctx.putImageData(pixels, x, y)
}

const bytes = (el: HTMLCanvasElement, type: string, quality?: number) =>
    new Promise<Uint8Array>(done =>
        el.toBlob(async blob => done(new Uint8Array(await blob!.arrayBuffer())), type, quality)
    )

/**
 * A retina screen: a light page of small text and a dark terminal, with `picture` rows of a
 * grainy photo in one corner (none for a flat screen).
 */
export async function screenshot(picture = 420): Promise<Uint8Array> {
    const [el, ctx] = canvas(2880, 1800)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 2880, 1800)
    ctx.fillStyle = '#1e1e1e'
    ctx.fillRect(1500, 0, 1380, 1100)
    for (let line = 0; line < 60; line++) {
        ctx.font = '24px ui-monospace, Menlo, monospace'
        ctx.fillStyle = '#222'
        ctx.fillText(
            `${line}: total = items.reduce((sum, x) => sum + x.price, 0) // O0 l1 I|`,
            40,
            40 + line * 29
        )
        if (line < 37) {
            ctx.fillStyle = '#d4d4d4'
            ctx.fillText(
                `$ test run ${line}   ok  ${1000 + line * 37} ms  ~/notes`,
                1540,
                40 + line * 29
            )
        }
    }
    if (picture > 0) {
        const gradient = ctx.createLinearGradient(1500, 1100, 2880, 1800)
        gradient.addColorStop(0, '#247')
        gradient.addColorStop(1, '#fb6')
        ctx.fillStyle = gradient
        ctx.fillRect(1500, 1100, 1380, picture)
        noise(ctx, 1500, 1100, 1380, picture)
    }
    return bytes(el, 'image/png')
}

/** A 12-megapixel camera photo, held upright: stored sideways with orientation 6 and a place. */
export async function photo(): Promise<Uint8Array> {
    const [el, ctx] = canvas(4000, 3000)
    const sky = ctx.createLinearGradient(0, 0, 4000, 3000)
    sky.addColorStop(0, '#68a')
    sky.addColorStop(1, '#342')
    ctx.fillStyle = sky
    ctx.fillRect(0, 0, 4000, 3000)
    for (let i = 0; i < 900; i++) {
        ctx.fillStyle = `hsl(${(i * 37) % 360} 40% ${30 + (i % 40)}%)`
        ctx.beginPath()
        ctx.arc((i * 911) % 4000, (i * 577) % 3000, 20 + (i % 90), 0, 7)
        ctx.fill()
    }
    noise(ctx, 0, 0, 4000, 3000)
    const jpeg = await bytes(el, 'image/jpeg', 0.92)
    const exif = [
        ...[...'Exif\0\0MM'].map(c => c.charCodeAt(0)),
        ...[0, 42, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6, 0, 0, 0, 0, 0, 0],
        ...[...'GPS-51.5074N'].map(c => c.charCodeAt(0)),
    ]
    const app1 = [0xff, 0xe1, (exif.length + 2) >> 8, (exif.length + 2) & 0xff, ...exif]
    const out = new Uint8Array(jpeg.length + app1.length)
    out.set(jpeg.subarray(0, 2))
    out.set(app1, 2)
    out.set(jpeg.subarray(2), 2 + app1.length)
    return out
}

const made = new Map<string, Uint8Array>()

/** Attaches the named pictures into `room` base64 characters, as the composer does. */
export async function attach(names: string[], room: number) {
    const items: Attachment[] = []
    for (const [i, name] of names.entries()) {
        const jpeg = name.startsWith('photo')
        const flat = name.startsWith('flat')
        const source =
            made.get(name) ?? (jpeg ? await photo() : await screenshot(flat ? 0 : undefined))
        made.set(name, source)
        const mimeType = jpeg ? 'image/jpeg' : 'image/png'
        const data = toBase64(source)
        const preview = `data:${mimeType};base64,${data}`
        items.push({ id: `p${i}`, name, mimeType, data, preview })
    }
    const fitted = await fitAll(items, room, undefined)
    return {
        refused: fitted.refused,
        sizes: names.map(name => made.get(name)!.length),
        // The original stays in the page: only what would be sent crosses over.
        items: fitted.items.map(item => ({ ...item, preview: 'data:image/png;base64,' })),
    }
}
