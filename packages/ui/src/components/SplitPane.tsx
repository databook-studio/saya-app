import type { FindSignal } from '../transcript/FindBar'
import { X } from 'lucide-react'
import { IconButton } from '../primitives'
import type { ContextSlot } from '../composer/ComposerFooter'
import { actionsFor, type ChatActions } from '../state/chat-actions'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'
import { Conversation } from './Conversation'
import type { ChatHost } from './types'
import { asksFor, type Attention } from './useAttention'
import type { Split } from './useSplit'

type Props = {
    store: SayaStore
    state: StoreState
    split: Split
    attention: Attention
    host: ChatHost
    onOpenLink: (url: string) => void
    /** Builds a chat's context popover; the second column's own ring uses it. */
    contextFor: (view: SessionView, actions: ChatActions) => ContextSlot
    /** A request to find in this column. */
    findSignal: FindSignal
}

/** The second column: a picker, a close button, and a full chat with its own composer. */
export function SplitPane({
    store,
    state,
    split,
    attention,
    host,
    onOpenLink,
    contextFor,
    findSignal,
}: Props) {
    const session = split.id ? state.sessions[split.id] : undefined
    const actions = split.id ? actionsFor(store, split.id) : undefined
    return (
        <section className="saya-chat-pane saya-chat-second" aria-label="Second chat">
            <div className="saya-split-bar">
                <select
                    className="saya-split-picker"
                    aria-label="Second chat"
                    value={split.id ?? ''}
                    onChange={event => split.choose(event.target.value)}
                >
                    <option value="" disabled>
                        Choose a chat
                    </option>
                    {split.options.map(option => (
                        <option key={option.id} value={option.id}>
                            {option.title}
                        </option>
                    ))}
                </select>
                <IconButton label="Close split view" icon={X} onClick={split.close} />
            </div>
            {session && split.id ? (
                <Conversation
                    store={store}
                    actions={actions}
                    state={state}
                    session={session}
                    folder={session.cwd}
                    asks={asksFor(attention, split.id)}
                    host={host}
                    onOpenLink={onOpenLink}
                    onShowActivity={() => undefined}
                    context={actions && contextFor(session, actions)}
                    findSignal={findSignal}
                    onChooseFolder={undefined}
                />
            ) : (
                <p className="saya-empty">
                    {split.options.length > 0
                        ? 'Choose a chat to show beside this one.'
                        : 'There is no other chat to show yet.'}
                </p>
            )}
        </section>
    )
}
