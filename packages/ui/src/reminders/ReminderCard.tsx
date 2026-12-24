import { Bell } from 'lucide-react'
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { SessionView, ToolCallView } from '../state/types'
import { rowKey, type ReminderLog } from './log'
import { whenWords } from './words'
import type { RemindersHost, ReminderListing } from './types'

export interface ReminderCardsValue {
    log: ReminderLog
    host: RemindersHost | undefined
    listing: ReminderListing | undefined
}

export const ReminderCards = createContext<ReminderCardsValue | undefined>(undefined)
/** The chat whose transcript this is. */
export const TranscriptChat = createContext<SessionView | undefined>(undefined)

const nothing = () => () => undefined
const none: ReturnType<ReminderLog['all']> = []

/** What was asked for in this tool call, matched newest to newest. */
function useRecord(tool: ToolCallView) {
    const cards = useContext(ReminderCards)
    const chat = useContext(TranscriptChat)
    const records = useSyncExternalStore(
        cards?.log.subscribe ?? nothing,
        cards?.log.all ?? (() => none)
    )
    const key = rowKey(tool.rawInput)
    if (!cards || !chat || !key || tool.status === 'failed') return undefined
    const same = Object.values(chat.tools).filter(
        t => t.title === tool.title && t.status !== 'failed' && rowKey(t.rawInput) === key
    )
    const fromEnd = same.length - 1 - same.findIndex(t => t.id === tool.id)
    const mine = records.filter(r => r.sessionId === chat.sessionId && r.key === key)
    return mine[mine.length - 1 - fromEnd]
}

/** A reminder the model set or removed: a short card with Undo, in place of the tool row. */
export function ReminderCard({ tool, otherwise }: { tool: ToolCallView; otherwise: ReactNode }) {
    const cards = useContext(ReminderCards)
    const record = useRecord(tool)
    const [undone, setUndone] = useState(false)
    if (!record?.item || !cards) return otherwise
    const { item, action } = record
    const kind = item.kind === 'timer' ? 'Timer' : 'Reminder'
    const name = item.text || 'no label'
    const title = `${kind} ${action === 'set' ? 'set' : 'removed'}: ${name}`
    const waiting = cards.listing?.reminders.some(r => r.id === item.id && r.nextAt)
    return (
        <div className="saya-reminder-card" role="group" aria-label={title}>
            <Bell size={14} aria-hidden="true" />
            <span className="saya-reminder-card-title">{title}</span>
            {action === 'set' && (
                <span className="saya-help">
                    {undone ? 'Removed' : whenWords(item.nextAt, cards.listing?.now ?? item.nextAt)}
                </span>
            )}
            {action === 'set' && !undone && waiting && (
                <button
                    type="button"
                    className="saya-btn"
                    onClick={() =>
                        void cards.host?.cancel(item.id).then(
                            () => setUndone(true),
                            () => undefined
                        )
                    }
                >
                    Undo
                </button>
            )}
        </div>
    )
}
