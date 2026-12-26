import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../primitives'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import type { LocalStores } from './useLocalStores'

/**
 * Earlier versions could only hide a deleted chat. Once the engine can delete, the person is
 * asked whether those go for good; nothing is removed without that answer.
 */
export function useCleanup(store: SayaStore, state: StoreState, local: LocalStores): ReactNode {
    const { meta, memory, metaMap, loaded, remembered } = local
    const [found, setFound] = useState<string[]>([])
    const looked = useRef(false)
    const due = loaded && state.features.delete === true && state.list.status === 'ready'

    useEffect(() => {
        if (!due || looked.current) return
        looked.current = true
        // Asked by what remains: a hidden chat the person has not chosen to keep.
        const chosen = new Set(remembered.cleanupKept)
        const hidden = Object.keys(metaMap).filter(id => metaMap[id]!.deleted)
        if (hidden.every(id => chosen.has(id))) return
        void store.loadEveryChat().then(() => {
            const { list } = store.getSnapshot()
            if (list.status !== 'ready') return
            const stored = new Set(list.items.map(item => item.sessionId))
            setFound(hidden.filter(id => stored.has(id)))
        })
    }, [due, metaMap, remembered.cleanupKept, store])

    if (found.length === 0) return null
    const one = found.length === 1
    const keep = () => {
        setFound([])
        memory.keepHidden(found)
    }
    const clean = async () => {
        const ids = found
        setFound([])
        let left = 0
        for (const id of ids) {
            if ((await store.deleteSession(id)) === 'deleted') meta.forget(id)
            else left += 1
        }
        // What stayed is not remembered as kept, so the next start asks about it again.
        if (!left) return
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
