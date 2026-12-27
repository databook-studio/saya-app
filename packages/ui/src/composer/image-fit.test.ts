// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { fitImage, shares, type Codec } from './image-fit'
import { gif, jpeg, latin, png } from './image-samples'

/** Encodes to a size that follows the pixels, so the ladder of choices can be watched. */
function fake(bytesPerPixel: { 'image/png': number; 'image/jpeg': number }, turned = false) {
    const asked: string[] = []
    const codec: Codec = {
        async decode(bytes) {
            const view = new DataView(bytes.buffer, bytes.byteOffset)
            let [width, height] =
                bytes[0] === 0x89
                    ? [view.getUint32(16), view.getUint32(20)]
                    : bytes[0] === 0x47
                      ? [bytes[6]! + bytes[7]! * 256, bytes[8]! + bytes[9]! * 256]
                      : [4000, 3000]
            if (turned) [width, height] = [height, width]
            return {
                width,
                height,
                async encode(w, h, type) {
                    asked.push(`${type} ${w}x${h}`)
                    return new Uint8Array(Math.ceil(w * h * bytesPerPixel[type]))
                },
                close() {},
            }
        },
    }
    return { codec, asked }
}

const flat = { 'image/png': 0.1, 'image/jpeg': 0.08 }
const photo = { 'image/png': 2, 'image/jpeg': 0.15 }
const fit = async (bytes: Uint8Array, max: number, codec: Codec, name = 'shot.png') =>
    fitImage(name, bytes, max, codec)

describe('fitImage', () => {
    it('shrinks each picture as for a 1 MiB request, however much room there is', async () => {
        const { codec, asked } = fake(photo)
        const big = png(2880, 1800, { pad: 2_000_000 })
        const roomy = await fit(big, 16 * 1024 * 1024, codec)
        if (!('ok' in roomy)) throw new Error(roomy.error)
        expect(roomy.ok.smaller).toBe(true)
        expect(roomy.ok.data.length).toBeLessThan(1024 * 1024)
        const tight = fake(photo)
        await fit(big, 1_000_000, tight.codec)
        expect(asked).toEqual(tight.asked)
    })

    it('leaves a small image as it is, and decodes nothing', async () => {
        const { codec, asked } = fake(flat)
        const result = await fit(png(100, 100), 10_000, codec)
        expect(result).toMatchObject({ ok: { mimeType: 'image/png', smaller: false } })
        expect(asked).toEqual([])
    })

    it('takes location data off a small image without decoding it', async () => {
        const { codec, asked } = fake(flat)
        const result = await fit(jpeg(40, 30, { gps: 'GPS-SECRET' }), 10_000, codec)
        if (!('ok' in result)) throw new Error(result.error)
        expect(atob(result.ok.data)).not.toContain('GPS-SECRET')
        expect(asked).toEqual([])
    })

    it('makes a small but turned photo again, so it arrives the right way up', async () => {
        const { codec, asked } = fake(photo, true)
        const result = await fit(jpeg(40, 30, { orientation: 6 }), 1_000_000, codec)
        expect(result).toMatchObject({ ok: { smaller: false, mimeType: 'image/jpeg' } })
        expect(asked[0]).toMatch(/^image\/jpeg 1536x2048$/)
    })

    it('keeps PNG for a flat screenshot, scaled to 2048 on the long side', async () => {
        const { codec, asked } = fake(flat)
        const result = await fit(png(2880, 1800, { pad: 2_000_000 }), 700_000, codec)
        expect(result).toMatchObject({ ok: { mimeType: 'image/png', smaller: true } })
        expect(asked).toEqual(['image/png 2048x1280'])
    })

    it('goes to JPEG before it goes smaller, and never makes a JPEG into PNG', async () => {
        const first = fake(photo)
        await fit(png(2880, 1800, { pad: 2_000_000 }), 700_000, first.codec)
        expect(first.asked).toEqual(['image/png 2048x1280', 'image/jpeg 2048x1280'])
        const second = fake(photo)
        const result = await fit(jpeg(4000, 3000, { pad: 900_000 }), 700_000, second.codec, 'p.jpg')
        expect(result).toMatchObject({ ok: { mimeType: 'image/jpeg' } })
        expect(second.asked.every(a => a.startsWith('image/jpeg'))).toBe(true)
    })

    it('never enlarges', async () => {
        const { codec, asked } = fake(photo)
        await fit(png(600, 400, { pad: 300_000 }), 200_000, codec)
        expect(asked[0]).toBe('image/png 600x400')
    })

    it('refuses a moving GIF that is too large, and keeps one that fits', async () => {
        const { codec } = fake(flat)
        expect(await fit(gif(20, 10, 3), 10_000, codec, 'a.gif')).toMatchObject({
            ok: { mimeType: 'image/gif' },
        })
        const big = await fit(gif(20, 10, 3), 20, codec, 'a.gif')
        expect(big).toEqual({
            error: 'a.gif is an animated GIF too large to send. Attach a still picture instead.',
        })
    })

    it('refuses too many pixels before anything is drawn', async () => {
        const { codec, asked } = fake(flat)
        const result = await fit(png(20_000, 20_000), 700_000, codec)
        expect(result).toEqual({ error: 'shot.png has too many pixels to open.' })
        expect(asked).toEqual([])
    })

    it('says so plainly when the image cannot be opened or takes too long', async () => {
        const broken: Codec = { decode: () => Promise.reject(new Error('InvalidStateError')) }
        expect(await fit(latin('not an image'), 4, broken)).toEqual({
            error: 'shot.png could not be read as an image.',
        })
        const stuck: Codec = { decode: () => new Promise(() => undefined) }
        expect(await fitImage('shot.png', png(9000, 100), 4, stuck, 20)).toEqual({
            error: 'shot.png took too long to make smaller.',
        })
    })

    it('says so when it cannot be made small enough', async () => {
        const { codec } = fake({ 'image/png': 9, 'image/jpeg': 9 })
        expect(await fit(png(3000, 2000, { pad: 100 }), 60, codec)).toEqual({
            error: 'shot.png is too large to send with this message.',
        })
    })
})

describe('shares', () => {
    it('gives small images what they need and splits the rest evenly', () => {
        expect(shares([100, 2000, 3000], 1100)).toEqual([100, 500, 500])
        expect(shares([10, 20], 100)).toEqual([10, 20])
    })
})
