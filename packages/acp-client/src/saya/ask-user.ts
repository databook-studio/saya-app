import { isObj, Reader } from '../protocol/guards'

export const ASK_USER_METHOD = '_saya/askUser'

/** What the engine allows when it did not say: the same figures its own docs give. */
export const DEFAULT_ASK_USER_LIMITS = { maxQuestionChars: 1000, maxOptions: 6 } as const

/** The longest free-text answer this client sends back. */
export const MAX_ANSWER_CHARS = 4000

export interface AskUserLimits {
    maxQuestionChars: number
    maxOptions: number
}

export interface AskUserOption {
    label: string
    description: string
}

/** The agent asks the person a question: pick an option, or (when allowed) answer in words. */
export interface AskUserRequest {
    sessionId: string
    question: string
    options: AskUserOption[]
    allowFreeText: boolean
}

/** `answer` is an option label or the person's own words; `cancelled` is a skip. */
export type AskUserAnswer = { answer: string } | { cancelled: true }

export interface AskUserContext {
    /** Aborts when the turn is cancelled or the session or connection closes. */
    signal: AbortSignal
}

export type AskUserHandler = (
    request: AskUserRequest,
    ctx: AskUserContext
) => AskUserAnswer | Promise<AskUserAnswer>

/** Reads the request and enforces the engine's bounds: an over-long question is refused. */
export function parseAskUserRequest(
    params: unknown,
    limits: AskUserLimits = DEFAULT_ASK_USER_LIMITS
): AskUserRequest {
    const r = new Reader(ASK_USER_METHOD)
    const p = r.obj(params, 'params')
    const question = r.str(p, 'question', 'params')
    if (question.length > limits.maxQuestionChars) {
        r.fail('params.question', `at most ${limits.maxQuestionChars} characters`)
    }
    const rawOptions = r.optArr(p, 'options', 'params') ?? []
    if (rawOptions.length > limits.maxOptions) {
        r.fail('params.options', `at most ${limits.maxOptions} options`)
    }
    const options = rawOptions.map((item, i) => {
        const at = `params.options[${i}]`
        const o = r.obj(item, at)
        return {
            label: r.str(o, 'label', at),
            description: r.optStr(o, 'description', at) ?? '',
        }
    })
    return {
        sessionId: r.str(p, 'sessionId', 'params'),
        question,
        options,
        allowFreeText: p.allowFreeText === true,
    }
}

/** Whatever the handler returned, as the wire answer. Anything unreadable is a skip. */
export function askUserWire(answer: unknown): AskUserAnswer {
    if (
        isObj(answer) &&
        typeof answer.answer === 'string' &&
        answer.answer.trim() !== '' &&
        answer.answer.length <= MAX_ANSWER_CHARS
    ) {
        return { answer: answer.answer }
    }
    return { cancelled: true }
}
