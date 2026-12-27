import { documentsRead, type DocumentRead } from '@saya/acp-client'
import type { ChatMetaMap } from './meta-store'

/**
 * What the app keeps of the documents sent with a message, so a reopened chat can name them:
 * their names, how much of each was read and the notes on what could not be. Never the file,
 * nor any of its text.
 */
export interface KeptDocuments {
    message: string
    names: string[]
    read?: DocumentRead[]
}

const MAX_MESSAGES = 50
const MAX_NAMES = 8
const MAX_NAME = 200
/** For what was read of all documents in all chats: the names and pins must never lose room. */
const MAX_READ_CHARS = 96 * 1024

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value)

const short = (name: string) => name.slice(0, MAX_NAME)

export function cleanDocuments(raw: unknown): KeptDocuments[] | undefined {
    if (!Array.isArray(raw)) return undefined
    const out = raw.flatMap((entry): KeptDocuments[] => {
        if (!isRecord(entry) || typeof entry['message'] !== 'string') return []
        const names = (Array.isArray(entry['names']) ? entry['names'] : [])
            .filter((n): n is string => typeof n === 'string' && n !== '')
            .slice(0, MAX_NAMES)
            .map(short)
        const read = documentsRead(entry['read'])
            ?.slice(0, MAX_NAMES)
            .map(document => ({ ...document, name: short(document.name) }))
        return names.length > 0 ? [{ message: entry['message'], names, ...(read && { read }) }] : []
    })
    return out.length > 0 ? out.slice(-MAX_MESSAGES) : undefined
}

/** `map` with what was read dropped from the oldest messages once it takes too much room. */
export function boundRead(map: ChatMetaMap): ChatMetaMap {
    let room = MAX_READ_CHARS
    const chats = Object.entries(map).reverse()
    const kept = chats.map(([id, meta]): [string, typeof meta] => {
        if (!meta.documents?.some(entry => entry.read)) return [id, meta]
        const documents = [...meta.documents].reverse().map(({ read, ...entry }) => {
            if (read) room -= JSON.stringify(read).length
            return read && room >= 0 ? { ...entry, read } : entry
        })
        return [id, { ...meta, documents: documents.reverse() }]
    })
    return Object.fromEntries(kept.reverse())
}
