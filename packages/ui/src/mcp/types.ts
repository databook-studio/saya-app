import type { McpEntry, McpList, McpTestRequest, McpTestResult, SetupPlan } from '@saya/acp-client'
import type { ProviderKeys } from '../setup/types'

/** What the MCP page asks of the engine and the host, where both offer configuring servers. */
export interface McpConfig {
    /** One per engine client: test results are remembered under it. */
    key: object
    max: number
    keys: ProviderKeys
    list(cwd?: string): Promise<McpList>
    test(request: McpTestRequest): Promise<McpTestResult>
    plan(entries: McpEntry[]): Promise<SetupPlan>
    apply(planId: string): Promise<unknown>
    /** A native file chooser for the program. Absent: the path is typed. */
    pickProgram?(): Promise<string | null>
}
