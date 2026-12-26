import type { Again, UserItem } from '../state/sent-parts'
import type { ToolCallView } from '../state/types'
import { Fragment, useMemo } from 'react'
import type { SessionView, TranscriptItem } from '../state/types'
import { turnChanges } from '../state/turn-changes'
import type { MessageOps } from './message-ops'
import { groupRows } from './rows'
import { ToolGroup } from './ToolGroup'
import { TranscriptRow } from './TranscriptRow'
import { TurnChanges } from './TurnChanges'
import { TurnFooter } from './TurnFooter'

type Props = {
    session: SessionView
    dismissed: ReadonlySet<string>
    onDismiss: (id: string) => void
    onOpenLink: (url: string) => void
    onShowActivity?: () => void
    folder?: string
    /** Opens a file in the Changes pane (from the diff cut-off and the turn's change card). */
    onShowChange?: (path: string) => void
    /** Opens a file (relative to the folder) in the Files pane. */
    onShowFile?: ((path: string) => void) | undefined
    onEdit?: (text: string, again?: Again) => void
    onRetry?: (prompt: string, again?: Again) => void
    /** Sends the failed turn's message again; offered on the error that ends the chat. */
    onRetryFailed?: () => void
    /** Rewind and fork; offered only while the chat is idle. */
    ops?: MessageOps
}

/** The conversation's rows: consecutive reads folded into one line, a footer after each turn. */
export function RowList({
    session,
    dismissed,
    onDismiss,
    onOpenLink,
    onShowActivity,
    folder,
    onShowChange,
    onShowFile,
    onEdit,
    onRetry,
    onRetryFailed,
    ops,
}: Props) {
    const { items, tools, turnLog } = session
    const settled = session.turn.status === 'idle'
    const rows = useMemo(
        () =>
            groupRows(
                items.filter(item => !dismissed.has(item.id)),
                tools
            ),
        [items, tools, dismissed]
    )
    const turns = turnLog?.turns ?? []
    const retry = settled ? lastReply(items) : undefined
    const targets = settled && ops?.rewind ? rewindTargets(items, ops.beforeFirst) : undefined
    return rows.map(row => {
        const footer = turns.find(t => row.ids.includes(t.afterId))
        return (
            <Fragment key={row.key}>
                <Dropped tools={row.type === 'group' ? row.tools : row.tool ? [row.tool] : []} />
                {row.type === 'group' ? (
                    <div className="saya-row saya-row-tool">
                        <ToolGroup
                            kind={row.kind}
                            tools={row.tools}
                            settled={settled}
                            onShowInPanel={onShowActivity}
                        />
                    </div>
                ) : (
                    <TranscriptRow
                        item={row.item}
                        tool={row.tool}
                        settled={settled}
                        thoughtMs={thoughtMs(session, row.item.id)}
                        onOpenLink={onOpenLink}
                        onDismiss={onDismiss}
                        onShowActivity={onShowActivity}
                        onShowChange={onShowChange}
                        onEdit={settled ? onEdit : undefined}
                        onRetry={settled ? onRetry : undefined}
                        retryOf={row.item.id === retry?.id ? retry.prompt : undefined}
                        ops={settled ? ops : undefined}
                        rewindTarget={targets?.get(row.item.id)}
                        onRetryFailed={row.item.id === items.at(-1)?.id ? onRetryFailed : undefined}
                        onContinue={
                            settled && onRetry && row.item.id === items.at(-1)?.id
                                ? () => onRetry('Continue')
                                : undefined
                        }
                    />
                )}
                {footer && (
                    <TurnChanges
                        files={turnChanges(items, tools, footer.afterId)}
                        folder={folder ?? session.cwd}
                        onOpen={onShowChange}
                        onOpenFile={onShowFile}
                    />
                )}
                {footer && <TurnFooter turn={footer} />}
            </Fragment>
        )
    })
}

/** Said above the first kept step of a reopened turn that lost older ones. */
function Dropped({ tools }: { tools: readonly ToolCallView[] }) {
    const n = tools.reduce((sum, tool) => sum + (tool.replayed?.stepsDropped ?? 0), 0)
    if (n === 0) return null
    const steps = n === 1 ? 'step' : 'steps'
    return <p className="saya-row saya-empty">{`${n} earlier ${steps} not kept`}</p>
}

function thoughtMs(session: SessionView, id: string): number | undefined {
    const span = session.turnLog?.thoughts[id]
    return span?.end === undefined ? undefined : span.end - span.start
}

/** The last reply and the prompt it answered, when the chat has both. */
function lastReply(items: readonly TranscriptItem[]): { id: string; prompt: UserItem } | undefined {
    let prompt: UserItem | undefined
    let found: { id: string; prompt: UserItem } | undefined
    for (const item of items) {
        if (item.kind === 'user') prompt = item
        else if (item.kind === 'agent' && prompt !== undefined) found = { id: item.id, prompt }
    }
    return found
}

/**
 * For each message of yours, the turn before it (where rewinding to before it lands). The first
 * turn has one only where the engine can go back to before the first message.
 */
function rewindTargets(
    items: readonly TranscriptItem[],
    beforeFirst: string | undefined
): Map<string, string> {
    const targets = new Map<string, string>()
    let last: string | undefined
    for (const item of items) {
        if ((item.kind !== 'user' && item.kind !== 'agent') || !item.messageId) continue
        // A replay holds the latest turns only, so "the first" is the one the engine calls so.
        const before = last ?? (item.messageId === 'msg-1' ? beforeFirst : undefined)
        if (item.kind === 'user' && before && before !== item.messageId)
            targets.set(item.id, before)
        last = item.messageId
    }
    return targets
}
