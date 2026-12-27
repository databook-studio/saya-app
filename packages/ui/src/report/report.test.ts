import { RpcError } from '@saya/acp-client'
import { describe, expect, it } from 'vitest'
import { engineKind, reportText, turnKind } from './report'

describe('report a problem', () => {
    it('lists the versions, the system and the kind of the last error, and leaves the rest empty', () => {
        expect(
            reportText({
                appVersion: '0.1.1',
                build: 'release',
                engineVersion: '0.5.11',
                engineCommit: 'abc1234',
                system: 'macOS 15.2 (aarch64)',
                lastError: 'The provider could not be reached',
            })
        ).toBe(
            'What happened:\n\n\n' +
                'SAYA 0.1.1 (release)\n' +
                'Engine 0.5.11 (abc1234)\n' +
                'System: macOS 15.2 (aarch64)\n' +
                'Last error: The provider could not be reached\n'
        )
    })

    it('says what it does not know', () => {
        const text = reportText({})
        expect(text).toContain('SAYA version unknown')
        expect(text).toContain('Engine version unknown')
        expect(text).toContain('System: unknown')
        expect(text).toContain('Last error: none seen')
    })

    it('names an error in our own words, whatever the message said', () => {
        const secret = '/home/me/secret.txt MY_API_KEY http://10.0.0.1'
        const words = [
            turnKind('key_rejected'),
            turnKind(undefined),
            engineKind({ state: 'crashed', message: secret }),
            engineKind({ state: 'error', message: new RpcError('x', 1, secret).message }),
        ]
        expect(words).toEqual([
            'The provider refused the key',
            'A reply failed',
            'The engine stopped',
            'The engine reported a problem',
        ])
        expect(engineKind({ state: 'starting' })).toBeUndefined()
        expect(engineKind({ state: 'ready' } as never)).toBeUndefined()
    })
})
