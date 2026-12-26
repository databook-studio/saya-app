import {
    AcpClient,
    MAX_ANSWER_CHARS,
    type AcpClientOptions,
    type AskUserAnswer,
    type AskUserHandler,
    type AskUserRequest,
} from '@saya/acp-client'
import { Observable } from './observable'
import { reminderAnswers } from '../reminders/answers'
import { ReminderLog, setRemindersLog } from '../reminders/log'
import type { RemindersHost } from '../reminders/types'

/** Questions that may wait at once. A model asking past this gets a skip, not a growing queue. */
export const MAX_PENDING_QUESTIONS = 16

export interface PendingQuestion {
    /** Local id for this question only. */
    id: number
    request: AskUserRequest
}

const SKIPPED: AskUserAnswer = { cancelled: true }

/**
 * Holds the agent's questions until the person answers each one. Nothing here answers for
 * them: a question ends by their choice, their skip, or because the engine made it stale
 * (turn cancelled, session closed), which is answered as a skip.
 */
export class QuestionBroker extends Observable<readonly PendingQuestion[]> {
    private nextId = 1
    private readonly settle = new Map<number, (answer: AskUserAnswer) => void>()

    constructor() {
        super([])
    }

    /** Registered with the client at construction (that is what advertises the capability). */
    readonly handler: AskUserHandler = (request, { signal }) =>
        new Promise<AskUserAnswer>(resolve => {
            if (signal.aborted || this.settle.size >= MAX_PENDING_QUESTIONS) return resolve(SKIPPED)
            const id = this.nextId++
            const finish = (answer: AskUserAnswer) => {
                if (!this.settle.delete(id)) return
                signal.removeEventListener('abort', onAbort)
                this.set(this.snapshot.filter(q => q.id !== id))
                resolve(answer)
            }
            const onAbort = () => finish(SKIPPED)
            this.settle.set(id, finish)
            signal.addEventListener('abort', onAbort, { once: true })
            this.set([...this.snapshot, { id, request }])
        })

    /**
     * An option's label, or (when the engine allows it) the person's own words. An empty or
     * over-long answer, or words where only an option is allowed, leaves the question open.
     */
    answer(id: number, text: string): void {
        const pending = this.snapshot.find(q => q.id === id)
        const words = text.trim()
        if (!pending || words === '' || words.length > MAX_ANSWER_CHARS) return
        const { options, allowFreeText } = pending.request
        if (!allowFreeText && !options.some(o => o.label === words)) return
        this.settle.get(id)?.({ answer: words })
    }

    skip(id: number): void {
        this.settle.get(id)?.(SKIPPED)
    }

    /** The shell is going away: everything waiting is skipped. */
    cancelAll(): void {
        for (const id of [...this.settle.keys()]) this.skip(id)
    }
}

const brokers = new WeakMap<AcpClient, QuestionBroker>()

const declared = new WeakSet<AcpClient>()

/** Whether this client told the engine, as it started, that the app can set reminders. */
export const declaresReminders = (client: AcpClient): boolean => declared.has(client)

/**
 * A client that can show the agent's questions. Questions are advertised at `initialize`, so
 * the broker has to exist before the client does; the shell finds it again with `questionsFor`.
 */
export function createChatClient({
    reminders,
    ...options
}: Omit<AcpClientOptions, 'handlers'> & {
    /** Present when the app keeps reminders and the model may set them. */
    reminders?: { host: RemindersHost; enabled: () => Promise<boolean> } | undefined
}): AcpClient {
    const broker = new QuestionBroker()
    const log = new ReminderLog()
    const reminder = reminders && reminderAnswers(reminders.host, reminders.enabled, log)
    const client = new AcpClient({
        ...options,
        spendingNotices: true,
        handlers: { askUser: broker.handler, ...(reminder ? { reminder } : {}) },
    })
    setRemindersLog(client, log)
    if (reminder) declared.add(client)
    brokers.set(client, broker)
    return client
}

/** The broker of a client from `createChatClient`; any other client gets one nobody asks. */
export function questionsFor(client: AcpClient): QuestionBroker {
    let broker = brokers.get(client)
    if (!broker) {
        broker = new QuestionBroker()
        brokers.set(client, broker)
    }
    return broker
}
