import type { OwnService } from '../providers/own-service'
import type { LocalHosts } from '../providers/types'
import type { ProviderKeys, SetupApi } from '../setup/types'

/** What the Engine page reads from the host. The shell redacts stderr before it gets here. */
export interface EngineDiagnostics {
    running: boolean
    generation: number
    /** The newest engine output lines, already redacted and bounded. Shown as text only. */
    stderr: string[]
    lastExit: { code: number | null; signal: number | null; reason: string | null } | null
}

export interface EngineHost {
    /** Where the engine binary sits and the fixed arguments it is started with. */
    info(): Promise<{ path: string; args: string[] }>
    diagnostics(): Promise<EngineDiagnostics>
    /** Stops the engine and starts it again. Chats keep their record; a running turn ends. */
    restart(): void
}

/** What the app knows about itself that the page cannot: its own version and build. */
export interface AppFacts {
    appVersion: string
    /** The engine the app bundles, from its lock file; absent when the build has none. */
    engineVersion?: string
    engineCommit?: string
    build: 'debug' | 'release'
    /** The operating system and its version, such as "macOS 15.2 (aarch64)". */
    system?: string
}

export interface AboutHost {
    info(): Promise<AppFacts>
    /** The licences of what ships with the app, as plain text. */
    notices?(): Promise<string>
}

/** What the Providers page needs: the engine's setup requests, the host's key storage, restart. */
export interface ProvidersPage {
    api: SetupApi
    keys: ProviderKeys
    /** Extra hosts to look for local runtimes on, kept in the app's preferences. */
    hosts?: LocalHosts
    /** The person's own name for the service at an address of theirs. */
    service?: { saved: OwnService | undefined; keep(service: OwnService | undefined): void }
    /** Starts the engine again so it reads the new settings. */
    restart(): void
}
