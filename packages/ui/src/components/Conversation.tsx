import { GO_AHEAD } from '../transcript/PlanApprovalCard'
import type { FindSignal } from '../transcript/FindBar'
import type { SpendingNotice } from '@saya/acp-client'
import { useCallback } from 'react'
import type { ChatActions } from '../state/chat-actions'
import type { SayaStore } from '../state/store'
import type { SessionView, StoreState } from '../state/types'
import { baseName } from '../utils/format'
import { TeamSection } from '../team'
import { Transcript } from '../transcript/Transcript'
import type { ContextSlot } from '../composer/ComposerFooter'
import type { Place } from '../composer/PlaceControls'
import { ComposerArea } from './ComposerArea'
import { ForgetContext } from '../transcript/forget-context'
import { useFolderCommands } from './useFolderCommands'
import { useForgetRemembered } from './useForgetRemembered'
import { useRefill } from './useRefill'
import { useMessageOps } from './useMessageOps'
import type { Insertion } from './useReview'
import type { ChatHost } from './types'
import { McpStartNotice } from './McpStartNotice'
import { EngineStatus } from './EngineStatus'
import { HelperNote } from './HelperNote'
import { hostFor } from './plain-folder'
import { WorkspaceNotice } from './WorkspaceNotice'
import { StartScreen } from './StartScreen'
import { StartChoices } from './StartChoices'
import { Asks } from './Asks'
import { SpendingNotes } from '../spending/SpendingNotes'
import { StartSuggestions } from '../start/StartSuggestions'
import type { SessionAsks } from './useAttention'

type Props = {
    store: SayaStore
    /** The composer's actions when it belongs to a chat other than the one in view. */
    actions?: ChatActions
    state: StoreState
    session: SessionView | undefined
    folder: string
    /** What waits on the person in this chat: a question or an approval, and how many more. */
    asks: SessionAsks
    host?: ChatHost
    onOpenLink: (url: string) => void
    onShowActivity: () => void
    /** Opens a file in the Changes pane. Absent where the chat has no such pane. */
    onShowChange?: ((path: string) => void) | undefined
    /** Opens a file (relative to the folder) in the Files pane, where the chat has one. */
    onShowFile?: ((path: string) => void) | undefined
    /** Text to add to this chat's composer (a comment from the Changes pane). */
    insertion?: Insertion | undefined
    /** Wraps the composer's ring with this chat's context popover. */
    context?: ContextSlot
    /** Present when the host can choose a folder. */
    onChooseFolder: (() => void) | undefined
    /** A chat's name as the sidebar shows it; used to title a fork. */
    titleOf?: (id: string | undefined) => string
    /** What the bar under the composer can do about folders and worktrees. */
    place?: Place | undefined
    /** A request to find in this chat's transcript; 0 or absent when there is none. */
    findSignal?: FindSignal
    /** Offers things to start with on an empty chat. */
    suggest?: boolean | undefined
}

const NO_NOTES: readonly SpendingNotice[] = []

