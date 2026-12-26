import type { CheckCode } from '@saya/acp-client'

const LIMIT = 200

export type ProblemKind = 'key' | 'credit' | 'busy' | 'unreachable' | 'address' | 'model' | 'other'

export type Explanation = {
    kind: ProblemKind
    title: string
    advice: string
    /** The provider's status number, for small print. */
    status?: string | undefined
    /** Its own words, only when the failure has no name. Plain text, limited. */
    detail?: string | undefined
}

function kindFor(code: CheckCode | undefined, status: string | undefined): ProblemKind {
    if (status === '402') return 'credit'
    if (status === '429' || code === 'rate_limit') return 'busy'
    if (code === 'auth' || status === '401' || status === '403') return 'key'
    if (code === 'network') return 'unreachable'
    if (code === 'endpoint') return 'address'
    return code === 'model' ? 'model' : 'other'
}

/** What a failed check means and what to do about it. */
export function explain(
    failure: { code?: CheckCode | undefined; message: string },
    name: string
): Explanation {
    const status = /(?:HTTP|answered)\s+([45]\d\d)/.exec(failure.message)?.[1]
    const kind = kindFor(failure.code, status)
    const missing = kind === 'key' && failure.message.includes('no API key')
    const words: Record<ProblemKind, [string, string]> = {
        key: missing
            ? ['No key was found.', `Add your ${name} key, then try again.`]
            : [
                  'The key was not accepted.',
                  'Check that you copied all of it and that it is still active.',
              ],
        credit: ['Not enough credit.', `Add credit to your ${name} account, then try again.`],
        busy: ['Too many requests.', `Wait a minute, then try again.`],
        unreachable: [
            `SAYA could not reach ${name}.`,
            'Check the address and your connection. A program on this computer must be running.',
        ],
        address: [
            `${name} did not find this model, or not at this address.`,
            'Check the name of the model first, then the address.',
        ],
        model: [`${name} has no model by that name.`, 'Pick another model.'],
        other: [`${name} could not answer.`, 'Try again. Its message may say why.'],
    }
    const [title, advice] = words[kind]
    const text = failure.message.trim()
    return {
        kind,
        title,
        advice,
        status,
        ...(kind === 'other' && text
            ? { detail: text.length > LIMIT ? `${text.slice(0, LIMIT)}…` : text }
            : {}),
    }
}
