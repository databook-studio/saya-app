import type { ReminderRepeat } from '@saya/acp-client'

/** One timer or reminder as the app reads it now. */
export interface ReminderView {
    id: string
    text: string
    kind: 'timer' | 'reminder'
    repeat?: ReminderRepeat
    /** The chat it was set in. */
    chat?: string
    byModel: boolean
    /** Local wall time `YYYY-MM-DDTHH:MM:SS`, while it is still to come. */
    nextAt?: string
    remainingMs?: number
    /** It went off and has not been answered. `at` is milliseconds since 1970. */
    due?: { at: number; missed: boolean }
}

export interface ReminderListing {
    reminders: ReminderView[]
    /** The local time on the wall, `YYYY-MM-DDTHH:MM`. */
    now: string
    readable: boolean
    damaged: boolean
    /** Another running SAYA keeps them. */
    elsewhere: boolean
}

export interface ReminderWish {
    text?: string
    inSeconds?: number
    /** Local wall time `YYYY-MM-DDTHH:MM`. */
    at?: string
    repeat?: ReminderRepeat
}

/** The app's list, clock and firing. A refusal rejects with one plain sentence. */
export interface RemindersHost {
    list(): Promise<ReminderListing>
    add(wish: ReminderWish, chat?: string, byModel?: boolean): Promise<ReminderView>
    cancel(id: string): Promise<boolean>
    /** For the model: only what was set in this chat. */
    listFor(chat: string): Promise<ReminderListing>
    /** For the model: false for one that was not set in this chat. */
    cancelFor(chat: string, id: string): Promise<boolean>
    /** Its card was seen. */
    done(id: string): Promise<boolean>
    /** Again in 10 minutes. */
    snooze(id: string): Promise<boolean>
    onChange(handler: () => void): () => void
    /** A notification of one was clicked. */
    onOpen?(handler: (id: string) => void): () => void
}
