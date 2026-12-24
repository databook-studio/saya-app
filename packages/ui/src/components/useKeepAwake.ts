import { useEffect, useRef } from 'react'
import type { ChatHost } from './types'

/**
 * Tells the host to keep the Mac awake while at least one chat runs, if the user allows it.
 * Called once per change, and released when the view goes away. The host owns the mechanism.
 */
export function useKeepAwake(host: ChatHost, running: boolean, enabled: boolean): void {
    const keepAwake = host.keepAwake
    const holding = useRef(false)
    const want = running && enabled
    useEffect(() => {
        if (holding.current === want) return
        holding.current = want
        keepAwake?.(want)
    }, [keepAwake, want])
    useEffect(
        () => () => {
            if (holding.current) {
                holding.current = false
                keepAwake?.(false)
            }
        },
        [keepAwake]
    )
}
