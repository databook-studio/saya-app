import { useCallback, useEffect, useRef, useState } from 'react'
import { machineWords, systemOf, type System } from '../utils/platform'

export interface ReachStatus {
    /** False where the system gives apps no global shortcut (Linux under Wayland). */
    shortcutAvailable: boolean
    shortcut: string | null
    /** False when one is saved and the system would not give it. */
    shortcutWorking: boolean
    suggested: string
    /** `blocked`: switched off in the system's settings. Null: an entry would not work here. */
    login: 'off' | 'on' | 'blocked' | null
}

/** The system-wide shortcut and the login entry. The host owns both. */
export interface ReachHost {
    status(): Promise<ReachStatus>
    setShortcut(shortcut: string | null): Promise<ReachStatus>
    setOpenAtLogin(enabled: boolean): Promise<ReachStatus>
}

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

const messageOf = (error: unknown) =>
    typeof error === 'object' && error && 'message' in error
        ? String(error.message)
        : 'That did not work.'

/** Catches the next combination before anything else on the page hears it. */
function useRecorder(recording: boolean, done: (shortcut: string | null) => void) {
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

export function ReachSettings({ host }: { host: ReachHost }) {
    const [status, setStatus] = useState<ReachStatus>()
    const [recording, setRecording] = useState(false)
    const [error, setError] = useState<string>()

    // The system's own settings can change either one while SAYA is in the background.
    useEffect(() => {
        let gone = false
        const read = () =>
            void host.status().then(
                next => !gone && setStatus(next),
                () => undefined
            )
        read()
        window.addEventListener('focus', read)
        return () => {
            gone = true
            window.removeEventListener('focus', read)
        }
    }, [host])

    const change = useCallback((request: Promise<ReachStatus>) => {
        setError(undefined)
        void request.then(setStatus, failure => setError(messageOf(failure)))
    }, [])

    const choose = useCallback(
        (shortcut: string) => {
            if (!/(Control|Alt|Super)\+/.test(shortcut)) {
                setError('Hold at least one modifier key besides Shift.')
                return
            }
            setRecording(false)
            change(host.setShortcut(shortcut))
        },
        [host, change]
    )
    const recorded = useCallback(
        (shortcut: string | null) => (shortcut ? choose(shortcut) : setRecording(false)),
        [choose]
    )
    useRecorder(recording, recorded)
    // The switch turned on: the keyboard goes to the suggestion, not back to the top.
    const suggestion = useRef<HTMLButtonElement>(null)
    useEffect(() => {
        if (recording) suggestion.current?.focus()
    }, [recording])

    if (!status) return null
    const { shortcut, shortcutAvailable, login } = status
    const words = machineWords()
    return (
        <>
            <div className="saya-field">
                <label className="saya-field-main">
                    <span className="saya-field-label">Open from anywhere</span>
                    <input
                        type="checkbox"
                        role="switch"
                        checked={shortcut !== null}
                        disabled={!shortcutAvailable}
                        onChange={event => {
                            setError(undefined)
                            if (event.target.checked) setRecording(true)
                            else {
                                setRecording(false)
                                if (shortcut !== null) change(host.setShortcut(null))
                            }
                        }}
                    />
                </label>
                <p className="saya-field-hint">
                    {shortcutAvailable
                        ? 'A keyboard shortcut that brings SAYA up from any app, and hides it again.'
                        : 'Not available on this system: under Wayland an app cannot have a shortcut that works everywhere.'}
                </p>
                {recording ? (
                    <p className="saya-field-hint" role="status">
                        Press the keys you want, or Escape to cancel.{' '}
                        <button
                            type="button"
                            className="saya-btn"
                            ref={suggestion}
                            onClick={() => choose(status.suggested)}
                        >
                            {`Use ${shortcutLabel(status.suggested)}`}
                        </button>{' '}
                        <button type="button" className="saya-btn" onClick={() => recorded(null)}>
                            Cancel
                        </button>
                    </p>
                ) : (
                    shortcut !== null &&
                    shortcutAvailable && (
                        <p className="saya-field-hint">
                            <kbd>{shortcutLabel(shortcut)}</kbd>{' '}
                            <button
                                type="button"
                                className="saya-btn"
                                onClick={() => {
                                    setError(undefined)
                                    setRecording(true)
                                }}
                            >
                                Change shortcut
                            </button>
                        </p>
                    )
                )}
                {shortcut !== null && shortcutAvailable && !status.shortcutWorking && (
                    <p className="saya-field-hint" role="alert">
                        This shortcut is not working: something else has it. Choose another.
                    </p>
                )}
                {error && (
                    <p className="saya-field-hint" role="alert">
                        {error}
                    </p>
                )}
            </div>
            <div className="saya-field">
                <label className="saya-field-main">
                    <span className="saya-field-label">Open at login</span>
                    <input
                        type="checkbox"
                        role="switch"
                        checked={login === 'on'}
                        disabled={login === null}
                        onChange={event => change(host.setOpenAtLogin(event.target.checked))}
                    />
                </label>
                <p className="saya-field-hint">
                    {login === null
                        ? 'Move SAYA to your Applications folder to use this.'
                        : `Start SAYA when you log in. It starts without a window if it is shown in the ${words.tray}.`}
                </p>
                {login === 'blocked' && (
                    <p className="saya-field-hint">
                        Turned off in your system settings. Turn it on there.
                    </p>
                )}
            </div>
        </>
    )
}
