import { describe, expect, it } from 'vitest'
import { initializeParams } from './client-params'
import type { Transport } from './transport/types'

const transport = {} as Transport
const meta = (generateTitles?: boolean) =>
    initializeParams({
        transport,
        ...(generateTitles === undefined ? {} : { generateTitles }),
    }).clientCapabilities

describe('asking for written titles', () => {
    it('is declared at initialize only when asked', () => {
        expect(meta(true)).toEqual({ _meta: { saya: { generateTitles: true } } })
        expect(meta(false)).toEqual({})
        expect(meta()).toEqual({})
    })
})
