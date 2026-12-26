import { useCallback, useEffect, useMemo } from 'react'
import { usePrintChat } from '../export/usePrintChat'
import { chatMarkdown, exportFileName } from '../state/markdown-export'
import { sessionTitle } from '../state/selectors'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import type { RowActions } from '../sidebar/types'
import type { Place } from '../composer/PlaceControls'
import { hostError, type WorktreeMap } from '../state/worktrees'
import { isChatFolder } from '../utils/format'
import { useChatFolders } from './useChatFolders'
import { focusMessageBox } from './focus-box'
import { useCleanup } from './useCleanup'
import { useDeleteArchived } from './useDeleteArchived'
import { useDeleteChat } from './useDeleteChat'
import type { ChatHost } from './types'
import type { LocalStores } from './useLocalStores'

/** What the user can do from the sidebar and the empty state, wired to the store and the app's own state. */
export function useShellActions(
    store: SayaStore,
    state: StoreState,
    local: LocalStores,
    host: ChatHost,
    worktrees: { map: WorktreeMap; refresh: () => Promise<void> }
) {
    const { meta, memory } = local
    const folders = useChatFolders(store, state, local, host)
    const { releaseFiles, folderOf } = folders
    const forGood = state.features.delete === true
    const cleanup = useCleanup(store, state, local)
    const startIn = useCallback(
        (cwd: string) => {
            // The shell's own folders are not ones to come back to.
            if (!isChatFolder(cwd)) memory.visit(cwd)
            store.newChatIn(cwd)
            focusMessageBox()
        },
        [memory, store]
    )
    const chooseFolder = useCallback(async () => {
        const next = await host.pickWorkspace?.()
        if (next) startIn(next)
    }, [host, startIn])
    // The worktree itself is made on the first send, so its name can come from the prompt.
    const startInWorktree = useCallback(
        async (cwd: string) => {
            if (!host.worktrees) return
            if (host.requestWorkspace && !(await host.requestWorkspace(cwd))) {
                store.showNotice('SAYA needs your permission to use that folder first.')
                focusMessageBox()
                return
            }
            memory.visit(cwd)
            store.newWorktreeChat(cwd)
            focusMessageBox()
        },
        [host, store, memory]
    )
    // A worktree is part of its repository's folder, not a folder of its own to come back to.
    const remembered = local.remembered.recent
    const recent = useMemo(
        () => remembered.filter(cwd => !worktrees.map.has(cwd) && !isChatFolder(cwd)),
        [remembered, worktrees.map]
    )
    const place = useMemo<Place>(
        () => ({
            recent,
            onFolder: startIn,
            onChoose: host.pickWorkspace ? () => void chooseFolder() : undefined,
            onWorktree: host.worktrees ? cwd => void startInWorktree(cwd) : undefined,
            onNotice: text => store.showNotice(text),
            ...folders.parts,
        }),
        [recent, startIn, host, chooseFolder, startInWorktree, store, folders.parts]
    )
    useEffect(() => {
        store.setCopies(worktrees.map)
        memory.setCopies(worktrees.map)
    }, [store, memory, worktrees.map])
    const worktreeSource = host.worktrees
    const refreshWorktrees = worktrees.refresh
    useEffect(() => {
        if (!worktreeSource) return
        store.setWorktreeMaker(async (repo, hint) => {
            const made = await worktreeSource.create(repo, hint)
            await refreshWorktrees()
            return made.path
        })
        return () => store.setWorktreeMaker(undefined)
    }, [store, worktreeSource, refreshWorktrees])
    const { list, sessions, children } = state
    const titleOf = useCallback(
        (id: string | undefined) => {
            const recorded =
                list.status === 'ready' ? list.items.find(s => s.sessionId === id) : undefined
            const view = id ? sessions[id] : undefined
            return (
                (id && local.metaMap[id]?.title) ||
                (id && children[id]?.title) ||
                sessionTitle(view, recorded)
            )
        },
        [list, sessions, children, local.metaMap]
    )
    const removeWorktree = useCallback(
        async (id: string) => {
            const known = list.status === 'ready' ? list.items : []
            const cwd = sessions[id]?.cwd ?? known.find(s => s.sessionId === id)?.cwd
            if (!cwd || !host.worktrees) return
            try {
                if (!(await host.worktrees.remove(cwd))) return
            } catch (error) {
                store.showNotice(hostError(error))
                return
            }
            const view = store.getSnapshot()
            if ((view.sessions[view.activeId ?? '']?.cwd ?? view.workspace) === cwd) store.newChat()
            await worktrees.refresh()
            // Every chat that worked in it has nothing left to open: hide them like a delete.
            const ids = new Set([
                ...Object.values(sessions)
                    .filter(s => s.cwd === cwd)
                    .map(s => s.sessionId),
                ...known.filter(s => s.cwd === cwd).map(s => s.sessionId),
            ])
            for (const gone of ids)
                void store.closeSession(gone).then(closed => closed && meta.setArchived(gone, true))
        },
        [host, list, sessions, store, meta, worktrees]
    )
    /** A recorded chat is read from the engine first; it is not brought into view. */
    const readWhole = useCallback(
        async (id: string) => {
            if (!store.getSnapshot().sessions[id]) await store.openSession(id, false)
            const view = store.getSnapshot().sessions[id]
            if (view?.load?.status !== 'failed') return view
            store.showNotice(view.load.message)
            return undefined
        },
        [store]
    )
    const exportChat = useCallback(
        async (id: string) => {
            if (!host.exportText) return
            try {
                const view = await readWhole(id)
                if (!view) return
                const title = titleOf(id)
                await host.exportText(exportFileName(title), chatMarkdown(title, view))
            } catch (error) {
                store.showNotice(hostError(error))
            }
        },
        [host, store, titleOf, readWhole]
    )
    const warn = useCallback((message: string) => store.showNotice(message), [store])
    const printing = usePrintChat(host, state, warn)
    const { print } = printing
    const printChat = useCallback(
        async (id: string) => {
            try {
                if (await readWhole(id)) print(id, titleOf(id))
            } catch (error) {
                store.showNotice(hostError(error))
            }
        },
        [store, titleOf, readWhole, print]
    )
    const copies = useMemo(
        () => ({ host: host.worktrees, map: worktrees.map, refresh: worktrees.refresh }),
        [host.worktrees, worktrees.map, worktrees.refresh]
    )
    const deleter = useDeleteChat({ store, local, host, folderOf, titleOf, copies })
    const archived = useCallback(async () => {
        await store.loadEveryChat()
        const { list } = store.getSnapshot()
        const { metaMap } = local
        return list.status !== 'ready'
            ? []
            : list.items
                  .map(item => item.sessionId)
                  .filter(id => metaMap[id]?.archived && !metaMap[id]?.deleted)
    }, [store, local])
    const sweep = useDeleteArchived({
        store,
        host,
        archived,
        folderOf,
        titleOf,
        cleared: deleter.cleared,
    })
    const actions = useMemo<RowActions>(
        () => ({
            onOpen: id => void store.openSession(id),
            onRename: (id, title) => meta.rename(id, title),
            onPin: (id, pinned) => meta.setPinned(id, pinned),
            onArchive: (id, archived) => meta.setArchived(id, archived),
            ...(forGood
                ? { deletesForGood: true as const, onDeleteArchived: () => void sweep.ask() }
                : {}),
            // An engine that cannot delete: the chat is closed, then hidden in this app.
            onDelete: id =>
                forGood
                    ? void deleter.ask(id)
                    : void releaseFiles(id).then(async go => {
                          if (!go || !(await store.closeSession(id))) return
                          meta.setDeleted(id)
                          store.outbox.book.drop(id)
                      }),
            ...(host.exportText ? { onExport: (id: string) => void exportChat(id) } : {}),
            ...(host.printPage ? { onPrint: (id: string) => void printChat(id) } : {}),
            ...(host.worktrees
                ? { onRemoveWorktree: (id: string) => void removeWorktree(id) }
                : {}),
        }),
        [
            store,
            meta,
            host.worktrees,
            host.exportText,
            removeWorktree,
            exportChat,
            releaseFiles,
            forGood,
            deleter,
            sweep,
            host.printPage,
            printChat,
        ]
    )
    return {
        views: (
            <>
                {printing.view}
                {deleter.view}
                {sweep.view}
                {cleanup}
            </>
        ),
        startIn,
        startInWorktree,
        chooseFolder,
        titleOf,
        actions,
        recent,
        place,
    }
}
