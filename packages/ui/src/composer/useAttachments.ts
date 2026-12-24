import { useCallback, useState, useSyncExternalStore } from 'react'
import { DraftBook, NEW_CHAT } from '../state/draft-book'
import { MAX_IMAGES } from '../state/limits'
import { IMAGE_TYPES, readImage } from './attachments'
import { readTextFile, textAttachment, type AttachLimits } from './file-attach'

/** What can be attached: images if the model takes them, text files if the engine does. */
export interface Accepts {
    images: boolean
    files?: AttachLimits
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
    } = useSyncExternalStore(book.subscribe, () => book.get(key))
    const { images, files: limits } = accepts

    const add = useCallback(
        async (picked: readonly File[]) => {
            book.update(key, d => ({ ...d, refusal: undefined }))
            const refuse = (why: string) =>
                book.update(key, d => ({ ...d, refusal: d.refusal ?? why }))
            for (const file of picked) {
                if ((IMAGE_TYPES as readonly string[]).includes(file.type)) {
                    if (!images) {
                        refuse('This model does not take images.')
                        continue
                    }
                    const result = await readImage(file, book.get(key).attachments.length)
                    if ('error' in result) refuse(result.error)
                    else
                        book.update(key, d => ({
                            ...d,
                            attachments: [...d.attachments, result.ok].slice(0, MAX_IMAGES),
                        }))
                } else if (!limits) {
                    refuse('This engine cannot take attached files.')
                } else {
                    const result = await readTextFile(file, book.get(key).files, limits)
                    if ('error' in result) refuse(result.error)
                    else book.update(key, d => ({ ...d, files: [...d.files, result.ok] }))
                }
            }
        },
        [book, key, images, limits]
    )
    /** Files the host already read (dropped from outside the folder). */
    const addRead = useCallback(
        (read: readonly { name: string; size: number; head: number[] }[]) => {
            for (const file of read) {
                const result = limits
                    ? textAttachment(
                          file.name,
                          file.size,
                          new Uint8Array(file.head),
                          book.get(key).files,
                          limits
                      )
                    : { error: 'This engine cannot take attached files.' }
                if ('error' in result) book.update(key, d => ({ ...d, refusal: result.error }))
                else book.update(key, d => ({ ...d, files: [...d.files, result.ok] }))
            }
        },
        [book, key, limits]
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
    return { items, files, error, add, addRead, remove, refuse, clear }
}
