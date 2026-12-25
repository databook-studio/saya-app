import type { ReactNode } from 'react'
import { DocumentsContext } from '../composer/documents-context'
import { ReminderCards } from '../reminders/ReminderCard'
import { ModelPrefsProvider } from '../composer/model-prefs'
import { SavePicture } from '../diagram/files'
import { PromptsContext } from '../prompts/context'
import { ReportContext } from '../report/context'
import { TextScaleContext } from '../primitives/text-scale'
import { RootContext } from '../primitives'
import type { SettingsStore } from '../settings'
import { ProviderSettingsContext } from '../transcript/provider-settings'
import { SaveTable } from '../transcript/save-table'
import type { ChatHost } from './types'
import type { useShellExtras } from './useShellExtras'

/** What every part of the shell reads from context: where popovers mount, the picker's own choices. */
export function ShellProviders({
    root,
    settings,
    onProviderSettings,
    host,
    scale,
    extras,
    children,
}: {
    root: HTMLElement | null
    settings: SettingsStore
    onProviderSettings: (() => void) | undefined
    /** The text size as a factor. */
    scale: number
    /** Saves a table or a diagram from an answer, when it can. */
    host: ChatHost
    /** What the app keeps of its own: reminders, prompts, the report and documents. */
    extras: ReturnType<typeof useShellExtras>
    children: ReactNode
}) {
    return (
        <RootContext.Provider value={root}>
            <ProviderSettingsContext.Provider value={onProviderSettings}>
                <TextScaleContext.Provider value={scale}>
                    <SaveTable.Provider value={host.exportCsv}>
                        <SavePicture.Provider value={host.exportPicture}>
                            <ModelPrefsProvider settings={settings}>
                                <ReminderCards.Provider value={extras.reminders.cards}>
                                    <PromptsContext.Provider value={extras.prompts.value}>
                                        <ReportContext.Provider value={extras.report.open}>
                                            <DocumentsContext.Provider value={extras.documents}>
                                                {children}
                                            </DocumentsContext.Provider>
                                        </ReportContext.Provider>
                                    </PromptsContext.Provider>
                                </ReminderCards.Provider>
                            </ModelPrefsProvider>
                        </SavePicture.Provider>
                    </SaveTable.Provider>
                </TextScaleContext.Provider>
            </ProviderSettingsContext.Provider>
        </RootContext.Provider>
    )
}
