import { useCallback, useEffect, useState } from 'react'
import { Header, NavControls, PaneResizer, useLayout, useSessionHistory, KEYS } from '../frame'
import { RightPanel } from '../panel'
import { ShipChip } from '../ship'
import { Sidebar } from '../sidebar'
import { draftBookFor } from '../state/draft-book'
import { useSayaClient, useStoreState } from '../state/hooks'
import { Conversation } from './Conversation'
import { hasProviderPage } from './provider-page'
import { ShellDialogs } from './ShellDialogs'
import { ShellProviders } from './ShellProviders'
import { ShortcutsHelp } from './ShortcutsHelp'
import { SplitPane } from './SplitPane'
import { hostFor } from './plain-folder'
import { asksFor, useAttention } from './useAttention'
import { useBackgroundAlerts } from './useBackgroundAlerts'
import { useChatSearch } from './useChatSearch'
import { useJobsApi } from './useJobsApi'
import { useKeepAwake } from './useKeepAwake'
import { useContextSlots } from './useContextSlots'
import { useFindTarget } from './useFindTarget'
import { useReview } from './useReview'
import { useLocalStores } from './useLocalStores'
import { useNewChatDefaults } from './useNewChatDefaults'
import { useTextSize } from './useTextSize'
import { useRestore } from './useRestore'
import { useShellActions } from './useShellActions'
import { useShellDialogState } from './useShellDialogState'
import { useGitRepos } from './useGitRepos'
import { useWorktrees } from './useWorktrees'
import { useShellShortcuts } from './useShellShortcuts'
import { useSidebarModel } from './useSidebarModel'
import { useShellReminders } from '../reminders/useShellReminders'
import { usePrompts } from '../prompts/usePrompts'
import { useSplit } from './useSplit'
import { useUpdates } from '../updates/useUpdates'
import type { ChatShellProps } from './chat-shell-props'

export type { ChatShellProps }

