import type { McpTestRequest, McpTestResult } from '@saya/acp-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { McpConfig } from './types'

/**
 * One test of a server, which the person can stop waiting for. The app sets no time limit: the
 * engine has its own. `run` answers nothing when it was cancelled, or left behind.
 */
export function useServerTest(api: McpConfig) {
    const [running, setRunning] = useState(false)
    const wait = useRef<AbortController>(undefined)
    useEffect(() => () => wait.current?.abort(), [])
    const run = useCallback(
        async (request: McpTestRequest): Promise<McpTestResult | undefined> => {
            const mine = new AbortController()
            wait.current = mine
            setRunning(true)
            try {
                const found = await api.test(request, mine.signal)
                return mine.signal.aborted ? undefined : found
            } catch (error) {
                if (mine.signal.aborted) return undefined
                throw error
            } finally {
                if (wait.current === mine) setRunning(false)
            }
        },
        [api]
    )
    const cancel = useCallback(() => wait.current?.abort(), [])
    return { running, run, cancel }
}
