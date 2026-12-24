import type { ReactNode } from 'react'
import { ModelPrefsProvider } from '../composer/model-prefs'
import { TextScaleContext } from '../primitives/text-scale'
import { RootContext } from '../primitives'
import type { SettingsStore } from '../settings'
import { ProviderSettingsContext } from '../transcript/provider-settings'

/** What every part of the shell reads from context: where popovers mount, the picker's own choices. */
export function ShellProviders({
    root,
    settings,
    onProviderSettings,
    scale,
    children,
}: {
    root: HTMLElement | null
    settings: SettingsStore
    onProviderSettings: (() => void) | undefined
    /** The text size as a factor. */
    scale: number
    children: ReactNode
}) {
    return (
        <RootContext.Provider value={root}>
            <ProviderSettingsContext.Provider value={onProviderSettings}>
                <TextScaleContext.Provider value={scale}>
                    <ModelPrefsProvider settings={settings}>{children}</ModelPrefsProvider>
                </TextScaleContext.Provider>
            </ProviderSettingsContext.Provider>
        </RootContext.Provider>
    )
}