/** The whole chat experience: sidebar, conversation with composer, and the right panel. */
export function ChatShell({ client, workspace, host, initialPane }: ChatShellProps) {
    const store = useSayaClient(client, workspace, draftBookFor(host))
    const state = useStoreState(store)
    const attention = useAttention(client, state.children)
    const { needsYou, asking } = attention
    const session = state.activeId ? state.sessions[state.activeId] : undefined
    const [root, setRoot] = useState<HTMLElement | null>(null)
    const local = useLocalStores(host)
    const { prefs } = local
    const text = useTextSize(local.settings, prefs.textSize)
    const [layout, dispatch] = useLayout(
        root,
        initialPane
            ? { panelOpen: true, pane: initialPane === 'launcher' ? null : initialPane }
            : undefined,
        text.scale
    )
    const dialogs = useShellDialogState()
    const { openLink, openSettings } = dialogs
    const ready = state.engine.state === 'ready'
    const folder = session?.cwd || state.workspace
    const own = hostFor(host, folder)
    const worktrees = useWorktrees(host)
    const shell = useShellActions(store, state, local, host, worktrees)
    const { startIn, startInWorktree, chooseFolder, titleOf, actions, recent, place } = shell
    const { model, known } = useSidebarModel(state, local, needsYou, worktrees.map, recent)
    const repos = useGitRepos(host, [...recent, ...model.groups.map(g => g.cwd)])

    const history = useSessionHistory(
        state.activeId,
        id => void store.openSession(id),
        useCallback(id => known.has(id), [known]),
        titleOf
    )
    const jobs = useJobsApi(store, state, session)
    const split = useSplit(store, state, titleOf)
    const finding = useFindTarget(split.open)
    const { openChats, searchText, saved } = useChatSearch(store, state, finding.findIn)
    useShellShortcuts({
        dispatch,
        host,
        jobs: jobs !== undefined,
        onSearch: dialogs.search,
        onNewChat: dialogs.newChat,
        onSettings: useCallback(() => openSettings(), [openSettings]),
        onSplit: split.toggle,
        onFind: finding.find,
        onTextSize: text.change,
    })
    useNewChatDefaults(store, prefs)

    useRestore({
        store,
        state,
        memory: local.memory,
        remembered: local.remembered,
        loaded: local.loaded,
        folders: host.chatFolders !== undefined,
        enabled: prefs.restoreLastChat,
    })
    useBackgroundAlerts({
        host,
        activeId: state.activeId,
        sessions: state.sessions,
        needsYou,
        asking,
        titleOf,
        alsoVisible: split.id,
        notifications: prefs.notifications,
    })
    useKeepAwake(
        host,
        openChats.some(c => c.turn.status !== 'idle'),
        prefs.keepAwake
    )
    useEffect(() => {
        if (workspace) local.memory.visit(workspace)
    }, [workspace, local.memory])
    useEffect(() => {
        if (folder) void host.requestWorkspace?.(folder)
    }, [host, folder])
    useEffect(() => host.onNotificationOpen?.(id => void store.openSession(id)), [host, store])
    const contexts = useContextSlots(host, layout.pane, dispatch)
    const review = useReview(layout.pane, dispatch)

    const resize = { layout, dispatch, scale: text.scale }

    const reminders = useShellReminders(host, store, known, local.settings, prefs)
    const prompts = usePrompts(host.prompts, store, root)
    const update = useUpdates({ host, store, state, needsYou, local, openLink, container: root })
    return (
        <ShellProviders
            root={root}
            scale={text.scale}
            saveTable={host.exportCsv}
            reminders={reminders.cards}
            prompts={prompts.value}
            settings={local.settings}
            onProviderSettings={
                hasProviderPage(client, host) ? () => openSettings('Providers') : undefined
            }
        >
            <div
                ref={setRoot}
                className="saya-root"
                data-theme={prefs.theme === 'system' ? undefined : prefs.theme}
                data-sidebar={layout.sidebarOpen ? 'open' : 'closed'}
                data-panel={layout.panelOpen ? 'open' : 'closed'}
                style={
                    {
                        '--saya-sidebar-w': `${layout.sidebarWidth}px`,
                        '--saya-panel-w': `${layout.panelWidth}px`,
                        '--saya-scale': text.scale,
                    } as React.CSSProperties
                }
            >
                <Sidebar
                    open={layout.sidebarOpen}
                    controls={
                        <NavControls
                            sidebarOpen={layout.sidebarOpen}
                            onToggleSidebar={() => dispatch({ type: 'toggle_sidebar' })}
                            history={history}
                        />
                    }
                    model={model}
                    list={state.list}
                    activeId={state.activeId}
                    recent={recent}
                    features={state.features}
                    engine={state.engine}
                    disabled={!ready}
                    banner={update.banner ?? host.banner}
                    searchSignal={dialogs.searchSignal}
                    searchText={searchText}
                    saved={saved}
                    newChatSignal={dialogs.newChatSignal}
                    shortcuts={{ search: KEYS.search, newChat: KEYS.newChat }}
                    onNewIn={startIn}
                    onNoFolder={place.onNone}
                    worktree={
                        host.worktrees
                            ? {
                                  isRepo: cwd => repos.has(cwd),
                                  onNew: cwd => void startInWorktree(cwd),
                              }
                            : undefined
                    }
                    actions={actions}
                    onRetry={() => void store.refreshList()}
                    onAbout={mode => dialogs.openAbout(mode, host.about !== undefined)}
                    onSkills={state.features.skills ? dialogs.openSkills : undefined}
                    onSettings={() => openSettings()}
                    reminders={reminders.entry}
                    onPrompts={prompts.open}
                    onOpenFolder={host.pickWorkspace ? () => void chooseFolder() : undefined}
                    resizer={<PaneResizer {...resize} pane="sidebar" />}
                />
                <main className="saya-main" aria-label="Chat">
                    <Header
                        title={titleOf(state.activeId)}
                        sessionId={state.activeId}
                        sidebarOpen={layout.sidebarOpen}
                        panelOpen={layout.panelOpen}
                        history={history}
                        context={contexts.slot(session, store, folder, true)}
                        prChip={<ShipChip ship={own.ship} folder={folder} prefs={prefs} />}
                        onToggleSidebar={() => dispatch({ type: 'toggle_sidebar' })}
                        onTogglePanel={() => dispatch({ type: 'toggle_panel' })}
                        onToggleSplit={split.toggle}
                        split={split.open}
                    />
                    <div className="saya-chats" data-split={split.open ? 'true' : undefined}>
                        <section className="saya-chat-pane" aria-label="Chat in view">
                            <Conversation
                                store={store}
                                state={state}
                                session={session}
                                folder={folder}
                                asks={asksFor(attention, state.activeId)}
                                host={host}
                                onOpenLink={openLink}
                                onShowActivity={() =>
                                    dispatch({ type: 'open_pane', pane: 'activity' })
                                }
                                onShowChange={own.git ? review.showChange : undefined}
                                titleOf={titleOf}
                                place={place}
                                insertion={review.insertion}
                                suggest={prefs.startSuggestions}
                                context={contexts.slot(session, store, folder, true)}
                                findSignal={finding.signalFor('first')}
                                onChooseFolder={
                                    host.pickWorkspace ? () => void chooseFolder() : undefined
                                }
                            />
                        </section>
                        {split.open && (
                            <SplitPane
                                store={store}
                                state={state}
                                split={split}
                                attention={attention}
                                host={host}
                                onOpenLink={openLink}
                                findSignal={finding.signalFor('second')}
                                contextFor={(view, actions) =>
                                    contexts.slot(view, actions, view.cwd, false)
                                }
                            />
                        )}
                    </div>
                </main>
                <ShortcutsHelp />
                <RightPanel
                    open={layout.panelOpen}
                    pane={layout.pane}
                    session={session}
                    host={own}
                    jobs={jobs}
                    folder={folder}
                    fileRequest={contexts.fileRequest}
                    changeRequest={review.changeRequest}
                    onComment={review.addComment}
                    onOpenPane={pane => dispatch({ type: 'open_pane', pane })}
                    onLauncher={() => dispatch({ type: 'launcher' })}
                    onExpand={() => dispatch({ type: 'expand_panel' })}
                    onHide={() => dispatch({ type: 'toggle_panel' })}
                    resizer={<PaneResizer {...resize} pane="panel" />}
                />
                {update.dialog}
                <ShellDialogs
                    store={store}
                    session={session}
                    state={state}
                    host={host}
                    folder={folder}
                    root={root}
                    prefs={prefs}
                    onPrefs={patch => local.settings.update(patch)}
                    settingsOpen={dialogs.settingsOpen}
                    settingsSection={dialogs.settingsSection}
                    onCloseSettings={dialogs.closeSettings}
                    skillsOpen={dialogs.skillsOpen}
                    onCloseSkills={dialogs.closeSkills}
                    about={dialogs.about}
                    onCloseAbout={() => dialogs.setAbout(null)}
                    link={dialogs.link}
                    onCloseLink={dialogs.closeLink}
                    needsYou={needsYou.size}
                    onNewChat={dialogs.newChat}
                />
                {reminders.view}
                {prompts.view}
                {shell.printView}
            </div>
        </ShellProviders>
    )
}
