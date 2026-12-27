import { useEffect } from 'react'
import { systemOf, type System } from '../utils/platform'

const MODIFIER_NAMES: Record<string, Partial<Record<System, string>> & { mac: string }> = {
    Control: { mac: '⌃', windows: 'Ctrl', linux: 'Ctrl' },
    Alt: { mac: '⌥', windows: 'Alt', linux: 'Alt' },
    Shift: { mac: '⇧', windows: 'Shift', linux: 'Shift' },
    Super: { mac: '⌘', windows: 'Win', linux: 'Super' },
}

const ARROWS: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
}

/** A shortcut in the host's spelling (`Control+Alt+KeyJ`), as this system writes it. */
export function shortcutLabel(shortcut: string, system: System = systemOf()): string {
    const parts = shortcut.split('+').map(part => {
        const held = MODIFIER_NAMES[part]
        if (held) return held[system] ?? part
        if (ARROWS[part]) return system === 'mac' ? ARROWS[part] : part.replace('Arrow', '')
        return part.replace(/^(Key|Digit)(?=.$)/, '')
    })
    return parts.join(system === 'mac' ? '' : '+')
}

/** The combination a key press stands for, or null while only modifiers are held. */
function combination(event: KeyboardEvent): string | null {
    if (/^(Control|Alt|Shift|Meta|OS)/.test(event.code) || event.code === '') return null
    const held = [
        event.ctrlKey && 'Control',
        event.altKey && 'Alt',
        event.shiftKey && 'Shift',
        event.metaKey && 'Super',
    ].filter(Boolean)
    return [...held, event.code].join('+')
}

/**
 * Catches the next combination before anything else on the page hears it, so Escape ends the
 * recording and not the window around it. `done(null)` means cancelled.
 */
export function useRecorder(recording: boolean, done: (shortcut: string | null) => void) {
    useEffect(() => {
        if (!recording) return
        const onKey = (event: KeyboardEvent) => {
            // Tab still moves between the buttons.
            if (event.code === 'Tab') return
            const onButton = event.target instanceof HTMLButtonElement
            if (onButton && (event.code === 'Enter' || event.code === 'Space')) {
                if (!event.ctrlKey && !event.altKey && !event.metaKey) return
            }
            event.preventDefault()
            event.stopImmediatePropagation()
            if (event.code === 'Escape' || event.key === 'Escape') return done(null)
            const next = combination(event)
            if (next) done(next)
        }
        window.addEventListener('keydown', onKey, true)
        return () => window.removeEventListener('keydown', onKey, true)
    }, [recording, done])
}
