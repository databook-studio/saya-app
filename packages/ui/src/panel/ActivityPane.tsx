import type { ToolCallView } from '../state/types'
import { ToolCallCard } from '../transcript/ToolCallCard'

type Props = { tools: readonly ToolCallView[]; settled: boolean }

/** Every tool call of the chat in order, with its status and output. */
export function ActivityPane({ tools, settled }: Props) {
    if (tools.length === 0) return <p className="saya-empty">Nothing has run in this chat yet.</p>
    return (
        <ol className="saya-activity" aria-label="Tool calls">
            {tools.map(tool => (
                <li key={tool.id}>
                    <ToolCallCard tool={tool} settled={settled} />
                </li>
            ))}
        </ol>
    )
}
