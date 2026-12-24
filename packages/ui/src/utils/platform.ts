export type System = 'mac' | 'windows' | 'linux'

/** WebView2 says "Windows NT", WebKitGTK says "X11"; the Mac webview says neither. */
export function systemOf(userAgent: string = navigator.userAgent): System {
    if (/Windows NT/.test(userAgent)) return 'windows'
    return /X11;/.test(userAgent) ? 'linux' : 'mac'
}

/** What this system calls itself and its tray, for text the user reads. */
export function machineWords(userAgent: string = navigator.userAgent) {
    return systemOf(userAgent) === 'mac'
        ? { machine: 'Mac', tray: 'menu bar' }
        : { machine: 'computer', tray: 'system tray' }
}

const MODIFIERS = [
    ['Ctrl', '⌃⌘'],
    ['Alt', '⌥'],
    ['Shift', '⇧'],
] as const

/**
 * A shortcut as this system writes it. Shortcuts are stated once, in Mac symbols; elsewhere
 * they read "Ctrl+Shift+D".
 */
export function keyLabel(mac: string, system: System = systemOf()): string {
    const [, symbols = '', key = ''] = /^([⌃⌥⇧⌘]*)(.*)$/.exec(mac) ?? []
    if (system === 'mac' || symbols === '') return mac
    const held = MODIFIERS.filter(([, marks]) => [...marks].some(m => symbols.includes(m)))
    return [...held.map(([name]) => name), key === '+' ? 'Plus' : key].join('+')
}

export const revealLabel = (system: System = systemOf()): string =>
    system === 'windows' ? 'Show in Explorer' : 'Reveal in file manager'
