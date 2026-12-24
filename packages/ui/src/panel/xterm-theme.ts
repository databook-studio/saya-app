import { systemOf } from '../utils/platform'
const cssVar = (name: string, fallback: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback

/** The terminal's colours, read from the shell's design tokens so light and dark both match. */
export function xtermOptions(scale = 1) {
    const ink = cssVar('--saya-text-primary', '#1a1a1a')
    return {
        fontFamily: cssVar('--saya-font-mono', 'monospace'),
        fontSize: Math.round(13 * scale),
        cursorBlink: true,
        scrollback: 5000,
        // The Windows pseudo console wraps lines itself; xterm has to know, or a resize garbles.
        ...(systemOf() === 'windows' ? { windowsPty: { backend: 'conpty' as const } } : {}),
        theme: {
            background: cssVar('--saya-bg-primary', '#ffffff'),
            foreground: ink,
            cursor: ink,
            selectionBackground: cssVar('--saya-accent-subtle', '#cfdcf5'),
        },
    }
}
