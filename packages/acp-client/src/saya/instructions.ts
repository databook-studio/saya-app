import { Reader } from '../protocol/guards'

export const INSTRUCTIONS_GET_METHOD = '_saya/instructions/get'
export const INSTRUCTIONS_SET_METHOD = '_saya/instructions/set'

/** Your standing instructions, as the engine reads them each turn. */
export interface Instructions {
    file: string
    /** Empty when there is no file. */
    text: string
    /** Of the file as read; a save names it so a change made elsewhere is not lost. */
    digest: string
    maxBytes: number
    /** False when the user's settings keep the file out of requests. */
    enabled: boolean
}

export function parseInstructions(method: string, value: unknown): Instructions {
    const r = new Reader(method)
    const o = r.obj(value, 'result')
    return {
        file: r.str(o, 'file', 'result'),
        text: r.str(o, 'text', 'result'),
        digest: r.str(o, 'digest', 'result'),
        maxBytes: r.num(o, 'maxBytes', 'result'),
        enabled: o.enabled !== false,
    }
}
