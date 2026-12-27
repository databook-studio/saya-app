import type { AcpClient } from '@saya/acp-client'
import type { EnginePort } from '@/shared/tauri-transport'
import { createEngine, type Engine } from './connect'

export interface SmokeDeps {
    port: EnginePort
    /** Folder for `session/new`, from the shell's dev-only smoke mode. */
    cwd: string
    /** Prints the report and exits the app: `smoke_finish` in the shell. */
    finish(ok: boolean, report: string): Promise<void>
    /** Mounts the real chat on the client and returns its unmount. */
    mountChat(client: AcpClient): Promise<() => void>
    engine?: Engine
}

/** True when an `initialize` request declares the SAYA insertText capability. Unreadable: true. */
export function advertisesInsertText(line: string): boolean {
    try {
        const frame = JSON.parse(line) as {
            params?: { clientCapabilities?: { _meta?: { saya?: { insertText?: unknown } } } }
        }
        return frame.params?.clientCapabilities?._meta?.saya?.insertText !== undefined
    } catch {
        return true
    }
}

/** True when an `initialize` request declares the SAYA askUser capability: the chat can show a question. */
export function advertisesAskUser(line: string): boolean {
    try {
        const frame = JSON.parse(line) as {
            params?: { clientCapabilities?: { _meta?: { saya?: { askUser?: unknown } } } }
        }
        return frame.params?.clientCapabilities?._meta?.saya?.askUser === true
    } catch {
        return false
    }
}

const sentMethods = (lines: readonly string[]): string[] =>
    lines.map(line => {
        try {
            return (JSON.parse(line) as { method?: string }).method ?? ''
        } catch {
            return ''
        }
    })

/**
 * Headless end-to-end check: start the engine, `initialize`, mount the real chat, `session/new`,
 * report. Along the way it proves the wiring a real model would exercise: the app does not
 * advertise insertText, the chat attaches an approval handler, and mounting opens no session.
 * The report holds lifecycle facts only (engine name, version, protocol, session id).
 */
export async function runSmoke({
    port,
    cwd,
    finish,
    mountChat,
    engine,
}: SmokeDeps): Promise<boolean> {
    const lines: string[] = []
    const sent: string[] = []
    const watched: EnginePort = {
        start: () => port.start(),
        stop: () => port.stop(),
        diagnostics: () => port.diagnostics(),
        listen: handler => port.listen(handler),
        send: line => {
            sent.push(line)
            return port.send(line)
        },
    }
    try {
        const connection = await (engine ?? createEngine(watched)).connect()
        const { info, client } = connection
        lines.push(
            `engine: ${info.name} ${info.version} (${info.title ?? info.name})`,
            `protocol: ${info.protocolVersion}`
        )
        const initialize = sent[sentMethods(sent).indexOf('initialize')] ?? ''
        if (advertisesInsertText(initialize)) throw new Error('insertText was advertised')
        lines.push('insertText: not advertised')
        if (!advertisesAskUser(initialize)) throw new Error('askUser was not advertised')
        lines.push('askUser: advertised')

        const unmount = await mountChat(client)
        if (!client.hasPermissionHandler) throw new Error('no approval handler is attached')
        lines.push('approvals: handler attached')
        if (sentMethods(sent).includes('session/new')) {
            throw new Error('mounting the chat opened a session')
        }
        lines.push('launch: no session recorded')

        const opened = await client.newSession({ cwd })
        lines.push(
            `session: ${opened.sessionId}`,
            `modes: ${opened.modes?.availableModes.length ?? 0}`
        )
        unmount()
        await finish(true, lines.join('\n'))
        return true
    } catch (error) {
        lines.push(`error: ${error instanceof Error ? error.message : String(error)}`)
        const stderr = await port.diagnostics().then(
            d => d.stderr,
            () => []
        )
        lines.push(...stderr.slice(-20).map(line => `stderr: ${line}`))
        await finish(false, lines.join('\n'))
        return false
    }
}
