import { useEffect, useMemo } from 'react'
import type { ChatMetaMap, ChatMetaStore } from '../state/meta-store'
import { pairRead } from '../state/message-documents'
import { NEW_CHAT } from '../state/draft-book'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import type { DocumentsValue } from './documents-context'
import { acceptDocuments } from './document-kind'
import { useAttachments } from './useAttachments'

/**
 * The engine keeps a document's text only while the chat is open. The app notes which
 * went with which message, by name and with what was read, so a reopened chat can say so and offer to attach them again.
 */
export function useShellDocuments(
    store: SayaStore,
    state: StoreState,
    meta: ChatMetaStore,
    metaMap: ChatMetaMap
): DocumentsValue {
    const { sessions, activeId, features } = state
    useEffect(() => {
        for (const view of Object.values(sessions))
            for (const item of view.items)
                if (item.kind === 'user' && item.origin === 'local' && item.messageId)
                    meta.setDocuments(
                        view.sessionId,
                        item.messageId,
                        item.documents?.map(d => d.name) ?? [],
                        item.documents?.flatMap(d => d.read ?? [])
                    )
    }, [sessions, meta])
    const key = activeId ?? NEW_CHAT
    const { add } = useAttachments(store.outbox.book, key, {
        images: features.image,
        files: features.attach,
        documents: features.documents,
        room: () => store.outbox.imageRoom(key),
    })
    const sent = activeId ? metaMap[activeId]?.documents : undefined
    const accept = features.documents && acceptDocuments(features.documents)
    return useMemo(
        () => ({
            lost: id => {
                const kept = sent?.find(entry => entry.message === id)
                const names = kept?.names.map(name => ({ name })) ?? []
                return pairRead(names, kept?.read ?? []).documents
            },
            ...(accept ? { accept, attach: files => void add(files) } : {}),
        }),
        [sent, accept, add]
    )
}
