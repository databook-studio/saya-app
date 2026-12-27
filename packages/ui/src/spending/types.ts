import type { SpendingChange, SpendingReport } from '@saya/acp-client'
import type { SpendingTarget } from '../transcript/provider-settings'

/** What the Spending page asks of the engine, where the engine offers it. */
export interface SpendingConfig {
    read(): Promise<SpendingReport>
    /** Plans and writes one change. Only ever the person's own act. */
    change(change: SpendingChange): Promise<void>
    /** The box to start in, when a chat led here. */
    target?: SpendingTarget
}
