import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AcpClient, type AcpClientOptions } from '../../src'
import { ProcessTransport } from '../../src/node'
import { engineEnv } from '../support/engine-env'

/**
 * A real engine in a throwaway home: its own config folder, workspace and key store location,
 * and none of this computer's environment, so it never reads or writes the user's settings and
 * holds no key. Used by the live tests that run with `SAYA_BIN=/path/to/saya`.
 */
export interface LiveEngine {
    client: AcpClient
    /** The throwaway root: every file the engine wrote is below it. */
    root: string
    workspace: string
    /** Closes the engine and starts a new one on the same files; `client` is the new one. */
    restart(): Promise<void>
    stop(): Promise<void>
}

export interface EngineOptions {
    /** Run the engine process in a folder of its own, not in the workspace. */
    engineElsewhere?: boolean
    /** An OpenAI-compatible model to configure, such as the fake provider's; none otherwise. */
    modelBaseUrl?: string
    /** Ask for written titles at `initialize`. */
    generateTitles?: boolean
    /** Be told what the engine says about spending. */
    spendingNotices?: boolean
    /** The app's answers to the engine, such as for reminders. */
    handlers?: AcpClientOptions['handlers']
}

export function startEngine(bin: string, name: string, options: EngineOptions = {}): LiveEngine {
    const root = realpathSync.native(mkdtempSync(join(tmpdir(), `saya-app-${name}-`)))
    const home = join(root, 'home')
    const config = join(root, 'config')
    const workspace = join(root, 'workspace')
    const elsewhere = join(root, 'engine-cwd')
    for (const dir of [home, config, workspace, elsewhere]) mkdirSync(dir)
    const { modelBaseUrl } = options
    if (modelBaseUrl) {
        // The engine reads `$SAYA_CONFIG_HOME/saya/config.toml`.
        mkdirSync(join(config, 'saya'))
        writeFileSync(
            join(config, 'saya', 'config.toml'),
            `[ai]\nprovider = "openai_compatible"\nmodel = "scripted"\n` +
                `base_url = "${modelBaseUrl}"\napi_key = { env = "FAKE_KEY" }\n`
        )
    }
    const open = () =>
        new AcpClient({
            transport: new ProcessTransport({
                command: bin,
                args: ['acp'],
                cwd: options.engineElsewhere ? elsewhere : workspace,
                env: {
                    ...engineEnv(home, root),
                    SAYA_CONFIG_HOME: config,
                    ...(modelBaseUrl ? { FAKE_KEY: 'not-a-real-key' } : {}),
                },
            }),
            clientInfo: { name: `saya-app-live-${name}`, version: '0.0.0' },
            ...(options.generateTitles ? { generateTitles: true } : {}),
            ...(options.spendingNotices ? { spendingNotices: true } : {}),
            ...(options.handlers ? { handlers: options.handlers } : {}),
        })
    const live: LiveEngine = {
        client: open(),
        root,
        workspace,
        restart: async () => {
            await live.client.close()
            live.client = open()
        },
        stop: async () => {
            await live.client.close()
            rmSync(root, { recursive: true, force: true })
        },
    }
    return live
}
