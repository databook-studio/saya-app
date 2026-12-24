import { describe, expect, it } from 'vitest'
import { ProtocolError } from './errors'
import { parseMessage } from './jsonrpc'

describe('parseMessage', () => {
    it('classifies requests, notifications and responses', () => {
        expect(parseMessage('{"jsonrpc":"2.0","id":1,"method":"m","params":{"a":1}}')).toEqual({
            kind: 'request',
            id: 1,
            method: 'm',
            params: { a: 1 },
        })
        expect(parseMessage('{"jsonrpc":"2.0","id":"srv-1","method":"m"}')).toMatchObject({
            kind: 'request',
            id: 'srv-1',
        })
        expect(parseMessage('{"jsonrpc":"2.0","method":"n","params":[1]}')).toEqual({
            kind: 'notification',
            method: 'n',
            params: [1],
        })
        expect(parseMessage('{"jsonrpc":"2.0","id":2,"result":{"ok":true}}')).toEqual({
            kind: 'response',
            id: 2,
            result: { ok: true },
        })
    })

    it('parses error responses, including a null id', () => {
        expect(
            parseMessage(
                '{"jsonrpc":"2.0","id":3,"error":{"code":-32602,"message":"bad","data":1}}'
            )
        ).toEqual({ kind: 'response', id: 3, error: { code: -32602, message: 'bad', data: 1 } })
        expect(
            parseMessage('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"parse"}}')
        ).toMatchObject({ kind: 'response', id: null })
    })

    it.each([
        ['not json', '{nope'],
        ['not an object', '[1,2]'],
        ['wrong version', '{"jsonrpc":"1.0","id":1,"result":1}'],
        ['no method or id', '{"jsonrpc":"2.0"}'],
        ['bad id type', '{"jsonrpc":"2.0","id":true,"method":"m"}'],
        ['response without result or error', '{"jsonrpc":"2.0","id":1}'],
        ['error without code', '{"jsonrpc":"2.0","id":1,"error":{"message":"m"}}'],
        ['non-string method', '{"jsonrpc":"2.0","id":1,"method":5}'],
    ])('rejects %s', (_name, line) => {
        expect(() => parseMessage(line)).toThrow(ProtocolError)
    })
})
