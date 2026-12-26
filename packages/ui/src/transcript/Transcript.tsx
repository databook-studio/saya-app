import type { Again } from '../state/sent-parts'
import type { FindSignal } from './FindBar'
import { ArrowDown, Loader2 } from 'lucide-react'
import { useRef, useState, type ReactNode } from 'react'
import type { SessionView } from '../state/types'
import { TranscriptChat } from '../reminders/ReminderCard'
import { baseName, isChatFolder } from '../utils/format'
import { Find } from './FindBar'
import type { MessageOps } from './message-ops'
import { OpeningNote, OpenFailed } from './OpeningNote'
import { PlanCard } from './PlanCard'
import { RowList } from './RowList'
import { useStickToBottom } from './useStickToBottom'

type Props = {
    session: SessionView | undefined
    folder?: string
    /** Shown instead of the usual opening words while there is nothing in the chat. */
    intro?: ReactNode
    /** Things to start with, under the usual opening words. */
    suggestions?: ReactNode
    onOpenLink: (url: string) => void
    onShowActivity?: () => void
    /** Opens a file in the Changes pane. Absent: nothing links to it. */
    onShowChange?: (path: string) => void
    /** Opens a file (relative to the folder) in the Files pane. */
    onShowFile?: ((path: string) => void) | undefined
    /** Edit and resend: your message goes back to the composer. Absent: no such button. */
    onEdit?: (text: string, again?: Again) => void
    /** Retry: resend the prompt before the last reply. Absent: no such button. */
    onRetry?: (prompt: string, again?: Again) => void
    /** Rewind and fork on named messages. Absent: no such buttons. */
    history?: MessageOps
    /** Sends the failed turn's message again. */
    onRetryFailed?: () => void
    /** A new chat is being created. */
    opening?: boolean
    /** Tries again to open a chat that failed to load. */
    onReload?: () => void
    /** Rendered after the last row: the approval card. */
    children?: ReactNode
    /** A question or an approval is waiting for the person: nothing is being worked on. */
    waiting?: boolean
    /** Changes when the tail changes, so the view follows it while the user is at the end. */
    tailKey?: unknown
    /** Changes each time the user asks to find in this conversation. */
    findSignal?: FindSignal
}

/** Names the latest message sent from here (replayed history is not one). */
function lastSent(session: SessionView | undefined): string | undefined {
    const items = session?.items ?? []
    for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i]!
        if (item.kind === 'user' && item.origin === 'local')
            return `${session!.sessionId}:${item.id}`
    }
    return undefined
}

/** The conversation: a labelled log region that follows new content only while at the end. */
export function Transcript({
    session,
    folder,
    intro,
    suggestions,
    onOpenLink,
    onShowActivity,
    onShowChange,
    onShowFile,
    onEdit,
    onRetry,
    history,
    children,
    tailKey,
    opening = false,
    onReload,
    onRetryFailed,
    findSignal,
    waiting = false,
}: Props) {
    const ref = useRef<HTMLDivElement>(null)
    const [dismissed, setDismissed] = useState<ReadonlySet<string>>(new Set())
    const items = session?.items
    const settled = session?.turn.status === 'idle'
    const running = session !== undefined && !settled
    const loading = opening || session?.load?.status === 'loading'
    const failed = session?.load?.status === 'failed' ? session.load.message : undefined
    const plan = session?.plan ?? []
    const dismiss = (id: string) => setDismissed(all => new Set(all).add(id))
    const { atBottom, onScroll, jump } = useStickToBottom(
        ref,
        [items, tailKey, plan, running],
        lastSent(session)
    )
    return (
        <div className="saya-transcript-wrap">
            <div
                ref={ref}
                className="saya-transcript"
                role="log"
                aria-label="Conversation"
                aria-live="polite"
                aria-relevant="additions"
                onScroll={onScroll}
            >
                <div className="saya-transcript-inner">
                    {(!items || items.length === 0) &&
                        !loading &&
                        failed === undefined &&
                        (intro ?? <Hero folder={folder}>{suggestions}</Hero>)}
                    {session && (
                        <TranscriptChat.Provider value={session}>
                            <RowList
                                session={session}
                                dismissed={dismissed}
                                onDismiss={dismiss}
                                onOpenLink={onOpenLink}
                                onShowActivity={onShowActivity}
                                folder={folder}
                                onShowChange={onShowChange}
                                onShowFile={onShowFile}
                                onEdit={onEdit}
                                onRetry={onRetry}
                                onRetryFailed={onRetryFailed}
                                ops={history}
                            />
                        </TranscriptChat.Provider>
                    )}
                    <PlanCard entries={plan} running={running} />
                    {loading && <OpeningNote />}
                    {failed !== undefined && (
                        <OpenFailed reason={failed} onRetry={() => onReload?.()} />
                    )}
                    {children}
                    {running && (
                        <p className="saya-working" role="status">
                            {!waiting && (
                                <Loader2 size={14} aria-hidden="true" className="saya-spin" />
                            )}
                            {waiting
                                ? 'Waiting for you'
                                : session.turn.status === 'cancelling'
                                  ? 'Stopping'
                                  : 'Working'}
                            {session.retry && <span className="saya-retry">{session.retry}</span>}
                        </p>
                    )}
                </div>
            </div>
            <Find container={ref} signal={findSignal} />
            {!atBottom && (
                <button type="button" className="saya-btn saya-jump" onClick={jump}>
                    <ArrowDown size={14} aria-hidden="true" />
                    Jump to latest
                </button>
            )}
        </div>
    )
}

/** The opening words of an empty chat. */
function Hero({ folder, children }: { folder: string | undefined; children?: ReactNode }) {
    return (
        <div className="saya-hero">
            <h2>What should we work on?</h2>
            <p>SAYA helps with code and with everyday work.</p>
            <p>
                {folder && isChatFolder(folder)
                    ? 'Ask a question or give SAYA a task. Files stay in this chat until you save them to a folder.'
                    : folder
                      ? `Ask a question or give SAYA a task in ${baseName(folder)}.`
                      : 'Ask a question or give SAYA a task to begin.'}
            </p>
            {children}
        </div>
    )
}
