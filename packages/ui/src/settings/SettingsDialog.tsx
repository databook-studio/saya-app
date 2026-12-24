import * as Dialog from '@radix-ui/react-dialog'
import { useState, type KeyboardEvent } from 'react'
import type { ShortcutGroup } from '../composer/shortcuts'
import { useRoot } from '../primitives'
import type { EngineState } from '../state/types'
import { ChatsSection, type ChatChoices } from './ChatsSection'
import type { ChatPages } from './chat-pages'
import { AboutSection } from './AboutSection'
import { EngineSection } from './EngineSection'
import { GeneralSection } from './GeneralSection'
import type { ReachHost } from './ReachSettings'
import { HooksSection } from './HooksSection'
import { InstructionsSection } from './InstructionsSection'
import { McpSection } from './McpSection'
import { ModelsSection } from '../models/ModelsSection'
import type { ProfileDraft } from '../providers/types'
import { isPhased, isV2 } from '../setup/types'
import { BypassSetting } from './BypassSetting'
import { MemorySection } from './MemorySection'
import { PermissionsSection } from './PermissionsSection'
import type { AboutHost, EngineHost, ProvidersPage } from './host-types'
import { ProvidersSection } from './ProvidersSection'
import type { AppSettings } from './settings-store'
import { ShortcutsSection } from './ShortcutsSection'

type Section =
    | 'General'
    | 'Providers'
    | 'Models'
    | 'Chats'
    | 'Instructions'
    | 'MCP servers'
    | 'Permissions'
    | 'Memory'
    | 'Hooks'
    | 'Shortcuts'
    | 'Engine'
    | 'About'

/** The pages in order; the per-chat ones exist only when the engine offers them. */
function sectionsFor(
    pages: ChatPages,
    providers: boolean,
    models: boolean,
    bypass: boolean
): Section[] {
    return [
        'General',
        ...(providers ? (['Providers'] as const) : []),
        ...(models ? (['Models'] as const) : []),
        'Chats',
        ...(pages.instructions ? (['Instructions'] as const) : []),
        ...(pages.mcp ? (['MCP servers'] as const) : []),
        ...(pages.grants || bypass ? (['Permissions'] as const) : []),
        ...(pages.memory ? (['Memory'] as const) : []),
        ...((pages.details?.hooks?.length ?? 0) > 0 ? (['Hooks'] as const) : []),
        'Shortcuts',
        'Engine',
        'About',
    ]
}

type Props = {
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
    /** The page shown on opening; General when absent. */
    initialSection?: Section | undefined
    onClose: () => void
}

/** Preferences in a dialog over the chat. Every change applies at once and is saved. */
export function SettingsDialog(props: Props) {
    const container = useRoot()
    const [section, setSection] = useState<Section>(props.initialSection ?? 'General')
    const [draft, setDraft] = useState<ProfileDraft>()
    const {
        settings,
        onChange,
        choices,
        shortcuts,
        engine,
        engineHost,
        aboutHost,
        canNotify,
        canKeepAwake,
        canTray = false,
        canCheckPrs = false,
        pages,
        providers,
        onClose,
    } = props
    const bypassApi = providers && isV2(providers.api) ? providers.api : undefined
    const SECTIONS = sectionsFor(
        pages,
        providers !== undefined,
        providers !== undefined && isPhased(providers.api),
        bypassApi !== undefined
    )
    const move = (event: KeyboardEvent, from: number) => {
        const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0
        if (step === 0) return
        event.preventDefault()
        const next = SECTIONS[(from + step + SECTIONS.length) % SECTIONS.length]!
        setSection(next)
        document.getElementById(`saya-settings-tab-${next}`)?.focus()
    }
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content className="saya-dialog saya-settings" aria-describedby={undefined}>
                    <Dialog.Title className="saya-dialog-title">Settings</Dialog.Title>
                    <div className="saya-settings-body">
                        <div
                            role="tablist"
                            aria-orientation="vertical"
                            className="saya-settings-tabs"
                        >
                            {SECTIONS.map((name, index) => (
                                <button
                                    key={name}
                                    id={`saya-settings-tab-${name}`}
                                    type="button"
                                    role="tab"
                                    aria-selected={section === name}
                                    aria-controls="saya-settings-panel"
                                    tabIndex={section === name ? 0 : -1}
                                    onClick={() => {
                                        setDraft(undefined)
                                        setSection(name)
                                    }}
                                    onKeyDown={event => move(event, index)}
                                >
                                    {name}
                                </button>
                            ))}
                        </div>
                        <div
                            id="saya-settings-panel"
                            role="tabpanel"
                            aria-labelledby={`saya-settings-tab-${section}`}
                            className="saya-settings-panel"
                        >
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
                                    onSaveAsProfile={next => {
                                        setDraft(next)
                                        setSection('Models')
                                    }}
                                />
                            )}
                            {section === 'Models' && providers && (
                                <ModelsSection page={providers} prefill={draft} />
                            )}
                            {section === 'Chats' && (
                                <ChatsSection
                                    settings={settings}
                                    choices={choices}
                                    onChange={onChange}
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
                                <InstructionsSection
                                    pages={{ ...pages, instructions: pages.instructions }}
                                />
                            )}
                            {section === 'MCP servers' && pages.mcp && (
                                <McpSection pages={{ ...pages, mcp: pages.mcp }} />
                            )}
                            {section === 'Permissions' && bypassApi && providers && (
                                <BypassSetting api={bypassApi} restart={providers.restart} />
                            )}
                            {section === 'Permissions' && pages.grants && (
                                <PermissionsSection pages={{ ...pages, grants: pages.grants }} />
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
                                <EngineSection
                                    engine={engine}
                                    host={engineHost}
                                    onRestarted={onClose}
                                />
                            )}
                            {section === 'About' && (
                                <AboutSection
                                    engine={engine}
                                    host={aboutHost}
                                    updates={
                                        props.canUpdate
                                            ? {
                                                  check: settings.checkUpdates,
                                                  onChange: checkUpdates =>
                                                      onChange({ checkUpdates }),
                                              }
                                            : undefined
                                    }
                                />
                            )}
                        </div>
                    </div>
                    <div className="saya-approval-actions">
                        <Dialog.Close asChild>
                            <button type="button" className="saya-btn">
                                Close
                            </button>
                        </Dialog.Close>
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
