import { describe, expect, it } from 'vitest'
import { parseContentBlock, parseLocations, parseToolContent } from './content'
import { ProtocolError } from './errors'
import { Reader } from './guards'

const r = new Reader('test')

describe('parseContentBlock', () => {
    it('parses text, image, audio', () => {
        expect(parseContentBlock(r, { type: 'text', text: 'a' }, 'b')).toEqual({
            type: 'text',
            text: 'a',
        })
        expect(
            parseContentBlock(
                r,
                { type: 'image', data: 'AA', mimeType: 'image/png', uri: 'u' },
                'b'
            )
        ).toEqual({
            type: 'image',
            data: 'AA',
            mimeType: 'image/png',
            uri: 'u',
        })
        expect(
            parseContentBlock(r, { type: 'image', data: 'AA', mimeType: 'image/png' }, 'b')
        ).toEqual({
            type: 'image',
            data: 'AA',
            mimeType: 'image/png',
        })
        expect(
            parseContentBlock(r, { type: 'audio', data: 'AA', mimeType: 'audio/wav' }, 'b')
        ).toMatchObject({
            type: 'audio',
        })
    })

    it('parses resource links with every optional field, and bare ones', () => {
        expect(
            parseContentBlock(
                r,
                {
                    type: 'resource_link',
                    uri: 'file:///a',
                    name: 'a',
                    title: 't',
                    description: 'd',
                    mimeType: 'text/plain',
                    size: 3,
                },
                'b'
            )
        ).toEqual({
            type: 'resource_link',
            uri: 'file:///a',
            name: 'a',
            title: 't',
            description: 'd',
            mimeType: 'text/plain',
            size: 3,
        })
        expect(parseContentBlock(r, { type: 'resource_link', uri: 'u', name: 'n' }, 'b')).toEqual({
            type: 'resource_link',
            uri: 'u',
            name: 'n',
        })
    })

    it('parses embedded resources', () => {
        expect(
            parseContentBlock(
                r,
                { type: 'resource', resource: { uri: 'u', text: 'x', mimeType: 'text/plain' } },
                'b'
            )
        ).toEqual({ type: 'resource', resource: { uri: 'u', text: 'x', mimeType: 'text/plain' } })
        expect(
            parseContentBlock(r, { type: 'resource', resource: { uri: 'u', blob: 'QQ==' } }, 'b')
        ).toEqual({
            type: 'resource',
            resource: { uri: 'u', blob: 'QQ==' },
        })
    })

    it('keeps an unknown block raw and rejects broken known ones', () => {
        expect(parseContentBlock(r, { type: 'hologram', x: 1 }, 'b')).toEqual({
            type: 'unknown',
            raw: { type: 'hologram', x: 1 },
        })
        expect(() => parseContentBlock(r, { type: 'image', data: 'AA' }, 'b')).toThrow(
            ProtocolError
        )
        expect(() => parseContentBlock(r, { type: 'resource', resource: {} }, 'b')).toThrow(
            ProtocolError
        )
        expect(() => parseContentBlock(r, 'text', 'b')).toThrow(ProtocolError)
    })
})

describe('parseToolContent and parseLocations', () => {
    it('accepts a diff with an old text and a terminal', () => {
        expect(
            parseToolContent(r, { type: 'diff', path: 'p', oldText: 'o', newText: 'n' }, 'c')
        ).toEqual({
            type: 'diff',
            path: 'p',
            oldText: 'o',
            newText: 'n',
        })
        expect(parseToolContent(r, { type: 'terminal', terminalId: 't' }, 'c')).toEqual({
            type: 'terminal',
            terminalId: 't',
        })
    })

    it('returns undefined for absent locations', () => {
        expect(parseLocations(r, undefined, 'l')).toBeUndefined()
    })
})
