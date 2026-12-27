import type { AcpClient } from '@saya/acp-client'
import { useEffect, useState } from 'react'
import { hasProviderPage } from './provider-page'
import type { ChatHost } from './types'

/**
 * True when the engine says no model provider is set up, where the app can set one up. Asked
 * again when the engine is ready again and when Settings closes. An engine that cannot say is
 * taken to be set up.
 */
export function useProviderMissing(
    client: AcpClient,
    host: ChatHost,
    ready: boolean,
    settingsOpen: boolean
) {
    const [missing, setMissing] = useState(false)
    const offered = hasProviderPage(client, host)
    useEffect(() => {
        if (!ready || !offered || settingsOpen) return
        let live = true
        client.saya.setup.status().then(
            status => live && setMissing(status.configured === false),
            () => live && setMissing(false)
        )
        return () => {
            live = false
        }
    }, [client, ready, offered, settingsOpen])
    return missing
}
