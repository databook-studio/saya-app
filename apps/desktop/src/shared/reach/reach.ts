import type { ReachHost, ReachStatus } from '@saya/ui'
import { invoke } from '@tauri-apps/api/core'

/** The shell's system-wide shortcut and login entry, through its own four commands. */
export const reachHost: ReachHost = {
    status: () => invoke<ReachStatus>('reach_status'),
    setShortcut: shortcut => invoke<ReachStatus>('reach_set_shortcut', { shortcut }),
    setOpenAtLogin: enabled => invoke<ReachStatus>('reach_set_login', { enabled }),
    setKeepRunning: enabled => invoke<ReachStatus>('reach_set_keep_running', { enabled }),
}
