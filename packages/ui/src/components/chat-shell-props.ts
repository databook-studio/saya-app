import type { AcpClient } from '@saya/acp-client'
import type { PaneId } from '../frame'
import type { ChatHost } from './types'

export interface ChatShellProps {
    /** Any `AcpClient`: the shell attaches its approval handler and initializes it. */
    client: AcpClient
    /** Absolute folder a first chat starts in. Omit: the user chooses (or the last one is restored). */
    workspace?: string
    host: ChatHost
    /** Open the right panel at start: a pane, or "launcher" for the list of panes. */
    initialPane?: PaneId | 'launcher'
}
