import { afterEach, describe, expect, it, vi } from 'vitest'
import { keyLabel, revealLabel, systemOf } from './platform'

const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/130'
const LINUX = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15'

afterEach(() => {
    vi.restoreAllMocks()
    vi.resetModules()
})

describe('shortcut labels', () => {
    it('tells the three systems apart', () => {
        expect([MAC, WINDOWS, LINUX].map(systemOf)).toEqual(['mac', 'windows', 'linux'])
    })

    it('spells the keys out off the Mac, in the usual order', () => {
        expect(keyLabel('⇧⌘D', 'mac')).toBe('⇧⌘D')
        expect(keyLabel('⇧⌘D', 'windows')).toBe('Ctrl+Shift+D')
        expect(keyLabel('⌥⌘B', 'linux')).toBe('Ctrl+Alt+B')
        expect(keyLabel('⇧Enter', 'windows')).toBe('Shift+Enter')
        expect(keyLabel('⌃`', 'windows')).toBe('Ctrl+`')
        expect(keyLabel('⌘+', 'windows')).toBe('Ctrl+Plus')
        expect(keyLabel('↑ ↓', 'windows')).toBe('↑ ↓')
    })

    it('draws no Mac symbol anywhere in the shortcut lists on Windows', async () => {
        vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(WINDOWS)
        vi.resetModules()
        const { SHORTCUT_GROUPS } = await import('../components/shortcut-groups')
        const { KEYS } = await import('../frame/useShortcuts')
        const { HELP_KEYS } = await import('../composer/shortcuts')
        const shown = [
            ...SHORTCUT_GROUPS.flatMap(g => g.rows.map(r => r.keys)),
            ...Object.values(KEYS),
            HELP_KEYS,
        ]
        expect(shown.filter(k => /[⌘⇧⌥⌃]/.test(k))).toEqual([])
        expect(KEYS.newChat).toBe('Ctrl+N')
    })

    it('names the file manager on Windows', () => {
        expect(revealLabel('windows')).toBe('Show in Explorer')
        expect(revealLabel('mac')).toBe('Reveal in file manager')
    })
})
