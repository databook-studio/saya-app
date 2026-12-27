import { useCallback, useEffect, useRef, useState } from 'react'
import { machineWords, systemOf, type System } from '../utils/platform'
import { KeepRunningRow, type TrayChoice } from './KeepRunningRow'
import { Group, StatusText, SwitchRow } from './kit'
import { shortcutLabel, useRecorder } from './shortcut-recorder'

export { shortcutLabel }

export interface ReachStatus {
    /** False where the system gives apps no global shortcut (Linux under Wayland). */
    shortcutAvailable: boolean
    shortcut: string | null
    /** False when one is saved and the system would not give it. */
    shortcutWorking: boolean
    suggested: string
    /** `blocked`: switched off in the system's settings. Null: an entry would not work here. */
    login: 'off' | 'on' | 'blocked' | null
    /** Whether closing the window leaves SAYA running. Absent: the host cannot. */
    keepRunning?: boolean
}

/** The system-wide shortcut and the login entry. The host owns both. */
export interface ReachHost {
    status(): Promise<ReachStatus>
    setShortcut(shortcut: string | null): Promise<ReachStatus>
    setOpenAtLogin(enabled: boolean): Promise<ReachStatus>
    setKeepRunning?(enabled: boolean): Promise<ReachStatus>
}

const messageOf = (error: unknown) =>
    typeof error === 'object' && error && 'message' in error
        ? String(error.message)
        : 'That did not work.'

/** What has to be held, as this system names it. */
const HOLD: Record<System, string> = {
    mac: '⌘, ⌥ or ⌃',
    windows: 'Ctrl, Alt or Win',
    linux: 'Ctrl, Alt or Super',
}

/** Where the system keeps its own switch for what starts at login. */
const LOGIN_PLACE: Record<System, string> = {
    mac: 'System Settings, General, Login Items',
    windows: 'Settings, Apps, Startup',
    linux: 'your desktop’s list of startup applications',
}

export function ReachSettings({ host, tray }: { host: ReachHost; tray?: TrayChoice | undefined }) {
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

    const keepRunning = useCallback(
        (on: boolean) => {
            if (host.setKeepRunning) change(host.setKeepRunning(on))
        },
        [host, change]
    )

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
    const system = systemOf()
    const broken = shortcut !== null && shortcutAvailable && !status.shortcutWorking

    const shortcutDetail = recording ? (
        <div className="saya-recorder">
            <p className="saya-help" role="status">
                {`Press the new shortcut: hold ${HOLD[system]} and press another key. Escape cancels.`}
            </p>
            <div className="saya-recorder-actions">
                <button
                    type="button"
                    className="saya-btn"
                    ref={suggestion}
                    onClick={() => choose(status.suggested)}
                >
                    {`Use ${shortcutLabel(status.suggested)}`}
                </button>
                <button
                    type="button"
                    className="saya-btn"
                    data-variant="ghost"
                    onClick={() => recorded(null)}
                >
                    Cancel
                </button>
            </div>
        </div>
    ) : (
        shortcut !== null &&
        shortcutAvailable && (
            <div className="saya-recorder-actions">
                <kbd className="saya-key">{shortcutLabel(shortcut)}</kbd>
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
            </div>
        )
    )

    return (
        <Group title="Opening SAYA">
            <SwitchRow
                label="Open from anywhere"
                help={
                    shortcutAvailable
                        ? 'A keyboard shortcut that brings SAYA up from any app, and hides it again.'
                        : 'Not available on this system: under Wayland an app cannot have a shortcut that works everywhere.'
                }
                checked={shortcut !== null}
                disabled={!shortcutAvailable}
                onChange={on => {
                    setError(undefined)
                    if (on) return setRecording(true)
                    setRecording(false)
                    if (shortcut !== null) change(host.setShortcut(null))
                }}
                extra={
                    <>
                        {shortcutDetail}
                        {broken && (
                            <p role="alert">
                                <StatusText tone="warning">
                                    This shortcut is not working: something else has it. Choose
                                    another.
                                </StatusText>
                            </p>
                        )}
                        {error && (
                            <p role="alert">
                                <StatusText tone="error">{error}</StatusText>
                            </p>
                        )}
                    </>
                }
            />
            <SwitchRow
                label="Open at login"
                help={
                    login === null
                        ? system === 'mac'
                            ? 'Not available for this copy. Move SAYA to your Applications folder to use it.'
                            : 'Not available for this copy of SAYA.'
                        : `Start SAYA when you log in. It starts without a window if it is shown in the ${words.tray}.`
                }
                checked={login === 'on'}
                disabled={login === null}
                onChange={on => change(host.setOpenAtLogin(on))}
                extra={
                    login === 'blocked' && (
                        <p>
                            <StatusText tone="warning">
                                {`Turned off in your system settings. Turn it on in ${LOGIN_PLACE[system]}.`}
                            </StatusText>
                        </p>
                    )
                }
            />
            {tray && status.keepRunning !== undefined && (
                <KeepRunningRow on={status.keepRunning} tray={tray} onChange={keepRunning} />
            )}
        </Group>
    )
}
