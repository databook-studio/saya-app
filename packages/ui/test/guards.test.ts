import { describe, expect, it } from 'vitest'

// Source-level guards for the rules that cannot be seen in a rendered test.
const sources = import.meta.glob(
    ['../src/**/*.{ts,tsx}', '!../src/**/*.test.{ts,tsx}', '!../src/dev/**'],
    {
        query: '?raw',
        import: 'default',
        eager: true,
    }
) as Record<string, string>

const find = (pattern: RegExp) =>
    Object.entries(sources).flatMap(([file, text]) => (pattern.test(text) ? [file] : []))

describe('source guards', () => {
    it('scans the sources', () => {
        expect(Object.keys(sources).length).toBeGreaterThan(20)
    })

    it('never sets HTML from strings', () => {
        expect(find(/dangerouslySetInnerHTML|\.innerHTML|insertAdjacentHTML|rehype-raw/)).toEqual(
            []
        )
    })

    it('imports nothing from Tauri, Node or app code', () => {
        expect(
            find(/from\s+['"](@tauri-apps\/|node:|fs['"]|path['"]|child_process|@saya\/desktop)/)
        ).toEqual([])
    })

    it('spells the product one way', () => {
        expect(find(/\bSaya\b/)).toEqual([])
    })

    it('has no database surface', () => {
        expect(find(/\b(sql-formatter|monaco|DataGrid|ResultGrid|SchemaTree)\b/)).toEqual([])
    })

    it('never mentions a way to skip approvals in code that offers choices', () => {
        const offered = Object.entries(sources).filter(([file]) =>
            /components\/(Approval|ModelMode)/.test(file)
        )
        for (const [, text] of offered)
            expect(text).not.toMatch(/auto-?approve|always allow|bypassPermissions/i)
    })

    it('has no literal colours or raw z-index in components', () => {
        const components = Object.entries(sources).filter(([file]) => file.endsWith('.tsx'))
        for (const [, text] of components) {
            expect(text).not.toMatch(/#[0-9a-fA-F]{3,6}\b/)
            expect(text).not.toMatch(/z-\[/)
        }
    })
})
