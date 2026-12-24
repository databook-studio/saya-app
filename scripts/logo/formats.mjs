// The few picture formats the icons need, read and written here so that making them again
// needs nothing but the repository: PNG (read), ICO, ICNS and BMP.
import { inflateSync } from 'node:zlib'

/** [width, height] from a PNG's header. */
export const pngSize = png => [png.readUInt32BE(16), png.readUInt32BE(20)]

/** RGBA pixels of an 8-bit RGBA PNG, which is what the renderer writes. */
export function pixels(png) {
    const [width, height] = pngSize(png)
    if (png[24] !== 8 || png[25] !== 6 || png[28] !== 0) throw new Error('not an 8-bit RGBA PNG')
    const data = []
    for (let at = 8; at < png.length;) {
        const length = png.readUInt32BE(at)
        const type = png.toString('latin1', at + 4, at + 8)
        if (type === 'IDAT') data.push(png.subarray(at + 8, at + 8 + length))
        at += 12 + length
    }
    const raw = inflateSync(Buffer.concat(data))
    const row = width * 4
    const out = Buffer.alloc(row * height)
    for (let y = 0; y < height; y++) {
        const filter = raw[y * (row + 1)]
        for (let x = 0; x < row; x++) {
            const a = x >= 4 ? out[y * row + x - 4] : 0
            const b = y > 0 ? out[(y - 1) * row + x] : 0
            const c = x >= 4 && y > 0 ? out[(y - 1) * row + x - 4] : 0
            const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)]
            const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
            const guess = [0, a, b, (a + b) >> 1, paeth][filter]
            out[y * row + x] = (raw[y * (row + 1) + 1 + x] + guess) & 0xff
        }
    }
    return out
}

/** A bitmap inside an ICO: bottom-up BGRA, then the (unused) 1-bit mask. */
function dib(png) {
    const [width, height] = pngSize(png)
    const rgba = pixels(png)
    const mask = Math.ceil(width / 32) * 4 * height
    const out = Buffer.alloc(40 + width * height * 4 + mask)
    out.writeUInt32LE(40, 0)
    out.writeInt32LE(width, 4)
    out.writeInt32LE(height * 2, 8)
    out.writeUInt16LE(1, 12)
    out.writeUInt16LE(32, 14)
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = ((height - 1 - y) * width + x) * 4
            const [r, g, b, a] = rgba.subarray(from, from + 4)
            out.set([b, g, r, a], 40 + (y * width + x) * 4)
        }
    }
    return out
}

/** An ICO from PNGs: bitmaps below 256 (the installer tool reads those), PNG at 256. */
export function ico(pngs) {
    const images = pngs.map(png => ({ size: pngSize(png)[0], data: png }))
    for (const image of images) if (image.size < 256) image.data = dib(image.data)
    const head = Buffer.alloc(6 + 16 * images.length)
    head.writeUInt16LE(1, 2)
    head.writeUInt16LE(images.length, 4)
    let offset = head.length
    images.forEach((image, i) => {
        const at = 6 + 16 * i
        head[at] = head[at + 1] = image.size % 256
        head.writeUInt16LE(1, at + 4)
        head.writeUInt16LE(32, at + 6)
        head.writeUInt32LE(image.data.length, at + 8)
        head.writeUInt32LE(offset, at + 12)
        offset += image.data.length
    })
    return Buffer.concat([head, ...images.map(image => image.data)])
}

export function icoEntries(file) {
    return Array.from({ length: file.readUInt16LE(4) }, (_, i) => ({
        size: file[6 + 16 * i] || 256,
    }))
}

/** The 16 and 32 pixel entries of an ICNS: colour planes, run-length coded, and alpha. */
function planes(png) {
    const rgba = pixels(png)
    const count = rgba.length / 4
    const packed = []
    for (const channel of [0, 1, 2]) {
        for (let at = 0; at < count; at += 128) {
            const run = Math.min(128, count - at)
            packed.push(run - 1)
            for (let i = 0; i < run; i++) packed.push(rgba[(at + i) * 4 + channel])
        }
    }
    return [Buffer.from(packed), Buffer.from(rgba.filter((_, i) => i % 4 === 3))]
}

const chunk = (type, data) => {
    const head = Buffer.alloc(8)
    head.write(type, 0, 'latin1')
    head.writeUInt32BE(data.length + 8, 4)
    return Buffer.concat([head, data])
}

/** An ICNS from a picture of each pixel size. */
export function icns(png) {
    const [small, smallAlpha] = planes(png[16])
    const [medium, mediumAlpha] = planes(png[32])
    const chunks = [
        chunk('is32', small),
        chunk('s8mk', smallAlpha),
        chunk('il32', medium),
        chunk('l8mk', mediumAlpha),
        ...[
            ['ic07', 128],
            ['ic08', 256],
            ['ic09', 512],
            ['ic10', 1024],
            ['ic11', 32],
            ['ic12', 64],
            ['ic13', 256],
            ['ic14', 512],
        ].map(([type, size]) => chunk(type, png[size])),
    ]
    return chunk('icns', Buffer.concat(chunks))
}

export function icnsEntries(file) {
    const entries = []
    for (let at = 8; at < file.length; at += file.readUInt32BE(at + 4)) {
        entries.push({ type: file.toString('latin1', at, at + 4) })
    }
    return entries
}

/** A 24-bit BMP of the top-left `width` by `height` of an opaque picture. */
export function bmp(png, width, height) {
    const rgba = pixels(png)
    const [full] = pngSize(png)
    const row = (width * 3 + 3) & ~3
    const out = Buffer.alloc(54 + row * height)
    out.write('BM', 0)
    out.writeUInt32LE(out.length, 2)
    out.writeUInt32LE(54, 10)
    out.writeUInt32LE(40, 14)
    out.writeInt32LE(width, 18)
    out.writeInt32LE(height, 22)
    out.writeUInt16LE(1, 26)
    out.writeUInt16LE(24, 28)
    out.writeUInt32LE(row * height, 34)
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const from = ((height - 1 - y) * full + x) * 4
            const [r, g, b] = rgba.subarray(from, from + 3)
            out.set([b, g, r], 54 + y * row + x * 3)
        }
    }
    return out
}
