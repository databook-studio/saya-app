import { useCallback, useEffect, useRef, useState } from 'react'
import type { AcpClient } from '@saya/acp-client'
import { ConnectError, type Engine, type EngineConnection, type EngineInfo } from './connect'

export type EngineState =
    | { status: 'starting' }
    | { status: 'ready'; client: AcpClient; info: EngineInfo }
    | {
          status: 'failed'
          phase: 'start' | 'initialize' | 'incompatible' | 'ended'
          message: string
          engineVersion?: string
          stderr: string[]
      }

export interface EngineController {
    state: EngineState
    /** Starts the engine again after a failure. Never called by the app on its own. */
    restart(): void
}

/**
 * Owns the one engine of the app. It starts when the app opens (no folder is needed: each
 * chat names its own folder) and restarts only when the user presses Restart.
 */
export function useEngine(engine: Engine): EngineController {
    const [state, setState] = useState<EngineState>({ status: 'starting' })
    const attempt = useRef(0)
    const current = useRef<EngineConnection | undefined>(undefined)
    const unsubscribe = useRef<(() => void) | undefined>(undefined)

    const release = useCallback(async () => {
        unsubscribe.current?.()
        unsubscribe.current = undefined
        const connection = current.current
        current.current = undefined
        await connection?.close()
    }, [])

    const stderrTail = useCallback(
        () =>
            engine
                .diagnostics()
                .then(d => d.stderr)
                .catch(() => []),
        [engine]
    )

    const start = useCallback(() => {
        const id = ++attempt.current
        setState({ status: 'starting' })
        void (async () => {
            await release()
            // A newer attempt (or an unmount) took over while the old engine was stopping.
            if (attempt.current !== id) return
            try {
                const connection = await engine.connect()
                if (attempt.current !== id) {
                    await connection.close()
                    return
                }
                current.current = connection
                unsubscribe.current = connection.onEnded(async message => {
                    if (attempt.current !== id) return
                    const stderr = await stderrTail()
                    setState({ status: 'failed', phase: 'ended', message, stderr })
                })
                setState({ status: 'ready', client: connection.client, info: connection.info })
            } catch (error) {
                if (attempt.current !== id) return
                setState({
                    status: 'failed',
                    phase: error instanceof ConnectError ? error.phase : 'start',
                    message: error instanceof Error ? error.message : String(error),
                    engineVersion: error instanceof ConnectError ? error.engineVersion : undefined,
                    stderr: await stderrTail(),
                })
            }
        })()
    }, [engine, release, stderrTail])

    useEffect(() => {
        start()
        return () => {
            attempt.current += 1
            void release()
        }
    }, [start, release])

    return { state, restart: start }
}
