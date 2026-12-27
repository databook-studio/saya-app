import { afterEach, describe, expect, it } from 'vitest'
import { guardBrowserKeys, guardPageMenu } from './browser-keys'

let stop = () => {}
afterEach(() => {
    stop()
    document.body.innerHTML = ''
})

const press = (code: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { code, cancelable: true, bubbles: true, ...more })
    window.dispatchEvent(event)
    return event.defaultPrevented
}
const menu = (target: Element) => {
    const event = new MouseEvent('contextmenu', { cancelable: true, bubbles: true })
    target.dispatchEvent(event)
    return event.defaultPrevented
}

describe('guardBrowserKeys', () => {
    it('stops the keys that would reload, print or leave the page', () => {
        stop = guardBrowserKeys()
        expect(press('F5')).toBe(true)
        expect(press('F5', { ctrlKey: true })).toBe(true)
        for (const code of ['KeyR', 'KeyP', 'KeyU', 'KeyH', 'KeyJ', 'KeyS', 'KeyG'])
            expect(press(code, { ctrlKey: true }), code).toBe(true)
        expect(press('KeyR', { ctrlKey: true, shiftKey: true })).toBe(true)
        expect(press('F3')).toBe(true)
        expect(press('F7')).toBe(true)
    })

    it("leaves the app's own shortcuts and ordinary typing alone", () => {
        stop = guardBrowserKeys()
        for (const code of ['KeyN', 'KeyF', 'KeyK', 'KeyB', 'KeyC', 'KeyV', 'Comma'])
            expect(press(code, { ctrlKey: true }), code).toBe(false)
        expect(press('KeyP', { ctrlKey: true, shiftKey: true })).toBe(false)
        expect(press('KeyJ', { ctrlKey: true, shiftKey: true })).toBe(false)
        expect(press('KeyR')).toBe(false)
    })

    it('hides only the menu where the keys are not a browser’s', () => {
        stop = guardPageMenu()
        document.body.innerHTML = '<p>words</p>'
        expect(menu(document.querySelector('p')!)).toBe(true)
        expect(press('F5')).toBe(false)
    })

    it('hides the page menu, which offers Refresh, but not the one for text', () => {
        stop = guardBrowserKeys()
        document.body.innerHTML = '<p>words</p><textarea></textarea>'
        expect(menu(document.querySelector('p')!)).toBe(true)
        expect(menu(document.querySelector('textarea')!)).toBe(false)
    })
})
