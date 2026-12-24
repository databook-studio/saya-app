import { createContext, useCallback, useContext, useMemo, type ReactNode } from 'react'
import type { SettingsStore } from '../settings'
import { useObservable } from '../state/hooks'

/** The picker's favourite and hidden models: the app's own choices, never sent to the engine. */
export interface ModelPrefs {
    favourites: ReadonlySet<string>
    hidden: ReadonlySet<string>
    toggleFavourite(key: string): void
    toggleHidden(key: string): void
}

/** Absent: the app keeps no such choices and the picker draws no star or hide control. */
export const ModelPrefsContext = createContext<ModelPrefs | undefined>(undefined)

export const useModelPrefs = (): ModelPrefs | undefined => useContext(ModelPrefsContext)

const toggled = (list: readonly string[], key: string): string[] =>
    list.includes(key) ? list.filter(k => k !== key) : [...list, key]

/** Keeps the choices in the user's settings. */
export function ModelPrefsProvider({
    settings,
    children,
}: {
    settings: SettingsStore
    children: ReactNode
}) {
    const prefs = useObservable(settings)
    const toggleFavourite = useCallback(
        (key: string) =>
            settings.update({
                favouriteModels: toggled(settings.getSnapshot().favouriteModels, key),
            }),
        [settings]
    )
    const toggleHidden = useCallback(
        (key: string) =>
            settings.update({ hiddenModels: toggled(settings.getSnapshot().hiddenModels, key) }),
        [settings]
    )
    const value = useMemo<ModelPrefs>(
        () => ({
            favourites: new Set(prefs.favouriteModels),
            hidden: new Set(prefs.hiddenModels),
            toggleFavourite,
            toggleHidden,
        }),
        [prefs.favouriteModels, prefs.hiddenModels, toggleFavourite, toggleHidden]
    )
    return <ModelPrefsContext.Provider value={value}>{children}</ModelPrefsContext.Provider>
}
