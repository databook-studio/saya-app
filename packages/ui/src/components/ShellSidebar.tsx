import type { Dispatch, ReactNode } from 'react'
import { KEYS, NavControls, type LayoutAction, type LayoutState } from '../frame'
import { Sidebar } from '../sidebar'
import { useListedChats } from './useListedChats'
import type { SayaStore } from '../state/store'
import type { StoreState } from '../state/types'
import type { ChatHost } from './types'
import type { useChatSearch } from './useChatSearch'
import type { useGitRepos } from './useGitRepos'
import type { LocalStores } from './useLocalStores'
import type { useShellActions } from './useShellActions'
import type { useShellDialogState } from './useShellDialogState'
import type { useShellExtras } from './useShellExtras'
import type { useSidebarModel } from './useSidebarModel'

type Props = {
    layout: LayoutState
    dispatch: Dispatch<LayoutAction>
    history: React.ComponentProps<typeof NavControls>['history']
    state: StoreState
    store: SayaStore
    host: ChatHost
    local: LocalStores
    shell: ReturnType<typeof useShellActions>
    model: ReturnType<typeof useSidebarModel>['model']
    dialogs: ReturnType<typeof useShellDialogState>
    searchText: ReturnType<typeof useChatSearch>['searchText']
    saved: ReturnType<typeof useChatSearch>['saved']
    repos: ReturnType<typeof useGitRepos>
    extras: ReturnType<typeof useShellExtras>
    banner: React.ComponentProps<typeof Sidebar>['banner']
    resizer: ReactNode
}

/** The chat list with its navigation, wired to what the shell can do. */
export function ShellSidebar(props: Props) {
    const { layout, dispatch, state, store, host, shell, dialogs, repos, extras } = props
    const { startIn, startInWorktree, chooseFolder, actions, recent, place } = shell
    const older = useListedChats(store, state, props.local)
    return (
        <Sidebar
            open={layout.sidebarOpen}
            controls={
                <NavControls
                    sidebarOpen={layout.sidebarOpen}
                    onToggleSidebar={() => dispatch({ type: 'toggle_sidebar' })}
                    history={props.history}
                />
            }
            model={props.model}
            list={state.list}
            activeId={state.activeId}
            recent={recent}
            features={state.features}
            engine={state.engine}
            disabled={state.engine.state !== 'ready'}
            banner={props.banner}
            searchSignal={dialogs.searchSignal}
            searchText={props.searchText}
            saved={props.saved}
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
            older={older}
            onAbout={mode => dialogs.openAbout(mode, host.about !== undefined)}
            onSkills={state.features.skills ? dialogs.openSkills : undefined}
            onSettings={() => dialogs.openSettings()}
            reminders={extras.reminders.entry}
            onPrompts={extras.prompts.open}
            about={host.about}
            onOpenFolder={host.pickWorkspace ? () => void chooseFolder() : undefined}
            resizer={props.resizer}
        />
    )
}
