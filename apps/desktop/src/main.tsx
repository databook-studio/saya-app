import { invoke } from '@tauri-apps/api/core'
import { systemOf } from '@saya/ui'
import '@saya/ui/styles.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from '@/app/App'
import { createEngine } from '@/app/connect'
import { mountChatOffscreen } from '@/app/mount-chat'
import { runSmoke } from '@/app/smoke'
import { guardBrowserKeys, guardPageMenu } from '@/shared/browser-keys/browser-keys'
import { createTauriEnginePort } from '@/shared/tauri-transport'
import './styles.css'

if (systemOf() === 'mac') guardPageMenu()
else guardBrowserKeys()

const port = createTauriEnginePort()
const container = document.getElementById('root')
if (!container) throw new Error('missing #root')
const root = createRoot(container)

async function start(): Promise<void> {
    // Dev-only: the shell reports a folder when SAYA_APP_SMOKE is set in a debug build.
    const smoke = await invoke<{ cwd: string } | null>('smoke_config').catch(() => null)
    if (smoke) {
        root.render(<p role="status">Running the engine smoke check…</p>)
        await runSmoke({
            port,
            cwd: smoke.cwd,
            mountChat: client => mountChatOffscreen(client, smoke.cwd),
            finish: (ok, report) => invoke('smoke_finish', { ok, report }),
        })
        return
    }
    root.render(
        <StrictMode>
            <App engine={createEngine(port)} />
        </StrictMode>
    )
}

void start()
