import type {
    McpEntry,
    McpList,
    McpSignInResult,
    McpTestRequest,
    McpTestResult,
    SetupPlan,
} from '@saya/acp-client'
import type { ProviderKeys } from '../setup/types'

/** What the MCP page asks of the engine and the host, where both offer configuring servers. */
export interface McpConfig {
    /** One per engine client: test results are remembered under it. */
    key: object
    keys: ProviderKeys
    list(cwd?: string): Promise<McpList>
    /** Not timed by the app. `signal` ends the wait. */
    test(request: McpTestRequest, signal?: AbortSignal): Promise<McpTestResult>
    /** Stops the test of that server. Absent: only the wait can be ended. */
    cancelTest?(name: string): Promise<boolean>
    /** The longest the engine takes for a test. */
    testSeconds?: number
    plan(entries: McpEntry[]): Promise<SetupPlan>
    /** What became of the sign-ins of servers that went or moved. */
    apply(planId: string): Promise<{ signInsForgotten?: string[]; signInsLeft?: string[] }>
    /** Signing in to a saved server. Absent: the engine does not offer it. */
    signIn?: {
        /** One sign-in ends by itself after this. */
        seconds: number
        /** `onLookedUp`: it is known where to sign in, and the person is asked next. */
        start(
            server: { name: string; digest: string },
            onLookedUp?: () => void
        ): Promise<McpSignInResult>
        cancel(name: string): Promise<boolean>
        address(name: string): Promise<string>
        out(name: string): Promise<boolean>
    }
    /** A native file chooser for the program. Absent: the path is typed. */
    pickProgram?(): Promise<string | null>
}
