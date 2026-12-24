import type { AvailableCommand } from '@saya/acp-client'
import { useEffect, useState } from 'react'
import type { SayaStore } from '../state/store'

const NONE: AvailableCommand[] = []

/**
 * The "/" list of a new chat that has no session yet, asked by folder where the engine can.
 * `folder` is empty for a chat that has a session, whose list arrives with its updates.
 */
export function useFolderCommands(store: SayaStore, folder: string, ready: boolean) {
    const offered = ready && store.client.capabilities?.saya.commands?.byFolder === true
    const [found, setFound] = useState<{ folder: string; commands: AvailableCommand[] }>()

    useEffect(() => {
        if (!offered || !folder) return
        let live = true
        store.client.saya.commandsIn(folder).then(
            commands => live && setFound({ folder, commands }),
            // No list is shown; the first message still opens the chat with its own.
            () => undefined
        )
        return () => {
            live = false
        }
    }, [store, folder, offered])

    return offered && folder && found?.folder === folder ? found.commands : NONE
}
