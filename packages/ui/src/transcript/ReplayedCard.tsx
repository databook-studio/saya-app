import { Ban, CheckCircle2, ChevronDown, ChevronRight, XCircle } from 'lucide-react'
import { useId, useState } from 'react'
import { replayedTitle, SAID_NO } from '../state/tool-labels'
import type { ToolCallView } from '../state/types'

/**
 * A step of a reopened chat. The engine keeps no arguments, output or diff, so there is only
 * the command and the line counts to show.
 */
export function ReplayedCard({ tool }: { tool: ToolCallView }) {
    const title = replayedTitle(tool.title)
    const [open, setOpen] = useState(false)
    const detailId = useId()
    const { command, linesAdded = 0, linesRemoved = 0 } = tool.replayed ?? {}
    const failed = tool.status === 'failed'
    const Icon = tool.rejected ? Ban : failed ? XCircle : CheckCircle2
    const Chevron = open ? ChevronDown : ChevronRight
    const line = (
        <>
            <span className="saya-tool-status">
                <Icon size={14} aria-hidden="true" />
                {!tool.rejected && (
                    <span className="saya-sr-only">{failed ? 'Failed' : 'Done'}</span>
                )}
            </span>
            <span className="saya-tool-title">{title}</span>
            {tool.rejected && <span className="saya-tool-refused">{SAID_NO}</span>}
            {linesAdded + linesRemoved > 0 && (
                <span className="saya-counts">
                    <span data-tone="add">{`+${linesAdded}`}</span>
                    <span data-tone="del">{`−${linesRemoved}`}</span>
                </span>
            )}
        </>
    )
    return (
        <article
            className="saya-tool"
            aria-label={`Tool call: ${title}`}
            data-status={tool.rejected ? 'rejected' : tool.status}
        >
            {command === undefined ? (
                <div className="saya-tool-head">{line}</div>
            ) : (
                <button
                    type="button"
                    className="saya-tool-head"
                    aria-expanded={open}
                    aria-controls={detailId}
                    onClick={() => setOpen(value => !value)}
                >
                    {line}
                    <Chevron size={12} aria-hidden="true" />
                </button>
            )}
            <div id={detailId} className="saya-tool-detail" hidden={!open}>
                {open && <pre className="saya-code">{command}</pre>}
            </div>
        </article>
    )
}
