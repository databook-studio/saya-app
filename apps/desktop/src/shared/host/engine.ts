import type { EngineDiagnostics as UiDiagnostics } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'
import type { EngineDiagnostics } from '../tauri-transport'

/** The shell's engine facts for the Settings page. Output is redacted in Rust before it arrives. */
export const engineFacts = {
    info: () => invoke<{ path: string; args: string[] }>('engine_info'),
    async diagnostics(): Promise<UiDiagnostics> {
        const d = await invoke<EngineDiagnostics>('engine_diagnostics')
        return {
            running: d.running,
            generation: d.generation,
            stderr: d.stderr,
            lastExit: d.last_exit,
        }
    },
}
