import { describe, expect, it } from 'vitest'
import { blockText, toolOutputText } from './content'

describe('content text', () => {
    it('describes every block kind as plain text', () => {
        expect(blockText({ type: 'text', text: 'a' })).toBe('a')
        expect(blockText({ type: 'resource_link', uri: 'file:///x', name: 'x.md' })).toBe('x.md')
        expect(
            blockText({ type: 'resource_link', uri: 'file:///x', name: 'x.md', title: 'The file' })
        ).toBe('The file')
        expect(blockText({ type: 'resource', resource: { uri: 'file:///x', text: 'body' } })).toBe(
            'body'
        )
        expect(blockText({ type: 'resource', resource: { uri: 'file:///x', blob: 'AAAA' } })).toBe(
            'file:///x'
        )
        expect(blockText({ type: 'audio', data: 'AAAA', mimeType: 'audio/wav' })).toBe(
            'Audio (not shown)'
        )
        expect(blockText({ type: 'unknown', raw: {} })).toBe('')
    })

    it('joins the text of a tool call and notes terminals it cannot show', () => {
        const text = toolOutputText([
            { type: 'content', content: { type: 'text', text: 'one' } },
            { type: 'content', content: { type: 'unknown', raw: {} } },
            { type: 'diff', path: 'p', oldText: null, newText: 'n' },
            { type: 'terminal', terminalId: 't' },
            { type: 'unknown', raw: {} },
        ])
        expect(text).toBe('one\nTerminal output is not available here.')
    })
})
