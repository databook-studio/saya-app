import type { DocumentLimits } from '@saya/acp-client'
import { nextFileId, sizeLabel, type TextAttachment, type TextResult } from './file-attach'

/**
 * PDFs waiting to go with a prompt. The page never reads inside one: the engine does. Here they
 * are only bytes, held as the base64 they travel as, and measured before they are read.
 */

export const isDocument = (file: TextAttachment): boolean => file.data !== undefined

/** Whether a picked file is a PDF, by its type, name or first bytes. */
export async function looksLikePdf(file: File): Promise<boolean> {
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) return true
    return (
        (await file
            .slice(0, 5)
            .text()
            .catch(() => '')) === '%PDF-'
    )
}

const base64Length = (bytes: number) => Math.ceil(bytes / 3) * 4

/**
 * Why a PDF of this size cannot be added, if it cannot. `room` is the base64 the message still
 * has space for, when that is known.
 */
export function documentRefusal(
    name: string,
    size: number,
    kept: readonly TextAttachment[],
    limits: DocumentLimits,
    room: number | undefined
): string | undefined {
    if (kept.filter(isDocument).length >= limits.maxDocuments)
        return `You can attach up to ${limits.maxDocuments} PDFs.`
    if (size === 0) return `${name} is empty.`
    if (size > limits.maxBytes)
        return `${name} is too large to attach (over ${sizeLabel(limits.maxBytes)}).`
    if (room !== undefined && base64Length(size) > room)
        return `${name} does not fit in one message: with what is already in it, this engine takes a file of up to ${sizeLabel((room * 3) / 4)}.`
}

export const documentAttachment = (name: string, size: number, data: string): TextAttachment => ({
    id: nextFileId(),
    name,
    size,
    text: '',
    data,
    cut: false,
})

/** Reads one picked PDF. The browser encodes it away from the page, so typing carries on. */
export async function readDocument(
    file: File,
    kept: readonly TextAttachment[],
    limits: DocumentLimits,
    room: number | undefined
): Promise<TextResult> {
    const why = documentRefusal(file.name, file.size, kept, limits, room)
    if (why) return { error: why }
    const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
    }).catch(() => undefined)
    const data = url?.split(',')[1]
    if (!data) return { error: `${file.name} could not be read.` }
    return { ok: documentAttachment(file.name, file.size, data) }
}
