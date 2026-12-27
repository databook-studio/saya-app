import type { Dispatch } from 'react'
import { Header, type LayoutAction, type LayoutState } from '../frame'
import { ShipChip } from '../ship'
import { isChatFolder } from '../utils/format'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'
import { Conversation } from './Conversation'
import { SplitPane } from './SplitPane'
import type { ChatHost } from './types'
import { asksFor, type Attention } from './useAttention'
import type { useContextSlots } from './useContextSlots'
import type { useFindTarget } from './useFindTarget'
import type { LocalStores } from './useLocalStores'
import type { useReview } from './useReview'
import type { useShellActions } from './useShellActions'
import type { useSplit } from './useSplit'

type Props = {
    store: SayaStore
    state: StoreState
    session: SessionView | undefined
    folder: string
    /** The host as it is for `folder`. */
    own: ChatHost
    host: ChatHost
    prefs: LocalStores['prefs']
    attention: Attention
    layout: LayoutState
    dispatch: Dispatch<LayoutAction>
    history: React.ComponentProps<typeof Header>['history']
    shell: ReturnType<typeof useShellActions>
    contexts: ReturnType<typeof useContextSlots>
    review: ReturnType<typeof useReview>
    finding: ReturnType<typeof useFindTarget>
    split: ReturnType<typeof useSplit>
    onOpenLink: (url: string) => void
}

/** The column of chats: the header, the chat in view and, when split, a second one. */
export function ChatMain(props: Props) {
    const { store, state, session, folder, own, host, prefs, attention } = props
    const { layout, dispatch, shell, contexts, review, finding, split, onOpenLink } = props
    const { titleOf, place, chooseFolder } = shell
    return (
        <main className="saya-main" aria-label="Chat">
            <Header
                title={titleOf(state.activeId)}
                sessionId={state.activeId}
                sidebarOpen={layout.sidebarOpen}
                panelOpen={layout.panelOpen}
                history={props.history}
                context={contexts.slot(session, store, folder, true)}
                prChip={<ShipChip ship={own.ship} folder={folder} prefs={prefs} />}
                onToggleSidebar={() => dispatch({ type: 'toggle_sidebar' })}
                onTogglePanel={() => dispatch({ type: 'toggle_panel' })}
                onToggleSplit={split.toggle}
                split={split.open}
                onSaveFiles={
                    place.files && session && isChatFolder(session.cwd)
                        ? () => place.files?.onSave(session.cwd)
                        : undefined
                }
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
                        onOpenLink={onOpenLink}
                        onShowActivity={() => dispatch({ type: 'open_pane', pane: 'activity' })}
                        onShowChange={own.git ? review.showChange : undefined}
                        onShowFile={contexts.showFile}
                        titleOf={titleOf}
                        place={place}
                        insertion={review.insertion}
                        suggest={prefs.startSuggestions}
                        context={contexts.slot(session, store, folder, true)}
                        findSignal={finding.signalFor('first')}
                        onChooseFolder={host.pickWorkspace ? () => void chooseFolder() : undefined}
                    />
                </section>
                {split.open && (
                    <SplitPane
                        store={store}
                        state={state}
                        split={split}
                        attention={attention}
                        host={host}
                        onOpenLink={onOpenLink}
                        findSignal={finding.signalFor('second')}
                        contextFor={(view, actions) =>
                            contexts.slot(view, actions, view.cwd, false)
                        }
                    />
                )}
            </div>
        </main>
    )
}
