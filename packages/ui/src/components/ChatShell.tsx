import { useCallback, useState } from 'react'
import { PaneResizer, useLayout, useSessionHistory } from '../frame'
import { RightPanel } from '../panel'
import { draftBookFor } from '../state/draft-book'
import { useSayaClient, useStoreState } from '../state/hooks'
import { hasProviderPage } from './provider-page'
import { ChatMain } from './ChatMain'
import { ShellDialogs } from './ShellDialogs'
import { ShellProviders } from './ShellProviders'
import { ShellSidebar } from './ShellSidebar'
import { useShellUpkeep } from './useShellUpkeep'
import { ShortcutsHelp } from './ShortcutsHelp'
import { hostFor } from './plain-folder'
import { useAttention } from './useAttention'
import { useChatSearch } from './useChatSearch'
import { useJobsApi } from './useJobsApi'
import { useContextSlots } from './useContextSlots'
import { useFindTarget } from './useFindTarget'
import { useReview } from './useReview'
import { useLocalStores } from './useLocalStores'
import { useTextSize } from './useTextSize'
import { useShellActions } from './useShellActions'
import { useShellDialogState } from './useShellDialogState'
import { useGitRepos } from './useGitRepos'
import { useWorktrees } from './useWorktrees'
import { useShellShortcuts } from './useShellShortcuts'
import { useSidebarModel } from './useSidebarModel'
import { useProviderMissing } from './useProviderMissing'
import { useShellExtras } from './useShellExtras'
import { useSplit } from './useSplit'
import { useUpdates } from '../updates/useUpdates'
import type { ChatShellProps } from './chat-shell-props'

export type { ChatShellProps }

/** The whole chat experience: sidebar, conversation with composer, and the right panel. */
export function ChatShell({ client, workspace, host, initialPane, service }: ChatShellProps) {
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
    const providerMissing = useProviderMissing(
        client,
        host,
        state.engine.state === 'ready',
        dialogs.settingsOpen
    )
    const folder = session?.cwd || state.workspace
    const own = hostFor(host, folder)
    const worktrees = useWorktrees(host)
    const shell = useShellActions(store, state, local, host, worktrees)
    const { titleOf, recent } = shell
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
    const hidden = useCallback((id: string) => local.metaMap[id]?.deleted === true, [local.metaMap])
    const { openChats, searchText, saved } = useChatSearch(store, state, finding.findIn, hidden)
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
    useShellUpkeep({
        store,
        state,
        local,
        host,
        workspace,
        folder,
        service,
        needsYou,
        asking,
        titleOf,
        alsoVisible: split.id,
        openChats,
    })
    const contexts = useContextSlots(host, layout.pane, dispatch)
    const review = useReview(layout.pane, dispatch)

    const resize = { layout, dispatch, scale: text.scale }

    const extras = useShellExtras(host, store, state, known, local, root)
    const update = useUpdates({ host, store, state, needsYou, local, openLink, container: root })
    return (
        <ShellProviders
            root={root}
            scale={text.scale}
            host={host}
            extras={extras}
            settings={local.settings}
            providerMissing={providerMissing}
            onMcpSettings={() => openSettings('MCP servers')}
            onSpending={state.features.spending ? dialogs.openSpending : undefined}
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
                <ShellSidebar
                    {...{ layout, dispatch, history, state, store, host, local, shell, model }}
                    {...{ dialogs, searchText, saved, repos, extras }}
                    banner={update.banner ?? host.banner}
                    resizer={<PaneResizer {...resize} pane="sidebar" />}
                />
                <ChatMain
                    {...{ store, state, session, folder, own, prefs, attention, host }}
                    {...{ layout, dispatch, history, shell, contexts, review, finding, split }}
                    onOpenLink={openLink}
                />
                <ShortcutsHelp />
                <RightPanel
                    open={layout.panelOpen}
                    pane={layout.pane}
                    session={session}
                    host={own}
                    saveFiles={shell.place.files?.onSave}
                    jobs={jobs}
                    folder={folder}
                    fileRequest={contexts.fileRequest}
                    filesPutBack={state.filesPutBack}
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
                    spendingTarget={dialogs.spendingTarget}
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
                {extras.view}
                {shell.views}
            </div>
        </ShellProviders>
    )
}
