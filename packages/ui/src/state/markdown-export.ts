import { outcomeOf } from './tool-labels'
import type { SessionView } from './types'

const MAX_NAME = 80
const MAX_TOOL_LINE = 200

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim().slice(0, MAX_TOOL_LINE)

/**
 * A chat as Markdown: what you asked and what SAYA replied, with each tool call as one line.
 * Thinking, notices and the folder path are left out. Pure: the file itself is written by the host.
 */
export function chatMarkdown(title: string, session: SessionView): string {
    const parts: string[] = [`# ${oneLine(title) || 'Chat'}`]
    let speaker: 'you' | 'saya' | undefined
    for (const item of session.items) {
        if (item.kind === 'user') {
            speaker = 'you'
            parts.push('## You', item.text)
        } else if (item.kind === 'agent' || item.kind === 'tool') {
            if (item.kind === 'tool' && !session.tools[item.toolCallId]) continue
            if (speaker !== 'saya') parts.push('## SAYA')
            speaker = 'saya'
            if (item.kind === 'agent') parts.push(item.text)
            else {
                const call = session.tools[item.toolCallId]
                if (call) parts.push(`- Tool: ${oneLine(call.title)} (${outcomeOf(call)})`)
            }
        }
    }
    if (parts.length === 1) parts.push('_No messages._')
    // Consecutive tool lines form one list.
    return `${parts.join('\n\n').replace(/\)\n\n- Tool:/g, ')\n- Tool:')}\n`
}

/** A plain file name for a chat: no separators or punctuation that file systems dislike. */
export function exportFileName(title: string): string {
    const base = title
        .replace(/[^\p{L}\p{N} _.-]+/gu, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_NAME)
        .trim()
    return `${base || 'Chat'}.md`
}
