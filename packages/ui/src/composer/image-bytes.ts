/**
 * What an image file says about itself, read from its bytes without decoding it: the real type,
 * the size in pixels, whether it moves, and how the camera was held. Also the same file without
 * its location data and other notes. The bytes are untrusted: every read is bounds-checked.
 */
export type ImageType = 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'

export interface ImageInfo {
    type?: ImageType
    width?: number
    height?: number
    animated: boolean
    /** EXIF orientation; 1 is the right way up. */
    orientation: number
}

const text = (b: Uint8Array, at: number, length: number) =>
    String.fromCharCode(...b.subarray(at, at + length))
const be16 = (b: Uint8Array, at: number) => (b[at]! << 8) | b[at + 1]!
const be32 = (b: Uint8Array, at: number) => be16(b, at) * 65536 + be16(b, at + 2)
const le16 = (b: Uint8Array, at: number) => b[at]! | (b[at + 1]! << 8)
const le24 = (b: Uint8Array, at: number) => le16(b, at) + b[at + 2]! * 65536
const le32 = (b: Uint8Array, at: number) => le16(b, at) + le16(b, at + 2) * 65536

function join(parts: readonly Uint8Array[]): Uint8Array {
    const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0))
    let at = 0
    for (const part of parts) {
        out.set(part, at)
        at += part.length
    }
    return out
}

/** The orientation in a TIFF block, as EXIF stores it. */
function orientationIn(tiff: Uint8Array): number {
    const little = text(tiff, 0, 2) === 'II'
    const short = little ? le16 : be16
    const long = little ? le32 : be32
    if (tiff.length < 8) return 1
    const ifd = long(tiff, 4)
    if (ifd + 2 > tiff.length) return 1
    for (let i = 0; i < short(tiff, ifd); i++) {
        const at = ifd + 2 + i * 12
        if (at + 12 > tiff.length) break
        if (short(tiff, at) !== 0x0112) continue
        const value = short(tiff, at + 8)
        return value >= 1 && value <= 8 ? value : 1
    }
    return 1
}

interface Read {
    info: ImageInfo
    /** The file without its notes; absent when the file could not be followed to its end. */
    clean?: Uint8Array
}

const PNG_NOTES = new Set(['eXIf', 'tEXt', 'zTXt', 'iTXt', 'tIME'])

function readPng(b: Uint8Array): Read {
    const info: ImageInfo = { type: 'image/png', animated: false, orientation: 1 }
    const kept = [b.subarray(0, 8)]
    for (let at = 8; at + 12 <= b.length;) {
        const length = be32(b, at)
        const type = text(b, at + 4, 4)
        const end = at + 12 + length
        if (end > b.length) break
        if (type === 'IHDR' && length >= 8) {
            info.width = be32(b, at + 8)
            info.height = be32(b, at + 12)
        }
        if (type === 'acTL') info.animated = true
        if (type === 'eXIf') info.orientation = orientationIn(b.subarray(at + 8, end - 4))
        if (!PNG_NOTES.has(type)) kept.push(b.subarray(at, end))
        if (type === 'IEND') return { info, clean: join(kept) }
        at = end
    }
    return { info }
}

function readJpeg(b: Uint8Array): Read {
    const info: ImageInfo = { type: 'image/jpeg', animated: false, orientation: 1 }
    const kept = [b.subarray(0, 2)]
    let turned = false
    let at = 2
    while (at + 2 <= b.length) {
        if (b[at] !== 0xff) break
        const marker = b[at + 1]!
        if (marker === 0xff) {
            at += 1
            continue
        }
        if (marker === 0xd9) {
            // Whatever follows the picture (a second image, a video) is left behind.
            kept.push(b.subarray(at, at + 2))
            return { info, clean: join(kept) }
        }
        if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            kept.push(b.subarray(at, at + 2))
            at += 2
            continue
        }
        if (at + 4 > b.length) break
        const end = at + 2 + be16(b, at + 2)
        if (end > b.length || end < at + 4) break
        const exif = marker === 0xe1 && text(b, at + 4, 6) === 'Exif\0\0'
        // The first one counts, as in the web view that draws the picture.
        if (exif && !turned) {
            info.orientation = orientationIn(b.subarray(at + 10, end))
            turned = true
        }
        const frame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)
        if (frame && at + 9 <= end) {
            info.height = be16(b, at + 5)
            info.width = be16(b, at + 7)
        }
        const note =
            marker === 0xe1 ||
            marker === 0xed ||
            marker === 0xfe ||
            (marker === 0xe2 && text(b, at + 4, 4) === 'MPF\0')
        if (!note) kept.push(b.subarray(at, end))
        at = end
        if (marker !== 0xda) continue
        // The picture data runs to the next marker that is not a restart or a stuffed byte.
        let next = at
        while (next + 1 < b.length) {
            const after = b[next + 1]!
            const data = after === 0 || after === 0xff || (after >= 0xd0 && after <= 0xd7)
            if (b[next] === 0xff && !data) break
            next += 1
        }
        kept.push(b.subarray(at, next))
        at = next
    }
    return { info }
}

