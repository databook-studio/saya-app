import type { ToolKind } from '@saya/acp-client'
import { ChevronDown, ChevronRight, Loader2 } from 'lucide-react'
import { useId, useState } from 'react'
import type { ToolCallView } from '../state/types'
import { groupLabel } from './rows'
import { ToolCallCard } from './ToolCallCard'

type Props = {
    kind: ToolKind
    tools: readonly ToolCallView[]
    settled: boolean
    onShowInPanel?: () => void
}

/** Consecutive reads (or searches) as one line, "Read 4 files", that opens to the calls. */
export function ToolGroup({ kind, tools, settled, onShowInPanel }: Props) {
    const [open, setOpen] = useState(false)
    const listId = useId()
    const working =
        !settled && tools.some(t => t.status === 'pending' || t.status === 'in_progress')
    const failed = tools.filter(t => t.status === 'failed' && !t.rejected).length
    const Chevron = open ? ChevronDown : ChevronRight
    return (
        <section className="saya-tool saya-tool-group" aria-label={groupLabel(kind, tools.length)}>
            <button
                type="button"
                className="saya-tool-head"
                aria-expanded={open}
                aria-controls={listId}
                onClick={() => setOpen(value => !value)}
            >
                {working && <Loader2 size={14} aria-hidden="true" className="saya-spin" />}
                <span className="saya-tool-title">{groupLabel(kind, tools.length)}</span>
                {failed > 0 && (
                    <span className="saya-counts" data-tone="del">{`${failed} failed`}</span>
                )}
                <Chevron size={12} aria-hidden="true" />
            </button>
            {/* Folded, the titles stay as hidden text so that find can reach them. */}
            <div
                id={listId}
                className="saya-tool-group-list"
                hidden={!open}
                data-find-closed={open ? undefined : true}
            >
                {tools.map(tool =>
                    open ? (
                        <ToolCallCard
                            key={tool.id}
                            tool={tool}
                            settled={settled}
                            onShowInPanel={onShowInPanel}
                        />
                    ) : (
                        <span key={tool.id} className="saya-find-title">
                            {tool.title}
                        </span>
                    )
                )}
            </div>
        </section>
    )
}
