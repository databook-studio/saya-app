import type { ReactNode } from 'react'
import { ReminderCards, type ReminderCardsValue } from '../reminders/ReminderCard'
import { ModelPrefsProvider } from '../composer/model-prefs'
import { SavePicture } from '../diagram/files'
import { TextScaleContext } from '../primitives/text-scale'
import { RootContext } from '../primitives'
import type { SettingsStore } from '../settings'
import { ProviderSettingsContext } from '../transcript/provider-settings'
import { SaveTable } from '../transcript/save-table'
import type { ChatHost } from './types'

/** What every part of the shell reads from context: where popovers mount, the picker's own choices. */
export function ShellProviders({
    root,
    settings,
    onProviderSettings,
    saveTable,
    savePicture,
    scale,
    reminders,
    children,
}: {
    root: HTMLElement | null
    settings: SettingsStore
    onProviderSettings: (() => void) | undefined
    /** The text size as a factor. */
    scale: number
    /** Saves a table from an answer; absent: the host cannot. */
    saveTable?: ChatHost['exportCsv']
    savePicture?: ChatHost['exportPicture']
    reminders: ReminderCardsValue
    children: ReactNode
}) {
    return (
        <RootContext.Provider value={root}>
            <ProviderSettingsContext.Provider value={onProviderSettings}>
                <TextScaleContext.Provider value={scale}>
                    <SaveTable.Provider value={saveTable}>
                        <SavePicture.Provider value={savePicture}>
                            <ModelPrefsProvider settings={settings}>
                                <ReminderCards.Provider value={reminders}>
                                    {children}
                                </ReminderCards.Provider>
                            </ModelPrefsProvider>
                        </SavePicture.Provider>
                    </SaveTable.Provider>
                </TextScaleContext.Provider>
            </ProviderSettingsContext.Provider>
        </RootContext.Provider>
    )
}