/** Under the title row: engine status, a failed-action notice, the transcript and the composer. */
export function Conversation({
    store,
    actions,
    state,
    session,
    folder,
    asks,
    host: given,
    onOpenLink,
    onShowActivity,
    onShowChange,
    onShowFile,
    insertion,
    context,
    onChooseFolder,
    titleOf,
    place,
    findSignal,
    suggest,
}: Props) {
    const host = given && hostFor(given, folder)
    const sender = actions ?? store
    const { fill, onFill, onEdit, onRetry } = useRefill(sender, session?.sessionId)
    // An engine that marks what commands need also carries an approved plan out itself.
    // Without the mark (0.5.11) the person has to say so, and the words are put ready.
    const carries = session?.commands?.some(c => c.needs) === true
    const onApproved = useCallback(() => {
        if (carries && session) return store.dispatch(session.sessionId, { type: 'plan_approved' })
        onFill(GO_AHEAD, true)
    }, [carries, session, store, onFill])
    // A helper's record, known from its load or from the engine's announcement before it.
    const readOnly =
        session?.readOnly ??
        (session && state.children[session.sessionId]
            ? { parentSessionId: state.children[session.sessionId]?.parentId }
            : undefined)
    const { ops, dialog } = useMessageOps({
        sender,
        session,
        features: state.features,
        titleOf,
        fill: onEdit,
        onDone: note => store.showNote(note),
    })
    const forget = useForgetRemembered(
        store,
        state.features.memory && !readOnly ? session?.sessionId : undefined
    )
    const folderCommands = useFolderCommands(
        store,
        session ? '' : folder,
        state.engine.state === 'ready'
    )
    // With no folder the message box works at once, where the shell can give a chat one.
    const starting = !folder && !session
    if (starting && !state.chatsRoot) {
        return (
            <>
                <EngineStatus status={state.engine} onRetry={() => void store.retry()} />
                <StartScreen onChooseFolder={onChooseFolder} />
            </>
        )
    }
    const gone = session && state.gone?.[session.cwd]
    const suggestions = suggest && !readOnly && state.engine.state === 'ready' && (
        <StartSuggestions
            store={actions ?? store}
            session={session}
            host={given}
            folder={session?.cwd ?? folder ?? ''}
            documents={state.features.documents !== undefined}
            fill={onFill}
        />
    )
    return (
        <>
            <EngineStatus status={state.engine} onRetry={() => void store.retry()} />
            {state.note && (
                <p className="saya-banner" role="status" aria-label="Files" data-level="info">
                    {state.note}
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="ghost"
                        onClick={() => store.showNote(undefined)}
                    >
                        Dismiss
                    </button>
                </p>
            )}
            <McpStartNotice
                session={session}
                onReopen={
                    session && !readOnly && state.features.close && state.features.load
                        ? () => void store.openAgain(session.sessionId)
                        : undefined
                }
            />
            {gone && (
                <p className="saya-banner" role="status" data-level="warning">
                    This chat’s files are gone, so it can only be read. Start a new chat to carry
                    on.
                </p>
            )}
            {state.notice && (
                <p className="saya-banner" role="alert" data-level="error">
                    {state.notice}
                    {state.openFailed && !session && (
                        <button
                            type="button"
                            className="saya-btn"
                            onClick={() => store.outbox.send('')}
                        >
                            Try again
                        </button>
                    )}
                    <button
                        type="button"
                        className="saya-btn"
                        data-variant="ghost"
                        onClick={() => store.dismissNotice()}
                    >
                        Dismiss
                    </button>
                </p>
            )}
            {!session && state.worktreeFor && (
                <p className="saya-banner" data-level="info">
                    This chat will work in its own worktree of {baseName(state.worktreeFor)}, made
                    when you send the first message.
                </p>
            )}
            <TeamSection store={store} state={state} session={session} />
            <ForgetContext.Provider value={forget}>
                <Transcript
                    session={session}
                    folder={folder}
                    suggestions={suggestions}
                    intro={
                        starting ? (
                            <StartChoices
                                recent={place?.recent ?? []}
                                onFolder={path => place?.onFolder(path)}
                                onChoose={onChooseFolder}
                            >
                                {suggestions}
                            </StartChoices>
                        ) : gone ? (
                            false
                        ) : undefined
                    }
                    findSignal={findSignal}
                    onOpenLink={onOpenLink}
                    onShowActivity={onShowActivity}
                    onShowChange={onShowChange}
                    onShowFile={onShowFile}
                    onEdit={onEdit}
                    onRetry={onRetry}
                    opening={state.opening && !session}
                    onRetryFailed={
                        session?.failedPrompt &&
                        !session.failedPrompt.hopeless &&
                        session.turn.status === 'idle' &&
                        !readOnly
                            ? () => store.outbox.retryFailed(session.sessionId)
                            : undefined
                    }
                    onReload={session && (() => void store.reload(session.sessionId))}
                    history={ops}
                    waiting={Boolean(asks.question ?? asks.approval)}
                    tailKey={asks.question ? `q${asks.question.id}` : asks.approval?.id}
                >
                    <Asks
                        asks={asks}
                        folder={folder}
                        onOpenLink={onOpenLink}
                        session={session}
                        plan={{ carries, onApproved }}
                    />
                </Transcript>
            </ForgetContext.Provider>
            {dialog}
            {readOnly ? (
                <HelperNote
                    parentId={readOnly.parentSessionId}
                    end={state.children[session!.sessionId] ?? session?.readOnly?.helper}
                    onOpenParent={id => void store.openSession(id)}
                />
            ) : gone && session.turn.status === 'idle' ? null : (
                <>
                    <WorkspaceNotice workspace={session?.workspace} />
                    {session && state.features.spending && (
                        <SpendingNotes
                            key={session.sessionId}
                            notes={state.spending?.[session.sessionId] ?? NO_NOTES}
                            onDismiss={key => store.dismissSpending(session.sessionId, key)}
                        />
                    )}
                    <ComposerArea
                        folderCommands={folderCommands}
                        store={actions ?? store}
                        session={session}
                        state={state}
                        host={host}
                        fill={fill}
                        context={context}
                        insertion={insertion}
                        place={place}
                    />
                </>
            )}
        </>
    )
}
