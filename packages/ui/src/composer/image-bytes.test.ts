// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { inspect, stripMetadata } from './image-bytes'
import { gif, jpeg, latin, png, webp } from './image-samples'

const has = (bytes: Uint8Array | undefined, text: string) =>
    Buffer.from(bytes ?? []).includes(Buffer.from(latin(text)))

describe('inspect', () => {
    it('reads the type and size from the bytes, whatever the name says', () => {
        expect(inspect(png(800, 600))).toMatchObject({
            type: 'image/png',
            width: 800,
            height: 600,
        })
        expect(inspect(jpeg(4000, 3000))).toMatchObject({
            type: 'image/jpeg',
            width: 4000,
            height: 3000,
        })
        expect(inspect(gif(20, 10, 1))).toMatchObject({
            type: 'image/gif',
            width: 20,
            animated: false,
        })
        expect(inspect(gif(20, 10, 3)).animated).toBe(true)
        expect(inspect(webp(300, 200))).toMatchObject({
            type: 'image/webp',
            width: 300,
            height: 200,
        })
        expect(inspect(new Uint8Array(4)).type).toBeUndefined()
    })

    it('reads the camera orientation of a JPEG', () => {
        expect(inspect(jpeg(40, 30, { orientation: 6 })).orientation).toBe(6)
        expect(inspect(jpeg(40, 30)).orientation).toBe(1)
    })

    it('follows the first orientation when a file holds two, as the web view does', () => {
        const turned = jpeg(40, 30, { orientation: 6 })
        const upright = jpeg(40, 30, { orientation: 1 })
        const both = Uint8Array.from([...turned.subarray(0, 38), ...upright.subarray(2)])
        expect(inspect(both).orientation).toBe(6)
    })
})

describe('stripMetadata', () => {
    it('drops EXIF, XMP and what is appended after the picture of a JPEG', () => {
        const dirty = jpeg(40, 30, { gps: 'GPS-SECRET', trailer: 'APPENDED-SECRET' })
        const clean = stripMetadata(dirty)
        expect(has(dirty, 'GPS-SECRET')).toBe(true)
        expect(has(clean, 'GPS-SECRET')).toBe(false)
        expect(has(clean, 'APPENDED-SECRET')).toBe(false)
        expect(inspect(clean!)).toMatchObject({ width: 40, height: 30 })
        expect([...clean!.subarray(-2)]).toEqual([0xff, 0xd9])
    })

    it('drops the text and EXIF chunks of a PNG and the EXIF chunk of a WebP', () => {
        const clean = stripMetadata(png(8, 8, { text: 'GPS-SECRET' }))
        expect(has(clean, 'GPS-SECRET')).toBe(false)
        expect(inspect(clean!).width).toBe(8)
        const small = stripMetadata(webp(300, 200, { exif: 'GPS-SECRET' }))!
        expect(has(small, 'GPS-SECRET')).toBe(false)
        expect(new DataView(small.buffer).getUint32(4, true)).toBe(small.length - 8)
    })

    it('gives up on a file it cannot follow, so it is made again instead', () => {
        expect(stripMetadata(jpeg(40, 30).subarray(0, 12))).toBeUndefined()
        expect(stripMetadata(png(8, 8).subarray(0, 20))).toBeUndefined()
    })
})
