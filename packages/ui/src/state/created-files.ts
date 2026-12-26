import { relativeTo } from '../utils/paths'
import type { SessionView } from './types'

/**
 * The files, relative to the chat's folder, that the turns after `target` made anew: going back
 * to there takes them away. Only what the chat's own steps say.
 */
export function createdAfter(session: SessionView, target: string): ReadonlySet<string> {
    const last = session.items
        .map(item => 'messageId' in item && item.messageId === target)
        .lastIndexOf(true)
    const known = new Map<string, boolean>()
    for (const item of session.items.slice(last + 1)) {
        const tool = item.kind === 'tool' ? session.tools[item.toolCallId] : undefined
        if (tool?.status !== 'completed') continue
        for (const change of tool.content) {
            if (change.type !== 'diff') continue
            const path = relativeTo(change.path, session.cwd)
            if (!known.has(path)) known.set(path, typeof change.oldText !== 'string')
        }
    }
    return new Set([...known].filter(([, made]) => made).map(([path]) => path))
}

const count = (n: number) => (n === 1 ? '1 file' : `${n} files`)

/** One line on what going back did to the files. */
export function rewoundNote(files: readonly string[], created: ReadonlySet<string>): string {
    const removed = files.filter(path => created.has(path)).length
    const back = files.length - removed
    const said = [
        ...(back > 0 ? [`${count(back)} put back`] : []),
        ...(removed > 0 ? [`${count(removed)} removed`] : []),
    ]
    return `Went back to before that message: ${said.join(', ') || 'no file had to change'}.`
}
