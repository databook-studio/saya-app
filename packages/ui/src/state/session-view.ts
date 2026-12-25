import type { SessionView, ToolCallView, TranscriptItem } from './types'

export function emptySession(sessionId: string, cwd = ''): SessionView {
    return {
        sessionId,
        cwd,
        items: [],
        tools: {},
        plan: [],
        usage: undefined,
        commands: [],
        modes: undefined,
        configOptions: [],
        turn: { status: 'idle' },
        settingsPending: false,
        lastStopReason: undefined,
        unread: undefined,
        failedPrompt: undefined,
        seq: 0,
    }
}

type Draft<T extends TranscriptItem> = T extends unknown ? Omit<T, 'id'> : never

/** Appends an item with the next stable id for this session. */
export function pushItem(view: SessionView, item: Draft<TranscriptItem>): SessionView {
    const seq = view.seq + 1
    return { ...view, seq, items: [...view.items, { ...item, id: `i${seq}` } as TranscriptItem] }
}

/** Appends text to the last item when it has the same kind, else starts a new item. */
export function appendText(
    view: SessionView,
    kind: 'agent' | 'thought' | 'user',
    text: string,
    origin: 'local' | 'engine' = 'engine',
    messageId?: string
): SessionView {
    const last = view.items[view.items.length - 1]
    const same = last && last.kind === kind && (last.kind !== 'user' || last.origin === origin)
    if (
        same &&
        (messageId === undefined || messageId === (last as { messageId?: string }).messageId)
    ) {
        const items = view.items.slice(0, -1)
        items.push({ ...last, text: last.text + text } as TranscriptItem)
        return { ...view, items }
    }
    // A blank piece (the engine's gap between a plan and its work) starts no reply.
    if (kind === 'agent' && !text.trim()) return view
    const id = messageId ? { messageId } : {}
    return kind === 'user'
        ? pushItem(view, { kind, text, origin, ...id })
        : pushItem(view, { kind, text, ...id })
}

/** Names the turn a prompt recorded on its question and answer (the items since the last question). */
export function stampTurn(view: SessionView, messageId: string): SessionView {
    const { items: all } = view
    const startsTurn = (i: number) => all[i]!.kind === 'user' || all[i]!.kind === 'action'
    let from = all.length - 1
    while (from > 0 && !startsTurn(from)) from--
    // A prompt that carried out a plan recorded two turns; the answer names only the second.
    let first = from
    while (all[from]?.kind === 'action' && first > 0 && all[first]!.kind !== 'user') first--
    const number = /^msg-(\d+)$/.exec(messageId)?.[1]
    const before = number && Number(number) > 1 ? `msg-${Number(number) - 1}` : undefined
    const items = all.map((item, i) => {
        if (item.kind !== 'user' && item.kind !== 'agent' && item.kind !== 'action') return item
        const named = i >= from ? messageId : i >= first ? before : undefined
        return named && !item.messageId ? { ...item, messageId: named } : item
    })
    return { ...view, items }
}

export function newTool(id: string): ToolCallView {
    return { id, title: 'Tool call', kind: 'other', status: 'pending', content: [], locations: [] }
}
