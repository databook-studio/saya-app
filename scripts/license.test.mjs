import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const json = path => JSON.parse(read(path))

/** SAYA is under the Apache License 2.0, and every place that names a licence says so. */
describe('the licence', () => {
    it('is the full Apache 2.0 text', () => {
        const text = read('LICENSE')
        expect(text).toMatch(/^\s*Apache License\s+Version 2\.0, January 2004/)
        expect(text).toContain('END OF TERMS AND CONDITIONS')
        expect(text).toContain('APPENDIX: How to apply the Apache License to your work.')
        expect(text).not.toMatch(/all rights reserved/i)
    })

    it.each([
        'package.json',
        'apps/desktop/package.json',
        'packages/ui/package.json',
        'packages/acp-client/package.json',
    ])('is named by %s and by its lock entry', path => {
        expect(json(path).license).toBe('Apache-2.0')
        const key = path === 'package.json' ? '' : path.replace('/package.json', '')
        expect(json('package-lock.json').packages[key].license).toBe('Apache-2.0')
    })

    it('is named by the crate and the bundle, which keeps the copyright line', () => {
        expect(read('apps/desktop/src-tauri/Cargo.toml')).toMatch(/^license = "Apache-2\.0"$/m)
        const { bundle } = json('apps/desktop/src-tauri/tauri.conf.json')
        expect(bundle.license).toBe('Apache-2.0')
        expect(bundle.copyright).toBe('Copyright © 2026 DataBook Studio')
    })

    it('is what the README tells a visitor', () => {
        expect(read('README.md')).toMatch(/Apache License 2\.0/)
    })
})
