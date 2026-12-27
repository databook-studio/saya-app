import { useEffect, useRef } from 'react'

/**
 * After a sub-page closes, the focus goes back to what opened it: the element inside `root` marked
 * `data-return="<name>"`. Waits for that element, which may still be loading.
 */
export function useReturnFocus(showing: boolean, ready: boolean) {
    const root = useRef<HTMLDivElement>(null)
    const wanted = useRef<string>(undefined)
    useEffect(() => {
        if (!showing || !ready || wanted.current === undefined) return
        const target = root.current?.querySelector<HTMLElement>(
            `[data-return="${CSS.escape(wanted.current)}"]`
        )
        wanted.current = undefined
        target?.focus()
    }, [showing, ready])
    return { root, returnTo: (name: string) => void (wanted.current = name) }
}
