import { MAX_SENT_IMAGE_BYTES } from '../state/limits'
import { inspect, stripMetadata, type ImageType } from './image-bytes'

/** Opens an image and draws it again at another size. The browser's own, except in tests. */
export interface Codec {
    decode(bytes: Uint8Array, type: string): Promise<Decoded>
}

export interface Decoded {
    /** As the picture is meant to be seen: the camera orientation already applied. */
    width: number
    height: number
    encode(width: number, height: number, type: Target, quality: number): Promise<Uint8Array>
    close(): void
}

type Target = 'image/png' | 'image/jpeg'

export interface Fitted {
    /** Base64, as it goes in the request. */
    data: string
    mimeType: string
    /** True when it was made again to fit. */
    smaller: boolean
}

export type FitResult = { ok: Fitted } | { error: string }

/** Refused before decoding: a small file can unpack into more memory than the app has. */
export const MAX_PIXELS = 60_000_000
const MAX_SIDE = 30_000
export const FIT_TIME_LIMIT_MS = 20_000
/** Long sides tried in turn. At 2048, small text in a screenshot is still readable. */
const LONG_EDGES = [2048, 1600, 1280, 1024, 768]

export const base64Length = (bytes: number) => 4 * Math.ceil(bytes / 3)

export function toBase64(bytes: Uint8Array): string {
    let binary = ''
    for (let at = 0; at < bytes.length; at += 0x8000)
        binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000))
    return btoa(binary)
}

export const fromBase64 = (data: string): Uint8Array =>
    Uint8Array.from(atob(data), c => c.charCodeAt(0))

export const browserCodec: Codec = {
    async decode(bytes, type) {
        // A bitmap, not an <img>: the content security policy allows no blob address.
        const bitmap = await createImageBitmap(new Blob([bytes as BlobPart], { type }), {
            imageOrientation: 'from-image',
        })
        return {
            width: bitmap.width,
            height: bitmap.height,
            async encode(width, height, target, quality) {
                const canvas = document.createElement('canvas')
                canvas.width = width
                canvas.height = height
                const context = canvas.getContext('2d')
                if (!context) throw new Error('no canvas')
                // JPEG has no transparency: what was clear becomes white, not black.
                if (target === 'image/jpeg') {
                    context.fillStyle = '#fff'
                    context.fillRect(0, 0, width, height)
                }
                context.imageSmoothingQuality = 'high'
                context.drawImage(bitmap, 0, 0, width, height)
                const blob = await new Promise<Blob | null>(done =>
                    canvas.toBlob(done, target, quality)
                )
                if (!blob) throw new Error('not encoded')
                return new Uint8Array(await blob.arrayBuffer())
            },
            close: () => bitmap.close(),
        }
    },
}

/** PNG first for flat pictures; a photo never becomes a PNG. Smaller only when quality fails. */
async function ladder(
    decoded: Decoded,
    source: ImageType | undefined,
    max: number,
    stopped: () => boolean
): Promise<{ bytes: Uint8Array; type: Target } | undefined> {
    const choices: [Target, number][] = [
        ...(source === 'image/jpeg' ? [] : [['image/png', 1] as [Target, number]]),
        ['image/jpeg', 0.85],
        ['image/jpeg', 0.72],
    ]
    const long = Math.max(decoded.width, decoded.height)
    let last = ''
    for (const edge of LONG_EDGES) {
        const scale = Math.min(1, edge / long)
        const width = Math.max(1, Math.round(decoded.width * scale))
        const height = Math.max(1, Math.round(decoded.height * scale))
        if (`${width}x${height}` === last) continue
        last = `${width}x${height}`
        for (const [type, quality] of choices) {
            if (stopped()) return undefined
            const bytes = await decoded.encode(width, height, type, quality)
            if (base64Length(bytes.length) <= max) return { bytes, type }
        }
    }
    return undefined
}

/**
 * The image as it should be sent in at most `room` base64 characters, and never over the
 * engine's bound for one picture: as it is (without its location data) when that fits,
 * otherwise made smaller. Never enlarged.
 */
export async function fitImage(
    name: string,
    bytes: Uint8Array,
    room: number,
    codec: Codec = browserCodec,
    timeLimit = FIT_TIME_LIMIT_MS,
    declared = 'image/png'
): Promise<FitResult> {
    const max = Math.min(room, base64Length(MAX_SENT_IMAGE_BYTES))
    const info = inspect(bytes)
    const { width = 0, height = 0 } = info
    if (width * height > MAX_PIXELS || Math.max(width, height) > MAX_SIDE)
        return { error: `${name} has too many pixels to open.` }
    const mimeType = info.type ?? declared
    const clean = info.type ? stripMetadata(bytes) : bytes
    if (clean && info.orientation === 1 && base64Length(clean.length) <= max)
        return { ok: { data: toBase64(clean), mimeType, smaller: false } }
    if (info.animated) {
        const kind = mimeType === 'image/gif' ? 'GIF' : 'picture'
        return {
            error: `${name} is an animated ${kind} too large to send. Attach a still picture instead.`,
        }
    }
    let late = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const work = async (): Promise<FitResult> => {
        const decoded = await codec.decode(bytes, mimeType)
        try {
            if (decoded.width * decoded.height > MAX_PIXELS)
                return { error: `${name} has too many pixels to open.` }
            const made = await ladder(decoded, info.type, max, () => late)
            if (!made) return { error: `${name} is too large to send with this message.` }
            const smaller = base64Length(bytes.length) > max
            return { ok: { data: toBase64(made.bytes), mimeType: made.type, smaller } }
        } finally {
            decoded.close()
        }
    }
    try {
        return await Promise.race([
            work(),
            new Promise<FitResult>(done => {
                timer = setTimeout(() => {
                    late = true
                    done({ error: `${name} took too long to make smaller.` })
                }, timeLimit)
            }),
        ])
    } catch {
        return { error: `${name} could not be read as an image.` }
    } finally {
        clearTimeout(timer)
    }
}

/** Splits `total` between images: a small one takes what it needs, the rest share evenly. */
export function shares(sizes: readonly number[], total: number): number[] {
    const out = new Array<number>(sizes.length).fill(0)
    const order = sizes.map((size, i) => [size, i] as const).sort((a, b) => a[0] - b[0])
    let left = total
    order.forEach(([size, i], done) => {
        out[i] = Math.min(size, Math.floor(left / (order.length - done)))
        left -= out[i]!
    })
    return out
}
