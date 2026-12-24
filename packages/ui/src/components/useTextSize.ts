import { useCallback, useLayoutEffect } from 'react'
import { stepTextSize, type SettingsStore } from '../settings/settings-store'

/**
 * Applies the chosen text size as the document's root font size (every length in the theme is
 * in rem), and gives the keyboard's way to change it.
 */
export function useTextSize(settings: SettingsStore, size: number) {
    // Before paint, and before any child measures its text.
    useLayoutEffect(() => {
        if (size === 100) return
        const root = document.documentElement
        const before = root.style.fontSize
        root.style.fontSize = `${size}%`
        return () => {
            root.style.fontSize = before
        }
    }, [size])

    const change = useCallback(
        (by: 1 | -1 | 0) =>
            settings.update({
                textSize: by === 0 ? 100 : stepTextSize(settings.getSnapshot().textSize, by),
            }),
        [settings]
    )
    return { scale: size / 100, change }
}
