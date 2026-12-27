import { againOf, type Again, type UserItem } from '../state/sent-parts'
import { Check } from 'lucide-react'
import { memo, useContext, type ComponentProps } from 'react'
import { DocumentsContext } from '../composer/documents-context'
import { MessageDocuments } from './MessageDocuments'
import type { ToolCallView, TranscriptItem } from '../state/types'
import { AgentMessage } from './AgentMessage'
import { ThoughtBlock } from './ThoughtBlock'
import { MessageActions } from './MessageActions'
import type { MessageOps } from './message-ops'
import { NoticeCard } from './NoticeCard'
import { ToolCallCard } from './ToolCallCard'
import { ReminderCard } from '../reminders/ReminderCard'

type Props = {
    item: TranscriptItem
    tool: ToolCallView | undefined
    settled: boolean
    /** How long a thinking block took, when it is over. */
    thoughtMs?: number
    onOpenLink: (url: string) => void
    onDismiss: (id: string) => void
    onShowActivity?: () => void
    onShowChange?: (path: string) => void
    /** Your message back into the composer; given only while the chat is idle. */
    onEdit?: (text: string, again?: Again) => void
    /** Resend the prompt before the last reply; given only while the chat is idle. */
    onRetry?: (prompt: string, again?: Again) => void
    /** The message the last reply answered, on that reply's row only. */
    retryOf?: UserItem
    /** Rewind and fork, given only while the chat is idle. */
    ops?: MessageOps
    /** On the failed turn's error only. */
    onRetryFailed?: () => void
    /** On a paused turn's notice, while it is the last thing in the chat. */
    onContinue?: () => void
    /** The turn before this message of yours: where "Rewind to here" goes back to. */
    rewindTarget?: string
}

/** One transcript entry. Finished rows are memoized: only the streaming one re-renders. */
export const TranscriptRow = memo(function TranscriptRow({
    item,
    tool,
    settled,
    thoughtMs,
    onOpenLink,
    onDismiss,
    onShowActivity,
    onShowChange,
    onEdit,
    onRetry,
    retryOf,
    ops,
    rewindTarget,
    onRetryFailed,
    onContinue,
}: Props) {
    const kept = useContext(DocumentsContext)
    const sent = (of: UserItem) =>
        againOf(of, of.origin === 'engine' && of.messageId ? kept?.lost(of.messageId) : undefined)
    /** Hands a message on with what it was sent with, when that was more than its text. */
    const hand = (to: (text: string, again?: Again) => void, of: UserItem) => {
        const again = sent(of)
        if (again) to(of.text, again)
        else to(of.text)
    }
    switch (item.kind) {
        case 'user':
            return (
                <div className="saya-row saya-row-user">
                    <div className="saya-user-bubble">
                        <span className="saya-sr-only">You: </span>
                        <p className="saya-user-text">{item.text}</p>
                    </div>
                    <MessageDocuments item={item} />
                    {item.images && item.images.length > 0 && (
                        <p className="saya-user-images">{`Attached: ${item.images.join(', ')}`}</p>
                    )}
                    <MessageActions
                        own
                        text={item.text}
                        onEdit={onEdit && (() => hand(onEdit, item))}
                        onRewind={
                            ops?.rewind && rewindTarget
                                ? () =>
                                      ops.rewind?.({
                                          target: rewindTarget,
                                          text: item.text,
                                          again: sent(item),
                                      })
                                : undefined
                        }
                        onFork={forkOf(ops, item.messageId)}
                        align="end"
                    />
                </div>
            )
        case 'agent':
            return (
                <AgentMessage
                    text={item.text}
                    onOpenLink={onOpenLink}
                    onRetry={onRetry && retryOf ? () => hand(onRetry, retryOf) : undefined}
                    onFork={forkOf(ops, item.messageId)}
                />
            )
        case 'thought':
            return <ThoughtBlock text={item.text} ms={thoughtMs} />
        case 'tool':
            return tool ? (
                <div className="saya-row saya-row-tool">
                    <ToolRow
                        tool={tool}
                        settled={settled}
                        onShowInPanel={onShowActivity}
                        onShowChange={onShowChange}
                    />
                </div>
            ) : null
        case 'action':
            return (
                <div className="saya-row saya-row-user">
                    <p className="saya-user-action">
                        <span className="saya-sr-only">You: </span>
                        <Check size={14} aria-hidden="true" />
                        {item.text}
                    </p>
                </div>
            )
        case 'notice':
            return (
                <div className="saya-row">
                    <NoticeCard
                        level={item.level}
                        text={item.text}
                        onDismiss={() => onDismiss(item.id)}
                        onRetry={item.level === 'error' ? onRetryFailed : undefined}
                        reason={item.reason}
                        onContinue={item.resume || item.limit ? onContinue : undefined}
                        limit={item.limit}
                    />
                </div>
            )
    }
})

const forkOf = (ops: MessageOps | undefined, messageId: string | undefined) =>
    ops?.fork && messageId ? () => ops.fork?.(messageId) : undefined

/** A tool call: the model's reminders have a card of their own. */
function ToolRow(props: ComponentProps<typeof ToolCallCard>) {
    const row = <ToolCallCard {...props} />
    return props.tool.title === 'reminder' ? (
        <ReminderCard tool={props.tool} otherwise={row} />
    ) : (
        row
    )
}
