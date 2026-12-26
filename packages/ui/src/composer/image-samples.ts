/** Small hand-made image files for tests: structure only, no real pixels. */
export const latin = (text: string) => Uint8Array.from(text, c => c.charCodeAt(0))

const join = (...parts: (Uint8Array | number[])[]) =>
    Uint8Array.from(parts.flatMap(part => [...part]))
const be16 = (n: number) => [n >> 8, n & 0xff]
const be32 = (n: number) => [(n >>> 24) & 0xff, (n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff]
const le32 = (n: number) => be32(n).reverse()

const chunk = (type: string, data: Uint8Array | number[]) =>
    join(be32(data.length), latin(type), data, [0, 0, 0, 0])

export function png(width: number, height: number, meta: { text?: string; pad?: number } = {}) {
    return join(
        [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
        chunk('IHDR', [...be32(width), ...be32(height), 8, 6, 0, 0, 0]),
        meta.text ? chunk('tEXt', latin(meta.text)) : [],
        chunk('IDAT', new Uint8Array(meta.pad ?? 4)),
        chunk('IEND', [])
    )
}

const segment = (marker: number, data: Uint8Array | number[]) =>
    join([0xff, marker], be16(data.length + 2), data)

export function jpeg(
    width: number,
    height: number,
    meta: { orientation?: number; gps?: string; trailer?: string; pad?: number } = {}
) {
    const tiff = join(
        latin('MM'),
        [0, 42, ...be32(8), ...be16(1), 0x01, 0x12, 0, 3, ...be32(1)],
        [...be16(meta.orientation ?? 1), 0, 0, ...be32(0)],
        latin(meta.gps ?? '')
    )
    return join(
        [0xff, 0xd8],
        meta.orientation || meta.gps ? segment(0xe1, join(latin('Exif\0\0'), tiff)) : [],
        segment(0xc0, [8, ...be16(height), ...be16(width), 1, 1, 0x11, 0]),
        segment(0xda, [1, 1, 0, 0, 63, 0]),
        new Uint8Array(meta.pad ?? 4).fill(7),
        [0xff, 0x00, 0xff, 0xd9],
        latin(meta.trailer ?? '')
    )
}

export function gif(width: number, height: number, frames: number) {
    const frame = [0x2c, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 0x44, 1, 0]
    return join(
        latin('GIF89a'),
        [width & 0xff, width >> 8, height & 0xff, height >> 8, 0, 0, 0],
        ...Array.from({ length: frames }, () => frame),
        [0x3b]
    )
}

export function webp(width: number, height: number, meta: { exif?: string } = {}) {
    const riff = (type: string, data: Uint8Array | number[]) =>
        join(latin(type), le32(data.length), data, data.length % 2 ? [0] : [])
    const three = (n: number) => le32(n - 1).slice(0, 3)
    const body = join(
        latin('WEBP'),
        riff('VP8X', [meta.exif ? 8 : 0, 0, 0, 0, ...three(width), ...three(height)]),
        riff('VP8 ', [0, 0, 0, 0]),
        meta.exif ? riff('EXIF', latin(meta.exif)) : []
    )
    return join(latin('RIFF'), le32(body.length), body)
}
