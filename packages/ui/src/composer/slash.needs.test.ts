import { describe, expect, it } from 'vitest'
import { offered } from './slash'

const marked = [
    { name: 'review', description: '', needs: 'git' as const },
    { name: 'init', description: '', needs: 'folder' as const },
    { name: 'compact', description: '' },
]
const names = (list: readonly { name: string }[]) => list.map(c => c.name)

describe('commands that need a folder', () => {
    it('follows the engine’s marks', () => {
        const at = (noFolder: boolean, noGit: boolean) => names(offered(marked, noFolder, noGit))
        expect(at(false, false)).toEqual(['review', 'init', 'compact'])
        expect(at(false, true)).toEqual(['init', 'compact'])
        expect(at(true, false)).toEqual(['compact'])
    })

    it('knows 0.5.11’s two by name', () => {
        const old = ['commit', 'pr', 'compact'].map(name => ({ name, description: '' }))
        expect(names(offered(old, true, false))).toEqual(['compact'])
    })
})
