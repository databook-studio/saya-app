import { useMemo } from 'react'
import type { AppSettings, ProvidersPage } from '../settings'
import { chatChoices, SettingsDialog } from '../settings'
import { AboutDialog, type AboutMode } from '../sidebar'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'
import { SkillsDialog } from '../pages/SkillsDialog'
import { LinkConfirm } from './LinkConfirm'
import { TrayBridge } from './TrayBridge'
import { useChatPages } from './useChatPages'
import { useCopies } from './useCopies'
import { hasProviderPage } from './provider-page'
import { mcpConfig, spendingConfig, webSearchConfig } from './tool-pages'
import { SHORTCUT_GROUPS } from './shortcut-groups'
import type { ChatHost } from './types'
import type { OpenOn } from './useShellDialogState'
import type { SpendingTarget } from '../transcript/provider-settings'

type Props = {
    store: SayaStore
    session: SessionView | undefined
    state: StoreState
    host: ChatHost
    folder: string
    root: HTMLElement | null
    prefs: AppSettings
    onPrefs: (patch: Partial<AppSettings>) => void
    settingsOpen: boolean
    /** Open settings on this page instead of General. */
    settingsSection: OpenOn | undefined
    /** What the Spending page opens on. */
    spendingTarget: SpendingTarget | undefined
    onCloseSettings: () => void
    skillsOpen: boolean
    onCloseSkills: () => void
    about: AboutMode | null
    onCloseAbout: () => void
    link: string | null
    onCloseLink: () => void
    /** How many chats wait on the person, for the menu-bar icon. */
    needsYou: number
    /** The menu-bar menu asked for a new chat. */
    onNewChat: () => void
}

/** The shell's modal dialogs: settings, about, and the confirmation before an outside link opens. */
export function ShellDialogs({
    store,
    session,
    state,
    host,
    folder,
    root,
    prefs,
    onPrefs,
    settingsOpen,
    settingsSection,
    spendingTarget,
    onCloseSettings,
    skillsOpen,
    onCloseSkills,
    about,
    onCloseAbout,
    link,
    onCloseLink,
    needsYou,
    onNewChat,
}: Props) {
    const running = useMemo(
        () =>
            Object.values(state.sessions)
                .filter(view => view.turn.status !== 'idle')
                .map(view => view.sessionId),
        [state.sessions]
    )
    const { openInEditor, openEngineFile } = host
    const files = useMemo(() => ({ openInEditor, openEngineFile }), [openInEditor, openEngineFile])
    const chatPages = useChatPages(store, state, session, settingsOpen, files)
    const copies = useCopies(store, host.worktrees)
    const pages = useMemo(
        () => ({ ...chatPages, ...(copies ? { copies } : {}) }),
        [chatPages, copies]
    )
    const { providerKeys } = host
    const restart = host.engine?.restart
    const offered = hasProviderPage(store.client, host)
    const providers = useMemo<ProvidersPage | undefined>(
        () =>
            offered && providerKeys && restart
                ? {
                      api: store.client.saya.setup,
                      keys: providerKeys,
                      restart,
                      service: {
                          saved: prefs.ownService,
                          keep: ownService => onPrefs({ ownService }),
                      },
                      hosts: {
                          list: prefs.localHosts,
                          set: localHosts => onPrefs({ localHosts }),
                      },
                  }
                : undefined,
        [offered, providerKeys, restart, store, prefs.localHosts, prefs.ownService, onPrefs]
    )
    // What the engine offers is known once it is ready.
    const ready = state.engine.state === 'ready'
    const servers = useMemo(
        () => (ready ? mcpConfig(store.client, host) : undefined),
        [ready, store, host]
    )
    const search = useMemo(
        () => (ready ? webSearchConfig(store.client, host) : undefined),
        [ready, store, host]
    )
    const { sessionId } = chatPages
    const spending = useMemo(
        () => (ready ? spendingConfig(store, sessionId, spendingTarget) : undefined),
        [ready, store, sessionId, spendingTarget]
    )
    return (
        <>
            <TrayBridge
                tray={host.tray}
                visible={prefs.menuBarIcon}
                running={running}
                needsYou={needsYou}
                onNewChat={onNewChat}
                onStop={id => void store.cancel(id)}
                container={root}
            />
            {settingsOpen && (
                <SettingsDialog
                    initialSection={settingsSection}
                    settings={prefs}
                    onChange={onPrefs}
                    choices={chatChoices(state)}
                    shortcuts={SHORTCUT_GROUPS}
                    engine={state.engine}
                    engineHost={host.engine}
                    aboutHost={host.about}
                    canNotify={host.notify !== undefined}
                    canKeepAwake={host.keepAwake !== undefined}
                    canTray={host.tray !== undefined}
                    canUpdate={host.updates !== undefined}
                    canCheckPrs={host.ship !== undefined}
                    reach={host.reach}
                    pages={pages}
                    providers={providers}
                    servers={servers}
                    search={search}
                    spending={spending}
                    onClose={onCloseSettings}
                    onStartChat={() => store.newChat()}
                />
            )}
            {skillsOpen && (
                <SkillsDialog
                    store={store}
                    sessionId={pages.sessionId}
                    folder={folder}
                    host={host}
                    onClose={onCloseSkills}
                />
            )}
            {about && (
                <AboutDialog
                    mode={about}
                    engine={state.engine}
                    folder={folder}
                    onClose={onCloseAbout}
                />
            )}
            {link && (
                <LinkConfirm
                    url={link}
                    container={root}
                    onOpen={url => {
                        onCloseLink()
                        host.openExternal(url)
                    }}
                    onCancel={onCloseLink}
                />
            )}
        </>
    )
}
