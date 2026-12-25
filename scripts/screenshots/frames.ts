/** The frames a scripted session is made of, shaped as the engine sends them. */
export type Frame = Record<string, unknown>

const text = (t: string) => ({ type: 'text', text: t })

export const user = (t: string): Frame => ({
    sessionUpdate: 'user_message_chunk',
    content: text(t),
})

export const agent = (t: string): Frame => ({
    sessionUpdate: 'agent_message_chunk',
    content: text(t),
})

export const output = (t: string) => [{ type: 'content', content: text(t) }]

export const diff = (path: string, oldText: string | null, newText: string) => ({
    type: 'diff',
    path,
    oldText,
    newText,
})

/** One finished tool call. The titles are the engine's: "Read x", "Edit x", "Run x". */
export const tool = (
    id: string,
    title: string,
    kind: string,
    content: unknown[] = [],
    status = 'completed'
): Frame => ({ sessionUpdate: 'tool_call', toolCallId: id, title, kind, status, content })

export const lines = (...all: string[]) => `${all.join('\n')}\n`
