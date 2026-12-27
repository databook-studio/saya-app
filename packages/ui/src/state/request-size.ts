import {
    documentBlock,
    LimitError,
    promptFrameBytes,
    RpcError,
    type PromptBlock,
} from '@saya/acp-client'
import { isDocument } from '../composer/document-attach'
import { mentionBlock } from '../composer/mentions'
import { pasteBlock } from '../composer/pastes'
import { fileContext, type TextAttachment } from '../composer/file-attach'
import type { ImageAttachment } from './types'

/** Kept free below the engine's limit, for what is not measured here. */
const MARGIN = 8 * 1024
/** Room for images is given in these steps, so typing does not remake them at every key. */
const STEP = 32 * 1024
/** An image block's own JSON around its data. */
const PER_IMAGE = 100
/** Stands for a session id that is not known yet. */
const ANY_SESSION = 'x'.repeat(64)

export const TOO_LARGE_TO_SEND = 'This message is too large to send. Remove an image or some text.'
export const TOO_LARGE_WITH_DOCUMENT =
    'This message is too large to send. Remove a picture, a document or some text.'
export const TOO_LARGE_TEXT = 'This message is too large to send. Shorten it or remove a file.'

/** The blocks a message's mentioned files and pasted texts become. */
export const extraBlocks = (
    cwd: string,
    mentions: readonly string[],
    pastes: readonly string[]
): PromptBlock[] => [
    ...mentions.flatMap(p => mentionBlock(cwd, p) ?? []),
    ...pastes.map(pasteBlock),
]

/** What `session/prompt` is given for a message: the one shape that is sent and measured. */
export function promptRequest(
    text: string,
    extra: readonly PromptBlock[],
    images: readonly ImageAttachment[],
    files: readonly TextAttachment[]
) {
    const documents = files.filter(isDocument).map(f => documentBlock(f.name, f.type!, f.data!))
    const texts = files.filter(f => !isDocument(f))
    // The engine refuses a prompt with no blocks, so files alone are named in one.
    const said =
        text ||
        (files.length && !extra.length && !images.length
            ? `Attached: ${files.map(f => f.name).join(', ')}`
            : '')
    const blocks: PromptBlock[] = [
        ...(said ? [{ type: 'text' as const, text: said }] : []),
        ...extra,
        ...documents,
        ...images.map(i => ({ type: 'image' as const, data: i.data, mimeType: i.mimeType })),
    ]
    return {
        content: images.length || extra.length || documents.length ? blocks : said,
        context: texts.length ? texts.map(fileContext) : undefined,
    }
}

type Request = ReturnType<typeof promptRequest>

/**
 * The length of the line this request takes. A document's base64 is counted by its length and
 * left out of what is written to measure, so typing beside a large file costs nothing.
 */
function requestBytes({ content, context }: Request): number {
    if (typeof content === 'string') return promptFrameBytes(ANY_SESSION, content, context)
    let data = 0
    const bare = content.map(block => {
        if (block.type !== 'resource' || block.resource.blob === undefined) return block
        data += block.resource.blob.length
        return { ...block, resource: { ...block.resource, blob: '' } }
    })
    return promptFrameBytes(ANY_SESSION, bare, context) + data
}

export const fits = (request: Request, limit: number): boolean =>
    requestBytes(request) <= limit - MARGIN

/** Base64 characters left for images beside the rest of a message. */
export function imageRoom(rest: Request, images: number, limit: number): number {
    const used = Math.ceil((requestBytes(rest) + MARGIN) / STEP) * STEP
    return Math.max(0, limit - MARGIN - used - PER_IMAGE * Math.max(1, images))
}

/** Refused for its length, by the client before writing or by the engine after. */
export const isTooLarge = (error: unknown): boolean =>
    error instanceof LimitError
        ? error.message.startsWith('outgoing message')
        : error instanceof RpcError && error.code === -32600 && /too large/i.test(error.detail)
