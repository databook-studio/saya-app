import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../primitives'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import type { LocalStores } from './useLocalStores'

/**
 * Earlier versions could only hide a deleted chat. Once the engine can delete, the person is
 * asked, one time, whether those go for good; nothing is removed without that answer.
 */
export function useCleanup(store: SayaStore, state: StoreState, local: LocalStores): ReactNode {
    const { meta, memory, metaMap, loaded, remembered } = local
    const [found, setFound] = useState<string[]>([])
    const looked = useRef(false)
    const due =
        loaded &&
        !remembered.cleanupAsked &&
        state.features.delete === true &&
        state.list.status === 'ready'

    useEffect(() => {
        if (!due || looked.current) return
        looked.current = true
        const hidden = Object.keys(metaMap).filter(id => metaMap[id]!.deleted)
        if (hidden.length === 0) return
        void store.loadEveryChat().then(() => {
            const { list } = store.getSnapshot()
            if (list.status !== 'ready') return
            const stored = new Set(list.items.map(item => item.sessionId))
            setFound(hidden.filter(id => stored.has(id)))
        })
    }, [due, metaMap, store])

    if (found.length === 0) return null
    const one = found.length === 1
    const keep = () => {
        setFound([])
        memory.setCleanupAsked()
    }
    const clean = async () => {
        const ids = found
        setFound([])
        let left = 0
        for (const id of ids) {
            if ((await store.deleteSession(id)) === 'deleted') meta.forget(id)
            else left += 1
        }
        // Answered for good only once nothing is left: otherwise the next start asks again.
        if (!left) return memory.setCleanupAsked()
        const rest = `${left} of them could not be deleted and stayed hidden.`
        store.showNote(`${rest} They will be asked about again next time SAYA starts.`)
    }
    return (
        <ConfirmDialog
            title="Delete old chats for good?"
            description={`${one ? '1 chat you deleted earlier is' : `${found.length} chats you deleted earlier are`} still stored. The app could only hide ${one ? 'it' : 'them'} then. Files are not touched.`}
            confirmLabel={one ? 'Delete it' : 'Delete them'}
            cancelLabel={one ? 'Keep it hidden' : 'Keep them hidden'}
            danger
            onConfirm={() => void clean()}
            onCancel={keep}
        />
    )
}
