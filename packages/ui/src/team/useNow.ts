import { useEffect, useState } from 'react'

/** The current time in ms, ticking once a second while `active`; otherwise it holds still. */
export function useNow(active: boolean): number {
    const [now, setNow] = useState(() => Date.now())
    useEffect(() => {
        if (!active) return
        const tick = () => setNow(Date.now())
        const first = setTimeout(tick, 0)
        const timer = setInterval(tick, 1000)
        return () => {
            clearTimeout(first)
            clearInterval(timer)
        }
    }, [active])
    return now
}
