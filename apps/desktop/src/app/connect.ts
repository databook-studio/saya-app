import pkg from '../../package.json'
import { IncompatibleEngineError, type AcpClient, type Unsubscribe } from '@saya/acp-client'
import { createChatClient, shortTitlesWanted } from '@saya/ui'
import { appStore } from '@/shared/app-data'
import { reminderHost } from '@/shared/reminders'
import {
    describeExit,
    TauriTransport,
    type EngineDiagnostics,
    type EnginePort,
} from '@/shared/tauri-transport'

export interface EngineInfo {
    name: string
    title?: string
    version: string
    protocolVersion: number
}

export type ConnectPhase = 'start' | 'initialize' | 'incompatible'

/** Why the engine could not be brought up. The message is shown to the user as text. */
export class ConnectError extends Error {
    readonly phase: ConnectPhase
    readonly engineVersion: string | undefined
    constructor(phase: ConnectPhase, message: string, engineVersion?: string) {
        super(message)
        this.name = 'ConnectError'
        this.phase = phase
        this.engineVersion = engineVersion
    }
}

/** A running, initialized engine: what the shell hands to the chat. */
export interface EngineConnection {
    client: AcpClient
    info: EngineInfo
    close(): Promise<void>
    /** Fires once if the engine ends without the app asking for it. */
    onEnded(handler: (message: string) => void): Unsubscribe
}

export interface Engine {
    connect(): Promise<EngineConnection>
    diagnostics(): Promise<EngineDiagnostics>
}

const CLIENT_INFO = { name: 'saya-desktop', title: 'SAYA', version: pkg.version }

function messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error)
}

/** Starts the sidecar, runs the ACP `initialize` handshake and checks the engine's version range. */
export function createEngine(
    port: EnginePort,
    savedSettings: () => Promise<unknown> = () => appStore('settings').load()
): Engine {
    return {
        diagnostics: () => port.diagnostics(),
        async connect() {
            let transport: TauriTransport
            try {
                transport = await TauriTransport.start(port)
            } catch (error) {
                throw new ConnectError('start', messageOf(error))
            }
            // Read at each start: the titles choice is fixed once the engine is initialized.
            const generateTitles = await savedSettings().then(shortTitlesWanted, () => false)
            const modelMay = () =>
                reminderHost.list().then(
                    listing => listing.modelMay,
                    () => false
                )
            const reminders = (await modelMay())
                ? { host: reminderHost, enabled: modelMay }
                : undefined
            const client = createChatClient({
                transport,
                clientInfo: CLIENT_INFO,
                generateTitles,
                reminders,
            })
            try {
                const result = await client.initialize()
                const info: EngineInfo = {
                    name: result.agentInfo?.name ?? 'saya',
                    title: result.agentInfo?.title,
                    version: result.agentInfo?.version ?? 'unknown',
                    protocolVersion: result.protocolVersion,
                }
                return {
                    client,
                    info,
                    close: () => transport.close(),
                    onEnded(handler) {
                        return transport.onClose(error => {
                            if (error) handler(error.message)
                        })
                    },
                }
            } catch (error) {
                await transport.close()
                if (error instanceof IncompatibleEngineError) {
                    throw new ConnectError('incompatible', error.message, error.engineVersion)
                }
                const exit = transport.exit
                throw new ConnectError('initialize', exit ? describeExit(exit) : messageOf(error))
            }
        },
    }
}
