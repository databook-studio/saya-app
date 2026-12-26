import {
    useCallback,
    useEffect,
    useLayoutEffect,
    useRef,
    useState,
    useSyncExternalStore,
} from 'react'
import type { DocumentLimits } from '@saya/acp-client'
import { DraftBook, NEW_CHAT } from '../state/draft-book'
import { MAX_IMAGES } from '../state/limits'
import { IMAGE_TYPES, readImage } from './attachments'
import type { Codec } from './image-fit'
import { applyFit, fitAll, inTurn, sentLength } from './image-room'
import { documentAttachment, documentRefusal, pickedType, readDocument } from './document-attach'
import { documentType, olderFormHint } from './document-kind'
import { leftOut, leftOutText, type LeftOut } from './left-out'
import { readTextFile, textAttachment, type AttachLimits } from './file-attach'

/** A dropped file the host read: its first bytes, or for a document the whole of it. */
export interface ReadFile {
    name: string
    size: number
    head: number[]
    data?: string
}

/** What can be attached: images if the model takes them, text files if the engine does. */
export interface Accepts {
    images: boolean
    files?: AttachLimits
    /** Documents, when the engine reads some. */
    documents?: DocumentLimits
    /** Base64 characters the images may take beside the rest of the message, asked when used. */
    room?: () => number
    /** How images are drawn again; the browser's own when absent. */
    codec?: Codec
}

const NOT_TAKEN = (name: string) => leftOut(name, 'this engine cannot take attached files.')

function older(name: string, documents: DocumentLimits | undefined): LeftOut | undefined {
    const error = olderFormHint(name, documents)
    return error ? { name, error } : undefined
}

/**
 * The images and text files waiting to go with a chat's next prompt, and why one was refused.
 * They are kept in the draft book under the chat, so they never follow to another one.
 */
export function useAttachments(
    shared?: DraftBook,
    key: string = NEW_CHAT,
    accepts: Accepts = { images: true }
) {
    const [own] = useState(() => new DraftBook())
    const book = shared ?? own
    const {
        attachments: items,
        files,
        refusal: error,
        preparing,
    } = useSyncExternalStore(book.subscribe, () => book.get(key))
    const { images, files: limits, documents, codec } = accepts
    // Read when the work runs, which may be several renders later.
    const room = useRef(accepts.room)
    useLayoutEffect(() => {
        room.current = accepts.room
    })
    const available = accepts.room?.()

    // The text or the other parts grew: what is attached is made to fit beside them.
    useEffect(() => {
        if (available === undefined || sentLength(book.get(key).attachments) <= available) return
        void inTurn(book, key, async () => {
            const held = book.get(key).attachments
            const fitted = await fitAll(held, room.current!(), codec)
            applyFit(book, key, fitted.items)
        })
    }, [book, key, available, codec])

    const add = useCallback(
        async (picked: readonly File[]) => {
            book.update(key, d => ({ ...d, refusal: undefined }))
            const out: LeftOut[] = []
            const refuse = (file: LeftOut) => {
                out.push(file)
                book.update(key, d => ({ ...d, refusal: leftOutText(out) }))
            }
            for (const file of picked) {
                const { name } = file
                const image = (IMAGE_TYPES as readonly string[]).includes(file.type)
                const type = documents && !image ? await pickedType(file, documents) : undefined
                if (image) {
                    if (!images) {
                        refuse(leftOut(name, 'this model does not take pictures.'))
                        continue
                    }
                    await inTurn(book, key, async () => {
                        const held = book.get(key).attachments
                        const result = await readImage(file, held.length)
                        if ('error' in result) return refuse(result)
                        const { id } = result.ok
                        const all = [...held, result.ok]
                        const fitted = room.current
                            ? await fitAll(all, room.current(), codec)
                            : { items: all, refused: [] }
                        // The newest is the one that does not fit with the rest.
                        const why = fitted.refused.find(r => r.id === id) ?? fitted.refused[0]
                        if (why) return refuse({ name, error: why.error })
                        applyFit(book, key, fitted.items)
                        const added = fitted.items[fitted.items.length - 1]!
                        book.update(key, d => ({
                            ...d,
                            attachments: [...d.attachments, added].slice(0, MAX_IMAGES),
                        }))
                    })
                } else if (documents && type) {
                    // In turn, so sending waits for the read.
                    await inTurn(book, key, async () => {
                        const result = await readDocument(
                            file,
                            type,
                            book.get(key).files,
                            documents,
                            room.current?.()
                        )
                        if ('error' in result) return refuse(result)
                        book.update(key, d => ({ ...d, files: [...d.files, result.ok] }))
                    })
                } else if (!limits) {
                    refuse(older(name, documents) ?? NOT_TAKEN(name))
                } else {
                    const result = await readTextFile(file, book.get(key).files, limits)
                    if ('error' in result) refuse(older(name, documents) ?? result)
                    else book.update(key, d => ({ ...d, files: [...d.files, result.ok] }))
                }
            }
        },
        [book, key, images, limits, documents, codec]
    )
    /** Files the host already read (dropped from outside the folder). */
    const addRead = useCallback(
        (read: readonly ReadFile[]) => {
            const out: LeftOut[] = []
            for (const file of read) {
                const kept = book.get(key).files
                const head = new Uint8Array(file.head)
                const type = documents && documentType(file, head, documents)
                const why =
                    documents &&
                    type &&
                    (documentRefusal(file.name, file.size, kept, documents, room.current?.()) ??
                        (file.data === undefined
                            ? { name: file.name, error: `${file.name} could not be read.` }
                            : undefined))
                const result = type
                    ? why
                        ? why
                        : { ok: documentAttachment(file.name, type, file.size, file.data!) }
                    : limits
                      ? textAttachment(file.name, file.size, head, kept, limits)
                      : NOT_TAKEN(file.name)
                if ('error' in result) {
                    out.push((!type && older(file.name, documents)) || result)
                    book.update(key, d => ({ ...d, refusal: leftOutText(out) }))
                } else book.update(key, d => ({ ...d, files: [...d.files, result.ok] }))
            }
        },
        [book, key, limits, documents]
    )
    const remove = useCallback(
        (id: string) =>
            book.update(key, d => ({
                ...d,
                attachments: d.attachments.filter(item => item.id !== id),
                files: d.files.filter(file => file.id !== id),
                refusal: undefined,
            })),
        [book, key]
    )
    const refuse = useCallback(
        (message: string) => book.update(key, d => ({ ...d, refusal: message })),
        [book, key]
    )
    const clear = useCallback(
        () => book.update(key, d => ({ ...d, attachments: [], files: [], refusal: undefined })),
        [book, key]
    )
    return { items, files, error, preparing: preparing > 0, add, addRead, remove, refuse, clear }
}
