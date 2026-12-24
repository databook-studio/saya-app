import { ProtocolError } from '../protocol/errors'
import { isObj } from '../protocol/guards'

export const CONTEXT_KINDS = ['cell', 'selection', 'table', 'text'] as const
export type ContextKind = (typeof CONTEXT_KINDS)[number]

/**
 * A bounded piece of context the app attaches to one prompt (`_meta.saya.context`). The
 * engine presents it to the model as untrusted data and does not record it.
 */
export interface ContextItem {
    kind: ContextKind
    label: string
    text: string
    language?: string
    source?: string
}

/** Shape check only. The engine owns the limits and refuses what is over them (-32602). */
export function validateContext(items: readonly ContextItem[]): void {
    items.forEach((item, i) => {
        const at = `_meta.saya.context[${i}]`
        const fail = (what: string): never => {
            throw new ProtocolError(`${at}.${what}`, 'session/prompt')
        }
        if (!isObj(item)) return fail('must be an object')
        if (!(CONTEXT_KINDS as readonly unknown[]).includes(item.kind)) fail('kind is not known')
        if (typeof item.label !== 'string' || item.label === '') fail('label is required')
        if (typeof item.text !== 'string') fail('text must be a string')
        if (item.language !== undefined && typeof item.language !== 'string') fail('language')
        if (item.source !== undefined && typeof item.source !== 'string') fail('source')
    })
}
