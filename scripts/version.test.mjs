import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const json = path => JSON.parse(read(path))

/** The one place the version is written. */
const { version } = json('apps/desktop/package.json')

describe('one version everywhere', () => {
    it('the shell takes it from the desktop package', () => {
        expect(version).toBe('0.1.0')
        expect(json('apps/desktop/src-tauri/tauri.conf.json').version).toBe('../package.json')
    })

    it.each(['package.json', 'packages/ui/package.json', 'packages/acp-client/package.json'])(
        '%s follows',
        path => expect(json(path).version).toBe(version)
    )

    it('the Rust crate and its lock follow', () => {
        const [, crate] = /^version = "(.*)"$/m.exec(read('apps/desktop/src-tauri/Cargo.toml'))
        expect(crate).toBe(version)
        const lock = read('apps/desktop/src-tauri/Cargo.lock')
        const [, locked] = /name = "saya-desktop"\r?\nversion = "(.*)"/.exec(lock)
        expect(locked).toBe(version)
    })

    it('the npm lock follows', () => {
        const { version: root, packages } = json('package-lock.json')
        const own = ['', 'apps/desktop', 'packages/ui', 'packages/acp-client']
        expect([root, ...own.map(key => packages[key].version)]).toEqual(Array(5).fill(version))
    })
})
