import { describe, expect, it } from 'vitest'
import { ProtocolError } from '../protocol/errors'
import { validateContext, type ContextItem } from './context'

const ok: ContextItem = {
    kind: 'selection',
    label: 'Sel',
    text: 'x',
    language: 'sql',
    source: 'a#1',
}

describe('validateContext', () => {
    it('accepts every kind, with or without the optional fields', () => {
        expect(() =>
            validateContext([
                ok,
                { kind: 'cell', label: 'c', text: '' },
                { kind: 'table', label: 't', text: 't' },
                { kind: 'text', label: 'x', text: 'x' },
            ])
        ).not.toThrow()
        expect(() => validateContext([])).not.toThrow()
    })

    it.each([
        ['a non-object', 'x'],
        ['an unknown kind', { ...ok, kind: 'file' }],
        ['an empty label', { ...ok, label: '' }],
        ['a missing label', { kind: 'text', text: 'x' }],
        ['non-string text', { ...ok, text: 4 }],
        ['a non-string language', { ...ok, language: 3 }],
        ['a non-string source', { ...ok, source: 3 }],
    ])('rejects %s, naming the item path', (_name, item) => {
        expect(() => validateContext([item as never])).toThrow(ProtocolError)
        expect(() => validateContext([ok, item as never])).toThrow(/context\[1\]/)
    })
})
