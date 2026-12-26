import { MAX_IMAGE_BYTES, MAX_IMAGES } from '../state/limits'
import type { ImageAttachment } from '../state/types'
import { leftOut, type LeftOut } from './left-out'

export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

export interface Attachment extends ImageAttachment {
    /** Local id, stable across renders. */
    id: string
    /** A `data:` URL of the file as picked: the thumbnail, and what is made smaller from. */
    preview: string
    /** True when what is sent is not the original, to fit in the message. */
    smaller?: boolean
}

export type AttachResult = { ok: Attachment } | LeftOut

let counter = 0

/** Reads one picked file into an attachment, or says why it cannot be attached. */
export async function readImage(file: File, current: number): Promise<AttachResult> {
    const { name } = file
    if (current >= MAX_IMAGES)
        return leftOut(name, `${MAX_IMAGES} pictures at most in one message.`)
    if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
        return { name, error: `${name} is not a PNG, JPEG, WebP or GIF image.` }
    }
    if (file.size > MAX_IMAGE_BYTES) {
        return { name, error: `${name} is over ${MAX_IMAGE_BYTES / 1024 / 1024} MB.` }
    }
    const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
    }).catch(() => undefined)
    const data = url?.split(',')[1]
    if (!url || !data) return { name, error: `${name} could not be read.` }
    return {
        ok: { id: `a${++counter}`, name, mimeType: file.type, data, preview: url },
    }
}
