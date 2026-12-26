/**
 * The webview on Windows and Linux keeps a browser's habits: reload keys and the page menu's
 * Refresh drop the whole screen, others open print or history over it. None of those is the
 * app's, so they are stopped. The app's own shortcuts are left to their handlers.
 */

/** Ctrl with these, whether or not Shift is held. */
const WITH_CTRL = new Set(['KeyR', 'F5', 'KeyG'])
/** Ctrl with these only: with Shift they are the app's (preview, jobs). */
const CTRL_ONLY = new Set(['KeyP', 'KeyU', 'KeyH', 'KeyJ', 'KeyS'])
const ALONE = new Set(['F3', 'F5', 'F7'])

function browserKey(event: KeyboardEvent): boolean {
    if (ALONE.has(event.code)) return true
    if (!event.ctrlKey || event.altKey) return false
    return WITH_CTRL.has(event.code) || (!event.shiftKey && CTRL_ONLY.has(event.code))
}

const forText = (target: EventTarget | null): boolean =>
    (target instanceof Element &&
        target.closest('input, textarea, [contenteditable="true"]') !== null) ||
    Boolean(window.getSelection()?.toString())

/** The page's own menu offers to load the page again, on every system. */
export function guardPageMenu(): () => void {
    const menu = (event: MouseEvent) => {
        if (!forText(event.target)) event.preventDefault()
    }
    window.addEventListener('contextmenu', menu)
    return () => window.removeEventListener('contextmenu', menu)
}

export function guardBrowserKeys(): () => void {
    const key = (event: KeyboardEvent) => {
        if (browserKey(event)) event.preventDefault()
    }
    window.addEventListener('keydown', key)
    const showMenu = guardPageMenu()
    return () => {
        window.removeEventListener('keydown', key)
        showMenu()
    }
}
