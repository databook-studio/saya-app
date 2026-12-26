import { toolOutputText } from './content'
import { toolTitle } from './mcp-call'
import type { ToolCallView } from './types'

/** What the engine's `remember` answers when a line was saved. */
const SAVED = /^(?:Already remembered|Remembered): ([\s\S]*) \((this project|everywhere)\)$/

export interface Remembered {
    line: string
    everywhere: boolean
    /** The engine's id for the line, when it names it. */
    id?: string
}

/** The line a finished `remember` call saved, or undefined. */
export function rememberedLine(tool: ToolCallView): Remembered | undefined {
    if (tool.name !== 'remember' || tool.status !== 'completed') return undefined
    const { saved } = tool
    if (saved) return { line: saved.text, everywhere: saved.scope === 'everywhere', id: saved.id }
    const found = SAVED.exec(toolOutputText(tool.content).trim())
    return found ? { line: found[1]!, everywhere: found[2] === 'everywhere' } : undefined
}

/** Shown for a call the person refused. */
export const SAID_NO = 'You said no'

/** How a call stands, for a chat that is written out. */
export const outcomeOf = ({ rejected, status }: ToolCallView): string =>
    rejected ? SAID_NO.toLowerCase() : status

/** The engine titles these calls with the tool's name alone. */
export const NAMED_TOOLS: readonly string[] = ['remember', 'ask_user']

/** What a reopened chat calls the steps the engine names by the tool alone. */
const REPLAYED: Record<string, string> = {
    helpers: 'Helper',
    read_attachment: 'Read attached document',
    remember: 'Remember',
    ask_user: 'Asked you',
}
export const replayedTitle = (title: string): string =>
    Object.hasOwn(REPLAYED, title) ? REPLAYED[title]! : toolTitle(title)

const argument = (tool: ToolCallView, key: string) => {
    const input = tool.rawInput as Record<string, unknown> | null | undefined
    const value = input?.[key]
    return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : ''
}

/** Words for those calls, from what the call was given and how it ended. */
export function titleOfNamed(tool: ToolCallView): string {
    if (tool.name === 'ask_user') {
        const question = argument(tool, 'question')
        return question ? `Asked you: ${question}` : tool.name
    }
    const text = rememberedLine(tool)?.line ?? argument(tool, 'text')
    if (!text) return tool.name!
    if (tool.status === 'completed') return `Remembered: ${text}`
    return tool.status === 'failed' ? `Not remembered: ${text}` : `Remember: ${text}`
}
