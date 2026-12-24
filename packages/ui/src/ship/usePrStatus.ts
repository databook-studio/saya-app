import { useEffect, useState } from 'react'
import { onShipped } from './events'
import type { PrStatus, ShipHost } from './types'

/** The pull request is read no more often than this by the poll. */
export const POLL_MS = 60_000

const inView = () => document.visibilityState === 'visible' && document.hasFocus()

/**
 * The pull request of the folder's branch, for the header chip. It is read only while the
 * window is focused and the chat is in view, at most once a minute, and straight after the
 * user pushed or opened one. A failed read shows no chip.
 */
export function usePrStatus(
    ship: Pick<ShipHost, 'prStatus'> | undefined,
    folder: string | undefined,
    active: boolean
): PrStatus | null {
    const [read, setRead] = useState<{ folder: string; status: PrStatus | null }>()
    useEffect(() => {
        if (!ship || !folder || !active) return
        let last = -Infinity
        let busy = false
        let stopped = false
        const load = async (force: boolean) => {
            const now = Date.now()
            if (stopped || busy || !inView() || (!force && now - last < POLL_MS)) return
            busy = true
            last = now
            const status = await ship.prStatus(folder).catch(() => null)
            busy = false
            if (!stopped) setRead({ folder, status })
        }
        const poll = () => void load(false)
        void load(false)
        const timer = setInterval(poll, POLL_MS)
        window.addEventListener('focus', poll)
        document.addEventListener('visibilitychange', poll)
        const off = onShipped(() => void load(true))
        return () => {
            stopped = true
            clearInterval(timer)
            window.removeEventListener('focus', poll)
            document.removeEventListener('visibilitychange', poll)
            off()
        }
    }, [ship, folder, active])
    return active && read?.folder === folder ? (read?.status ?? null) : null
}
