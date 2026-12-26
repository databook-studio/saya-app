import {
    Ban,
    CheckCircle2,
    ChevronDown,
    ChevronRight,
    Clock,
    Loader2,
    PanelRight,
    XCircle,
    type LucideIcon,
} from 'lucide-react'
import { memo, useId, useState } from 'react'
import type { ToolStatus } from '@saya/acp-client'
import { IconButton } from '../primitives'
import { toolTitle } from '../state/mcp-call'
import { commandEnding } from '../state/command-ending'
import { toolOutputText } from '../state/content'
import { buildDiff } from '../utils/diff-lines'
import { bound } from '../utils/format'
import type { ToolCallView } from '../state/types'
import { ForgetRemembered } from './ForgetRemembered'
import { DiffView } from './DiffView'
import { SAID_NO } from '../state/tool-labels'
import { ReplayedCard } from './ReplayedCard'
import { ToolOutput } from './ToolOutput'

const STATUS: Record<ToolStatus, { label: string; Icon: LucideIcon }> = {
    pending: { label: 'Waiting', Icon: Clock },
    in_progress: { label: 'Running', Icon: Loader2 },
    completed: { label: 'Done', Icon: CheckCircle2 },
    failed: { label: 'Failed', Icon: XCircle },
}

/** The engine's arguments for the call, as indented JSON, bounded. */
export function describeInput(input: unknown): string {
    if (input === undefined || input === null) return ''
    const text = typeof input === 'string' ? input : JSON.stringify(input, null, 2)
    return bound(text, 8 * 1024).text
}

type Props = {
    tool: ToolCallView
    settled: boolean
    /** Offered where the Activity pane exists: opens the same call there. */
    onShowInPanel?: () => void
    /** Opens the Changes pane on a file whose diff was cut here. */
    onShowChange?: (path: string) => void
}

/**
 * One tool call as a compact line (status, the engine's title, edit counts) that expands to
 * its files, diff, output and arguments. It shows only what the engine said happened.
 */
const LiveCard = memo(function LiveCard({ tool, settled, onShowInPanel, onShowChange }: Props) {
    const title = toolTitle(tool.title)
    const [open, setOpen] = useState(false)
    const detailId = useId()
    const running = tool.status === 'pending' || tool.status === 'in_progress'
    const stopped = running && settled
    const status = tool.rejected
        ? { label: undefined, Icon: Ban }
        : stopped
          ? { label: 'Stopped', Icon: XCircle }
          : STATUS[tool.status]
    const diffs = tool.content.flatMap(item => (item.type === 'diff' ? [item] : []))
    const output = toolOutputText(tool.content)
    const ended = tool.status === 'failed' && !tool.rejected ? commandEnding(output) : undefined
    const args = describeInput(tool.rawInput)
    const counts = diffs.reduce(
        (sum, d) => {
            const diff = buildDiff(d.oldText, d.newText)
            return diff.status === 'ok'
                ? { added: sum.added + diff.added, removed: sum.removed + diff.removed }
                : sum
        },
        { added: 0, removed: 0 }
    )
    const Chevron = open ? ChevronDown : ChevronRight
    return (
        <article
            className="saya-tool"
            aria-label={`Tool call: ${title}`}
            data-status={tool.rejected ? 'rejected' : tool.status}
        >
            <button
                type="button"
                className="saya-tool-head"
                aria-expanded={open}
                aria-controls={detailId}
                onClick={() => setOpen(value => !value)}
            >
                <span className="saya-tool-status">
                    <status.Icon
                        size={14}
                        aria-hidden="true"
                        className={
                            tool.status === 'in_progress' && !stopped ? 'saya-spin' : undefined
                        }
                    />
                    {status.label && <span className="saya-sr-only">{status.label}</span>}
                </span>
                <span className="saya-tool-title">{title}</span>
                {tool.rejected && <span className="saya-tool-refused">{SAID_NO}</span>}
                {ended && <span className="saya-tool-ended">{ended}</span>}
                {diffs.length > 0 && (
                    <span className="saya-counts">
                        <span data-tone="add">{`+${counts.added}`}</span>
                        <span data-tone="del">{`−${counts.removed}`}</span>
                    </span>
                )}
                <Chevron size={12} aria-hidden="true" />
            </button>
            <ForgetRemembered tool={tool} />
            <div id={detailId} className="saya-tool-detail" hidden={!open}>
                {open && (
                    <>
                        {diffs.map((diff, i) => (
                            <DiffView
                                key={`${diff.path}:${i}`}
                                path={diff.path}
                                oldText={diff.oldText}
                                newText={diff.newText}
                                onShowAll={onShowChange && (() => onShowChange(diff.path))}
                            />
                        ))}
                        {onShowInPanel && (
                            <IconButton
                                label="Show in Activity"
                                icon={PanelRight}
                                size={14}
                                className="saya-tool-open"
                                onClick={onShowInPanel}
                            />
                        )}
                        {tool.locations.length > 0 && (
                            <ul className="saya-tool-locations" aria-label="Files">
                                {tool.locations.map(loc => (
                                    <li key={`${loc.path}:${loc.line ?? ''}`} className="saya-mono">
                                        {loc.line === undefined
                                            ? loc.path
                                            : `${loc.path}:${loc.line}`}
                                    </li>
                                ))}
                            </ul>
                        )}
                        {output && <ToolOutput text={output} label={`Output of ${title}`} />}
                        {args && (
                            <details className="saya-tool-args">
                                <summary>Arguments</summary>
                                <pre className="saya-code">{args}</pre>
                            </details>
                        )}
                    </>
                )}
            </div>
        </article>
    )
})

/** A call as it ran, or as much of it as a reopened chat keeps. */
export function ToolCallCard(props: Props) {
    return props.tool.replayed ? <ReplayedCard tool={props.tool} /> : <LiveCard {...props} />
}
