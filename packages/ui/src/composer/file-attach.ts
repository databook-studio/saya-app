import type { ContextItem } from '@saya/acp-client'
import { leftOut, type LeftOut } from './left-out'

/** What the engine takes as attached context (`contextAttach` in `initialize`). */
export interface AttachLimits {
    maxItems: number
    maxItemBytes: number
    maxTotalBytes: number
}

/** A text file waiting to go with a prompt: only the part that will be sent is kept. */
export interface TextAttachment {
    /** Local id, stable across renders. */
    id: string
    name: string
    /** The whole file's size in bytes. */
    size: number
    text: string
    /** True when the file is longer than what is sent. */
    cut: boolean
    /** A document's bytes in base64, sent whole for the engine to read; `text` is then empty. */
    data?: string
    /** The type of that document. */
    type?: string
}

export type TextResult = { ok: TextAttachment } | LeftOut

/** Larger files are refused outright rather than sent as a sliver. */
export const MAX_FILE_BYTES = 5 * 1024 * 1024
/** How much of a file is ever read. */
export const MAX_HEAD_BYTES = 64 * 1024
/** Room the engine needs around each file for its own label and markers. */
const ITEM_OVERHEAD = 512
const LEAST_WORTH_SENDING = 1024

let counter = 0
export const nextFileId = () => `f${++counter}`

export const byteLength = (text: string) => new TextEncoder().encode(text).length

export const sizeLabel = (bytes: number): string =>
    bytes < 1024 * 1024
        ? `${Math.max(1, Math.round(bytes / 1024))} KB`
        : `${(bytes / 1024 / 1024).toFixed(1)} MB`

const isPdf = (name: string, head: Uint8Array) =>
    /\.pdf$/i.test(name) || String.fromCharCode(...head.subarray(0, 5)) === '%PDF-'

/** UTF-8 text, or undefined. A character cut at the end of `bytes` is left off, not an error. */
function decode(bytes: Uint8Array): string | undefined {
    if (bytes.includes(0)) return undefined
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: true })
    } catch {
        return undefined
    }
}

/**
 * Turns the start of a file into an attachment, or says plainly why it cannot be one.
 * `kept` are the files already waiting: the engine bounds how many and how much.
 */
export function textAttachment(
    name: string,
    size: number,
    head: Uint8Array,
    waiting: readonly TextAttachment[],
    limits: AttachLimits
): TextResult {
    const kept = waiting.filter(f => f.data === undefined)
    if (kept.length >= limits.maxItems)
        return leftOut(name, `${limits.maxItems} files at most in one message.`)
    // Picked and pasted images take the image path; one dropped from the desktop ends up here.
    if (/\.(png|jpe?g|webp|gif)$/i.test(name))
        return { name, error: `${name} is an image: add it with "Attach files" or paste it.` }
    if (isPdf(name, head)) return leftOut(name, 'this engine cannot read PDF files.')
    if (size > MAX_FILE_BYTES)
        return {
            name,
            error: `${name} is too large to attach (over ${MAX_FILE_BYTES / 1024 / 1024} MB).`,
        }
    if (size === 0) return { name, error: `${name} is empty.` }
    const used = kept.reduce((sum, f) => sum + byteLength(f.text), 0)
    const room = limits.maxTotalBytes - used - ITEM_OVERHEAD * (kept.length + 1)
    const allowed = Math.min(limits.maxItemBytes, room)
    if (allowed < Math.min(LEAST_WORTH_SENDING, size))
        return leftOut(name, 'there is too much text for one message.')
    const text = decode(head.subarray(0, allowed))
    if (text === undefined) return { name, error: `${name} is not a text file.` }
    return { ok: { id: nextFileId(), name, size, text, cut: size > allowed } }
}

export const readHead = (file: File) =>
    new Promise<Uint8Array>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
        reader.onerror = () => reject(reader.error)
        reader.readAsArrayBuffer(file.slice(0, MAX_HEAD_BYTES))
    })

export async function readTextFile(
    file: File,
    kept: readonly TextAttachment[],
    limits: AttachLimits
): Promise<TextResult> {
    const head = await readHead(file).catch(() => undefined)
    if (!head) return { name: file.name, error: `${file.name} could not be read.` }
    return textAttachment(file.name, file.size, head, kept, limits)
}

/** The bounded context block a file travels as; its label says when only the start is there. */
export function fileContext(file: TextAttachment): ContextItem {
    const language = /\.([\w+-]{1,20})$/.exec(file.name)?.[1]?.toLowerCase()
    const part = `first ${sizeLabel(byteLength(file.text))} of ${sizeLabel(file.size)}`
    return {
        kind: 'text',
        label: file.cut ? `${file.name} (${part})` : file.name,
        ...(language ? { language } : {}),
        text: file.text,
    }
}
