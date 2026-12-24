import { describe, expect, it } from 'vitest'
import { joinPath, relativeTo } from './paths'

describe('joinPath', () => {
    it('joins with the separator the folder already uses', () => {
        expect(joinPath('/work/site/', 'src/a.ts')).toBe('/work/site/src/a.ts')
        expect(joinPath('C:\\work\\site', 'src/a.ts')).toBe('C:\\work\\site\\src\\a.ts')
        expect(joinPath('\\\\server\\share\\', 'a.ts')).toBe('\\\\server\\share\\a.ts')
    })
})

describe('relativeTo', () => {
    it('shows a path inside the folder relative to it, whatever the separators', () => {
        expect(relativeTo('/work/site/src/a.ts', '/work/site')).toBe('src/a.ts')
        expect(relativeTo('C:\\Work\\Site\\src\\a.ts', 'c:\\work\\site')).toBe('src/a.ts')
        expect(relativeTo('C:/work/site/a.ts', 'C:\\work\\site\\')).toBe('a.ts')
        expect(relativeTo('\\\\?\\C:\\work\\site\\a.ts', 'C:\\work\\site')).toBe('a.ts')
    })

    it('leaves other paths as they are, and keeps case where case matters', () => {
        expect(relativeTo('/Work/a.ts', '/work')).toBe('/Work/a.ts')
        expect(relativeTo('C:\\other\\a.ts', 'C:\\work')).toBe('C:\\other\\a.ts')
        expect(relativeTo('src/a.ts', undefined)).toBe('src/a.ts')
    })
})
