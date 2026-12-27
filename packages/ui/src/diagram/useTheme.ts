import { useEffect, useState, type RefObject } from 'react'
import type { Theme } from './engine/svg'

const DARK = '(prefers-color-scheme: dark)'

/** The theme in force where `ref` sits: the nearest `data-theme`, else the system's. */
function themeAt(element: Element | null): Theme {
    const said = element?.closest('[data-theme]')?.getAttribute('data-theme')
    if (said === 'dark' || said === 'light') return said
    return window.matchMedia?.(DARK).matches ? 'dark' : 'light'
}

export function useTheme(ref: RefObject<Element | null>): Theme | undefined {
    const [theme, setTheme] = useState<Theme>()
    useEffect(() => {
        const read = () => setTheme(themeAt(ref.current))
        read()
        const system = window.matchMedia?.(DARK)
        system?.addEventListener?.('change', read)
        const root = ref.current?.closest('.saya-root')
        const watch = new MutationObserver(read)
        if (root) watch.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
        return () => {
            system?.removeEventListener?.('change', read)
            watch.disconnect()
        }
    }, [ref])
    return theme
}
