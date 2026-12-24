import { useCallback, useState } from 'react'
import { describe } from './useLoad'

/** Runs one git action at a time, keeps its error for the pane, and calls `done` after a success. */
export function useGitAction(done: () => void) {
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const run = useCallback(
        async <T>(work: () => Promise<T>): Promise<T | undefined> => {
            setBusy(true)
            setError(null)
            try {
                const result = await work()
                done()
                return result
            } catch (failure) {
                setError(describe(failure))
                return undefined
            } finally {
                setBusy(false)
            }
        },
        [done]
    )
    return { busy, error, run }
}
