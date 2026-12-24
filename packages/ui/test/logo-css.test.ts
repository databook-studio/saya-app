// @vitest-environment node
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const theme = new URL('../src/theme/', import.meta.url)
const read = (name: string) => readFileSync(new URL(name, theme), 'utf8')

describe('the logo stylesheet', () => {
    it('has a light and a dark drawing for both shapes, wherever the theme comes from', () => {
        const css = read('logo.css')
        const drawings = [...css.matchAll(/url\('(\.\/logo\/[^']+)'\)/g)].map(m => m[1] as string)
        for (const path of drawings) expect(existsSync(new URL(path, theme)), path).toBe(true)
        expect(new Set(drawings).size).toBe(4)
        expect(css).toContain("[data-theme='dark']")
        expect(css).toContain('@media (prefers-color-scheme: dark)')
        expect(read('index.css')).toContain("'./logo.css'")
    })
})
