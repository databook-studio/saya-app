import { buildDiff } from '../utils/diff-lines'
import type { ToolCallView, TranscriptItem } from './types'

export interface TurnFile {
    path: string
    added: number
    removed: number
}

/**
 * The files the engine edited in one turn, from the diffs of its applied edit calls: the turn
 * is the run of items after the last user message up to `afterId`. A file edited twice is one
 * entry with summed counts; failed or still-waiting edits are left out. Nothing is guessed.
 */
export function turnChanges(
    items: readonly TranscriptItem[],
    tools: Record<string, ToolCallView>,
    afterId: string
): TurnFile[] {
    const end = items.findIndex(item => item.id === afterId)
    if (end < 0) return []
    let start = end
    while (start > 0 && items[start - 1]!.kind !== 'user') start--
    const byPath = new Map<string, TurnFile>()
    for (const item of items.slice(start, end + 1)) {
        const tool = item.kind === 'tool' ? tools[item.toolCallId] : undefined
        if (tool?.status !== 'completed') continue
        for (const content of tool.content) {
            if (content.type !== 'diff') continue
            const diff = buildDiff(content.oldText, content.newText)
            const counts = diff.status === 'ok' ? diff : { added: 0, removed: 0 }
            const seen = byPath.get(content.path)
            byPath.set(content.path, {
                path: content.path,
                added: (seen?.added ?? 0) + counts.added,
                removed: (seen?.removed ?? 0) + counts.removed,
            })
        }
    }
    return [...byPath.values()]
}
