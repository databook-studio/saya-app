import type { ShortcutGroup } from '../composer/shortcuts'
import type { EngineState } from '../state/types'
import { McpPage } from '../mcp/McpPage'
import type { McpConfig } from '../mcp/types'
import { ModelsSection } from '../models/ModelsSection'
import type { WebSearchConfig } from '../websearch/types'
import { WebSearchPage } from '../websearch/WebSearchPage'
import { SpendingPage } from '../spending/SpendingPage'
import type { SpendingConfig } from '../spending/types'
import type { ReachHost } from './ReachSettings'
import type { ProfileDraft } from '../providers/types'
import { isV2 } from '../setup/types'
import { AboutSection } from './AboutSection'
import { ChatsSection, type ChatChoices } from './ChatsSection'
import type { ChatPages } from './chat-pages'
import { EngineSection } from './EngineSection'
import { GeneralSection } from './GeneralSection'
import { HooksSection } from './HooksSection'
import type { AboutHost, EngineHost, ProvidersPage } from './host-types'
import { InstructionsSection } from './InstructionsSection'
import { ChatServers, McpSection } from './McpSection'
import { MemorySection } from './MemorySection'
import { PermissionsPage } from './PermissionsPage'
import { ProvidersSection } from './ProvidersSection'
import type { Section } from './sections'
import type { AppSettings } from './settings-store'
import { ShortcutsSection } from './ShortcutsSection'

export type ContentProps = {
    settings: AppSettings
    onChange: (patch: Partial<AppSettings>) => void
    choices: ChatChoices
    shortcuts: readonly ShortcutGroup[]
    engine: EngineState
    engineHost: EngineHost | undefined
    aboutHost?: AboutHost | undefined
    canNotify: boolean
    canKeepAwake: boolean
    /** The host has a menu-bar icon the user may hide. */
    canTray?: boolean
    /** The host can update the app. */
    canUpdate?: boolean
    /** The host can read the branch's pull request. */
    canCheckPrs?: boolean
    /** The system-wide shortcut and the login entry. */
    reach?: ReachHost | undefined
    pages: ChatPages
    /** Present only when the engine offers setup and the host stores keys. */
    providers?: ProvidersPage
    /** Present when the engine lets MCP servers be configured. */
    servers?: McpConfig | undefined
    /** Present when the engine lets web search be set up. */
    search?: WebSearchConfig | undefined
    /** Present when the engine counts what model calls cost. */
    spending?: SpendingConfig | undefined
    onClose: () => void
    /** Leaves for an empty chat. */
    onStartChat?: (() => void) | undefined
}

type Props = ContentProps & {
    section: Section
    /** The choice a provider page sent to Models. */
    draft: ProfileDraft | undefined
    onSaveAsProfile(draft: ProfileDraft): void
    onOpenProviders(id: string): void
    /** The provider whose page Providers opens on. */
    openProvider?: string | undefined
}

/** The page of the section in view. */
export function SettingsContent(props: Props) {
    const { section, draft, onSaveAsProfile } = props
    const { settings, onChange, choices, shortcuts, engine, engineHost, aboutHost } = props
    const { canNotify, canKeepAwake, canTray = false, canCheckPrs = false } = props
    const { pages, providers, onClose } = props
    const bypassApi = providers && isV2(providers.api) ? providers.api : undefined
    return (
        <>
            {section === 'General' && (
                <GeneralSection
                    settings={settings}
                    onChange={onChange}
                    canNotify={canNotify}
                    canKeepAwake={canKeepAwake}
                    canTray={canTray}
                    canCheckPrs={canCheckPrs}
                    reach={props.reach}
                />
            )}
            {section === 'Providers' && providers && (
                <ProvidersSection
                    page={providers}
                    onSaveAsProfile={onSaveAsProfile}
                    onStartChat={() => {
                        props.onStartChat?.()
                        onClose()
                    }}
                    openOn={props.openProvider}
                />
            )}
            {section === 'Models' && providers && (
                <ModelsSection
                    page={providers}
                    prefill={draft}
                    chatModel={settings.defaultModel}
                    onOpenProvider={props.onOpenProviders}
                />
            )}
            {section === 'Spending' && props.spending && <SpendingPage api={props.spending} />}
            {section === 'Chats' && (
                <ChatsSection
                    settings={settings}
                    choices={choices}
                    onChange={onChange}
                    copies={pages.copies}
                    titles={
                        pages.requestsTitles === undefined
                            ? undefined
                            : {
                                  inUse: pages.requestsTitles,
                                  restart: engineHost?.restart,
                              }
                    }
                />
            )}
            {section === 'Instructions' && pages.instructions && (
                <InstructionsSection pages={{ ...pages, instructions: pages.instructions }} />
            )}
            {section === 'MCP servers' &&
                (props.servers ? (
                    <McpPage api={props.servers} cwd={pages.cwd || undefined}>
                        {pages.mcp && <ChatServers pages={{ ...pages, mcp: pages.mcp }} />}
                    </McpPage>
                ) : (
                    pages.mcp && <McpSection pages={{ ...pages, mcp: pages.mcp }} />
                ))}
            {section === 'Web search' && props.search && <WebSearchPage api={props.search} />}
            {section === 'Permissions' && (
                <PermissionsPage
                    pages={pages}
                    setup={
                        bypassApi && providers
                            ? { api: bypassApi, restart: providers.restart }
                            : undefined
                    }
                />
            )}
            {section === 'Memory' && pages.memory && (
                <MemorySection
                    pages={{ ...pages, memory: pages.memory }}
                    setup={
                        bypassApi && providers
                            ? { api: bypassApi, restart: providers.restart }
                            : undefined
                    }
                />
            )}
            {section === 'Hooks' && <HooksSection pages={pages} />}
            {section === 'Shortcuts' && <ShortcutsSection groups={shortcuts} />}
            {section === 'Engine' && (
                <EngineSection engine={engine} host={engineHost} onRestarted={onClose} />
            )}
            {section === 'About' && (
                <AboutSection
                    engine={engine}
                    host={aboutHost}
                    updates={
                        props.canUpdate
                            ? {
                                  check: settings.checkUpdates,
                                  onChange: checkUpdates => onChange({ checkUpdates }),
                              }
                            : undefined
                    }
                />
            )}
        </>
    )
}
