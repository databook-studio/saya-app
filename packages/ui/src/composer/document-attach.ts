import type { DocumentLimits } from '@saya/acp-client'
import { documentType } from './document-kind'
import { leftOut, type LeftOut } from './left-out'
import {
    nextFileId,
    readHead,
    sizeLabel,
    type TextAttachment,
    type TextResult,
} from './file-attach'

/**
 * Documents waiting to go with a prompt. The page never reads inside one: the engine does. Here they
 * are only bytes, held as the base64 they travel as, and measured before they are read.
 */

export const isDocument = (file: TextAttachment): boolean => file.data !== undefined

/** The type to send a picked file as, or undefined when the engine does not read its kind. */
export async function pickedType(file: File, limits: DocumentLimits): Promise<string | undefined> {
    return documentType(file, await readHead(file).catch(() => new Uint8Array()), limits)
}

const base64Length = (bytes: number) => Math.ceil(bytes / 3) * 4

/**
 * Why a document of this size cannot be added, if it cannot. `room` is the base64 the message still
 * has space for, when that is known.
 */
export function documentRefusal(
    name: string,
    size: number,
    kept: readonly TextAttachment[],
    limits: DocumentLimits,
    room: number | undefined
): LeftOut | undefined {
    const refused = (error: string): LeftOut => ({ name, error })
    if (kept.filter(isDocument).length >= limits.maxDocuments)
        return leftOut(name, `${limits.maxDocuments} documents at most in one message.`)
    if (size === 0) return refused(`${name} is empty.`)
    if (size > limits.maxBytes)
        return refused(`${name} is too large to attach (over ${sizeLabel(limits.maxBytes)}).`)
    if (room !== undefined && base64Length(size) > room)
        return refused(
            `${name} does not fit in one message: with what is already in it, this engine takes a file of up to ${sizeLabel((room * 3) / 4)}.`
        )
}

export const documentAttachment = (
    name: string,
    type: string,
    size: number,
    data: string
): TextAttachment => ({
    id: nextFileId(),
    name,
    size,
    text: '',
    type,
    data,
    cut: false,
})

/** Reads one picked document. The browser encodes it away from the page, so typing carries on. */
export async function readDocument(
    file: File,
    type: string,
    kept: readonly TextAttachment[],
    limits: DocumentLimits,
    room: number | undefined
): Promise<TextResult> {
    const why = documentRefusal(file.name, file.size, kept, limits, room)
    if (why) return why
    const url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result))
        reader.onerror = () => reject(reader.error)
        reader.readAsDataURL(file)
    }).catch(() => undefined)
    const data = url?.split(',')[1]
    if (!data) return { name: file.name, error: `${file.name} could not be read.` }
    return { ok: documentAttachment(file.name, type, file.size, data) }
}
