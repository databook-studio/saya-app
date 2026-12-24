import { describe, expect, it } from 'vitest'
import { parsePreviewUrl } from './preview-url'

const ok = (input: string) => {
    const result = parsePreviewUrl(input)
    expect(result.ok, input).toBe(true)
    return result.ok ? result.url : ''
}
const refused = (input: string) => expect(parsePreviewUrl(input).ok, input).toBe(false)

describe('parsePreviewUrl', () => {
    it('accepts http addresses on this computer', () => {
        for (const input of [
            'http://localhost',
            'http://localhost:3000/',
            'http://localhost:5173/app?x=1#top',
            'http://127.0.0.1:8080',
            'http://[::1]:9000/',
            'http://[0:0:0:0:0:0:0:1]:9000/',
            'http://app.localhost:3000',
            'HTTP://LOCALHOST:3000/',
            'http://0x7f.0.0.1:3000/',
        ])
            ok(input)
    })

    it('adds http:// to a bare local address', () => {
        expect(ok('localhost:3000')).toBe('http://localhost:3000/')
        expect(ok(' 127.0.0.1:8080/x ')).toBe('http://127.0.0.1:8080/x')
        expect(ok('[::1]:3000')).toBe('http://[::1]:3000/')
        expect(ok('app.localhost')).toBe('http://app.localhost/')
        expect(ok('LOCALHOST')).toBe('http://localhost/')
    })

    it('refuses look-alike hosts', () => {
        for (const input of [
            'http://localhost.evil.com',
            'localhost.evil.com:3000',
            'http://evil.com/localhost',
            'http://evil.com?u=http://localhost',
            'http://notlocalhost',
            'http://localhost.',
            'http://127.0.0.1.evil.com',
            'http://127.0.0.2:3000',
            'http://0.0.0.0:3000',
            'http://[::2]:3000',
            'http://192.168.1.5:3000',
            'example.com',
        ])
            refused(input)
    })

    it('refuses credentials that hide the real host', () => {
        for (const input of [
            'http://127.0.0.1@evil.com',
            'http://localhost@evil.com/',
            'http://localhost:3000@evil.com/',
            'http://user:pass@localhost:3000/',
            'http://user@localhost/',
            'localhost@evil.com',
        ])
            refused(input)
    })

    it('refuses other schemes', () => {
        for (const input of [
            'https://localhost:3000',
            'javascript:alert(1)',
            'JAVASCRIPT:alert(1)',
            'file:///etc/passwd',
            'file://localhost/etc/passwd',
            'data:text/html,<script>1</script>',
            'blob:http://localhost/x',
            'ftp://localhost',
            'ws://localhost:3000',
            'tauri://localhost',
            'about:blank',
            'view-source:http://localhost',
        ])
            refused(input)
    })

    it('refuses empty, unreadable and over-long input', () => {
        for (const input of ['', '   ', 'not a url', '//localhost', '/path']) refused(input)
        refused(`http://localhost/${'a'.repeat(2048)}`)
    })

    it('says what is allowed without repeating the address', () => {
        const result = parsePreviewUrl('http://secret-host.example/?token=abc')
        expect(result.ok).toBe(false)
        if (!result.ok) {
            expect(result.message).toMatch(/localhost/)
            expect(result.message).not.toMatch(/secret|token/)
        }
    })
})

describe("the app's own hosts", () => {
    it.each([
        'tauri.localhost',
        'http://ipc.localhost/x',
        'asset.localhost:80',
        'a.tauri.localhost',
    ])('refuses %s', address => expect(parsePreviewUrl(address).ok).toBe(false))
})
