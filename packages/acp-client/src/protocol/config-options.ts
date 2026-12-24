import { Reader } from './guards'

/** What the engine knows of a model it lists (`_meta.saya` on a choice); each field may be absent. */
export interface ChoiceFacts {
    contextWindow?: number
    reasoning?: boolean
    /** USD per million tokens. */
    priceIn?: number
    priceOut?: number
    /** False: the provider says it writes no text. */
    chat?: false
}

export interface ConfigOptionChoice {
    value: string
    name: string
    description?: string
    facts?: ChoiceFacts
}

const num = (v: unknown): number | undefined =>
    typeof v === 'number' && Number.isFinite(v) ? v : undefined

/** Facts are a courtesy: a field of the wrong shape is dropped, never an error. */
function parseFacts(meta: unknown): ChoiceFacts | undefined {
    const saya = (meta as { saya?: unknown } | null | undefined)?.saya
    if (typeof saya !== 'object' || saya === null) return undefined
    const o = saya as Record<string, unknown>
    const facts: ChoiceFacts = {}
    const contextWindow = num(o.contextWindow)
    const priceIn = num(o.priceIn)
    const priceOut = num(o.priceOut)
    if (contextWindow !== undefined) facts.contextWindow = contextWindow
    if (typeof o.reasoning === 'boolean') facts.reasoning = o.reasoning
    if (priceIn !== undefined) facts.priceIn = priceIn
    if (priceOut !== undefined) facts.priceOut = priceOut
    if (o.chat === false) facts.chat = false
    return Object.keys(facts).length > 0 ? facts : undefined
}

/** A session option (the engine offers `mode` and `model`). Non-select kinds are kept raw. */
export type ConfigOption =
    | {
          type: 'select'
          id: string
          name: string
          category?: string
          description?: string
          currentValue: string
          options: ConfigOptionChoice[]
      }
    | { type: 'unknown'; id: string; name: string; raw: unknown }

export function parseConfigOptions(r: Reader, value: unknown, path: string): ConfigOption[] {
    if (!Array.isArray(value)) return r.fail(path, 'an array')
    return value.map((item, i) => {
        const at = `${path}[${i}]`
        const o = r.obj(item, at)
        const id = r.str(o, 'id', at)
        const name = r.str(o, 'name', at)
        if (r.str(o, 'type', at) !== 'select') return { type: 'unknown', id, name, raw: item }
        const option: ConfigOption = {
            type: 'select',
            id,
            name,
            currentValue: r.str(o, 'currentValue', at),
            options: r.arr(o, 'options', at).map((choice, j) => {
                const c = r.obj(choice, `${at}.options[${j}]`)
                const entry: ConfigOptionChoice = {
                    value: r.str(c, 'value', `${at}.options[${j}]`),
                    name: r.str(c, 'name', `${at}.options[${j}]`),
                }
                const description = r.optStr(c, 'description', `${at}.options[${j}]`)
                if (description !== undefined) entry.description = description
                const facts = parseFacts(c._meta)
                if (facts) entry.facts = facts
                return entry
            }),
        }
        const category = r.optStr(o, 'category', at)
        const description = r.optStr(o, 'description', at)
        if (category !== undefined) option.category = category
        if (description !== undefined) option.description = description
        return option
    })
}