function readWebp(b: Uint8Array): Read {
    const info: ImageInfo = { type: 'image/webp', animated: false, orientation: 1 }
    const kept: Uint8Array[] = []
    let at = 12
    while (at + 8 <= b.length) {
        const type = text(b, at, 4)
        const length = le32(b, at + 4)
        const data = at + 8
        const end = data + length + (length % 2)
        if (data + length > b.length) return { info }
        let chunk = b.subarray(at, end)
        if (type === 'VP8X' && length >= 10) {
            info.animated = (b[data]! & 0x02) !== 0
            info.width = le24(b, data + 4) + 1
            info.height = le24(b, data + 7) + 1
            chunk = chunk.slice()
            chunk[8] = chunk[8]! & ~0x0c
        } else if (type === 'VP8 ' && length >= 10 && !info.width) {
            info.width = le16(b, data + 6) & 0x3fff
            info.height = le16(b, data + 8) & 0x3fff
        } else if (type === 'VP8L' && length >= 5 && !info.width) {
            const bits = le32(b, data + 1)
            info.width = (bits & 0x3fff) + 1
            info.height = (Math.floor(bits / 16384) & 0x3fff) + 1
        }
        if (type === 'EXIF') info.orientation = orientationIn(b.subarray(data, data + length))
        else if (type !== 'XMP ') kept.push(chunk)
        at = end
    }
    const body = join([b.subarray(8, 12), ...kept])
    const size = body.length
    const header = [size, size >> 8, size >> 16, size >> 24].map(n => n & 0xff)
    return { info, clean: join([b.subarray(0, 4), Uint8Array.from(header), body]) }
}

function readGif(b: Uint8Array): Read {
    const info: ImageInfo = { type: 'image/gif', animated: false, orientation: 1 }
    if (b.length < 13) return { info }
    info.width = le16(b, 6)
    info.height = le16(b, 8)
    const table = (packed: number) => (packed & 0x80 ? 3 * 2 ** ((packed & 7) + 1) : 0)
    /** Past a chain of length-prefixed sub-blocks. */
    const skip = (at: number) => {
        while (at < b.length && b[at] !== 0) at += b[at]! + 1
        return at + 1
    }
    let at = 13 + table(b[10]!)
    let frames = 0
    while (at < b.length && frames < 2) {
        if (b[at] === 0x2c && at + 10 <= b.length) {
            frames += 1
            at = skip(at + 10 + table(b[at + 9]!) + 1)
        } else if (b[at] === 0x21) at = skip(at + 2)
        else break
    }
    info.animated = frames > 1
    // GIF holds no camera data: it goes as it is.
    return { info, clean: b }
}

function read(b: Uint8Array): Read {
    if (b.length >= 8 && text(b, 0, 8) === '\x89PNG\r\n\x1a\n') return readPng(b)
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return readJpeg(b)
    if (text(b, 0, 4) === 'RIFF' && text(b, 8, 4) === 'WEBP') return readWebp(b)
    if (/^GIF8[79]a$/.test(text(b, 0, 6))) return readGif(b)
    return { info: { animated: false, orientation: 1 } }
}

export const inspect = (bytes: Uint8Array): ImageInfo => read(bytes).info

/** The file without location data and notes; undefined when it cannot be followed. */
export const stripMetadata = (bytes: Uint8Array): Uint8Array | undefined => read(bytes).clean
