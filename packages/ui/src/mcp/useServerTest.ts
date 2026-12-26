import type { McpTestRequest, McpTestResult } from '@saya/acp-client'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { McpConfig } from './types'

interface Wait {
    name: string
    controller: AbortController
    /** The engine was asked to stop it. */
    asked?: boolean
}

/**
 * One test of a server, which the person can cancel: in the engine where it can be stopped
 * there, else only the waiting for it. The app sets no time limit: the engine has its own.
 * `run` answers nothing when it was cancelled, or left behind.
 */
export function useServerTest(api: McpConfig) {
    const [running, setRunning] = useState(false)
    const wait = useRef<Wait>(undefined)
    const cancel = useCallback(() => {
        const mine = wait.current
        if (!mine || mine.asked) return
        const leave = () => mine.controller.abort()
        if (!api.cancelTest) return leave()
        mine.asked = true
        // Waited for: a new test that overtook it would be refused.
        void api.cancelTest(mine.name).then(leave, leave)
    }, [api])
    const leaving = useRef(cancel)
    useEffect(() => void (leaving.current = cancel), [cancel])
    useEffect(
        () => () => {
            leaving.current()
            wait.current?.controller.abort()
        },
        []
    )
    const run = useCallback(
        async (request: McpTestRequest): Promise<McpTestResult | undefined> => {
            const controller = new AbortController()
            const mine: Wait = { name: request.name, controller }
            const { signal } = controller
            wait.current = mine
            setRunning(true)
            try {
                const found = await api.test(request, signal)
                return signal.aborted || found.cancelled ? undefined : found
            } catch (error) {
                if (signal.aborted) return undefined
                throw error
            } finally {
                if (wait.current === mine) {
                    wait.current = undefined
                    setRunning(false)
                }
            }
        },
        [api]
    )
    return { running, run, cancel }
}
