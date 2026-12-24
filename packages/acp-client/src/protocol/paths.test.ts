import { describe, expect, it } from 'vitest'
import { parseSearchResult } from '../saya/search'
import { plainPath } from './paths'
import { parseSessionList } from './results'

describe('plainPath', () => {
    it('drops the Windows verbatim prefix and leaves every other path alone', () => {
        expect(plainPath('\\\\?\\C:\\Users\\me\\site')).toBe('C:\\Users\\me\\site')
        expect(plainPath('\\\\?\\UNC\\server\\share\\x')).toBe('\\\\server\\share\\x')
        for (const kept of ['C:\\a', '\\\\server\\share', '/work/a', '\\\\?\\Volume{1}\\x'])
            expect(plainPath(kept)).toBe(kept)
    })

    it('is applied to the folders the engine reports, so one folder is one folder', () => {
        const cwd = '\\\\?\\C:\\work'
        expect(parseSessionList({ sessions: [{ sessionId: 's', cwd }] })[0]!.cwd).toBe('C:\\work')
        const found = parseSearchResult({ hits: [{ sessionId: 's', cwd }], truncated: false })
        expect(found.hits[0]!.cwd).toBe('C:\\work')
    })
})
