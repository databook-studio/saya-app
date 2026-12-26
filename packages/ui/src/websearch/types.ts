import type { SetupPlan, SetupStatus, WebSearchChange, WebSearchTest } from '@saya/acp-client'
import type { ProviderKeys } from '../setup/types'

/** What the Web search page asks of the engine and the host, where the engine offers it. */
export interface WebSearchConfig {
    services: readonly ('brave' | 'searxng')[]
    keys: ProviderKeys
    status(): Promise<SetupStatus>
    plan(change: WebSearchChange): Promise<SetupPlan>
    apply(planId: string): Promise<unknown>
    test(planId: string): Promise<WebSearchTest>
}
