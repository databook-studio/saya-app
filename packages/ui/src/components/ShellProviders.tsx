import type { ReactNode } from 'react'
import { ReminderCards, type ReminderCardsValue } from '../reminders/ReminderCard'
import { ModelPrefsProvider } from '../composer/model-prefs'
import { SavePicture } from '../diagram/files'
import { PromptsContext, type PromptsValue } from '../prompts/context'
import { ReportContext } from '../report/context'
import { TextScaleContext } from '../primitives/text-scale'
import { RootContext } from '../primitives'
import type { SettingsStore } from '../settings'
import {
    McpSettingsContext,
    ProviderNeededContext,
    ProviderSettingsContext,
} from '../transcript/provider-settings'
import { SaveTable } from '../transcript/save-table'
import type { ChatHost } from './types'

/** What every part of the shell reads from context: where popovers mount, the picker's own choices. */
export function ShellProviders({
    root,
    settings,
    onProviderSettings,
    providerMissing,
    onMcpSettings,
    host,
    scale,
    reminders,
    prompts,
    report,
    children,
}: {
    root: HTMLElement | null
    settings: SettingsStore
    onProviderSettings: (() => void) | undefined
    /** No model provider is set up yet. */
    providerMissing: boolean
    onMcpSettings: () => void
    /** The text size as a factor. */
    scale: number
    /** Saves a table or a diagram from an answer, when it can. */
    host: ChatHost
    reminders: ReminderCardsValue
    prompts: PromptsValue | undefined
    report: () => void
    children: ReactNode
}) {
    return (
        <RootContext.Provider value={root}>
            <ProviderSettingsContext.Provider value={onProviderSettings}>
                <ProviderNeededContext.Provider
                    value={providerMissing ? onProviderSettings : undefined}
                >
                    <McpSettingsContext.Provider value={onMcpSettings}>
                        <TextScaleContext.Provider value={scale}>
                            <SaveTable.Provider value={host.exportCsv}>
                                <SavePicture.Provider value={host.exportPicture}>
                                    <ModelPrefsProvider settings={settings}>
                                        <ReminderCards.Provider value={reminders}>
                                            <PromptsContext.Provider value={prompts}>
                                                <ReportContext.Provider value={report}>
                                                    {children}
                                                </ReportContext.Provider>
                                            </PromptsContext.Provider>
                                        </ReminderCards.Provider>
                                    </ModelPrefsProvider>
                                </SavePicture.Provider>
                            </SaveTable.Provider>
                        </TextScaleContext.Provider>
                    </McpSettingsContext.Provider>
                </ProviderNeededContext.Provider>
            </ProviderSettingsContext.Provider>
        </RootContext.Provider>
    )
}
