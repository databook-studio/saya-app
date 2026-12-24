import { describe, expect, it } from 'vitest'
import { browserOwns } from './terminal-keys'

const key = (code: string, more: Partial<KeyboardEvent> = {}) => ({
    type: 'keydown',
    code,
    ctrlKey: true,
    shiftKey: false,
    altKey: false,
    ...more,
})

describe('copy and paste in the terminal', () => {
    it('leaves Ctrl+V to paste and Ctrl+C to copy a selection, off the Mac', () => {
        expect(browserOwns(key('KeyV'), false, 'windows')).toBe(true)
        expect(browserOwns(key('KeyV', { shiftKey: true }), false, 'linux')).toBe(true)
        expect(browserOwns(key('KeyC'), true, 'windows')).toBe(true)
    })

    it('keeps Ctrl+C as the interrupt with nothing selected, and every other key', () => {
        expect(browserOwns(key('KeyC'), false, 'windows')).toBe(false)
        expect(browserOwns(key('KeyR'), true, 'windows')).toBe(false)
        expect(browserOwns(key('KeyV', { altKey: true }), false, 'windows')).toBe(false)
        expect(browserOwns(key('KeyV', { ctrlKey: false }), false, 'windows')).toBe(false)
    })

    it('changes nothing on the Mac, where Ctrl belongs to the shell', () => {
        expect(browserOwns(key('KeyV'), false, 'mac')).toBe(false)
        expect(browserOwns(key('KeyC'), true, 'mac')).toBe(false)
    })
})
