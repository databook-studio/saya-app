import type { AcpClient } from '@saya/acp-client'
import { ChatShell } from '@saya/ui'
import { StrictMode } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { createHost } from '@/shared/host'

/**
 * Debug-smoke only: mounts the real chat off-screen on a connected client so the smoke run
 * can look at what the mounted chat wires up. Unmounting removes it again.
 */
export async function mountChatOffscreen(client: AcpClient, workspace: string) {
    const container = document.createElement('div')
    container.hidden = true
    document.body.append(container)
    const root = createRoot(container)
    flushSync(() =>
        root.render(
            <StrictMode>
                <ChatShell client={client} workspace={workspace} host={createHost()} />
            </StrictMode>
        )
    )
    await new Promise(resolve => setTimeout(resolve, 0))
    return () => {
        root.unmount()
        container.remove()
    }
}
