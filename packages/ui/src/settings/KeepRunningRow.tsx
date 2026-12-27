import { useEffect, useRef, useState } from 'react'
import { machineWords, systemOf } from '../utils/platform'
import { StatusText, SwitchRow } from './kit'

/** The tray icon, which is what a closed window is opened again from. */
export interface TrayChoice {
    shown: boolean
    show: () => void
}

export function KeepRunningRow({
    on,
    tray,
    onChange,
}: {
    on: boolean
    tray: TrayChoice
    onChange: (on: boolean) => void
}) {
    const words = machineWords()
    /** The icon was off and this turned it on. */
    const [added, setAdded] = useState(false)
    /** The icon was asked for and is not there yet. */
    const asked = useRef(false)
    // Hiding the icon afterwards turns this off: there would be nothing to come back from.
    useEffect(() => {
        if (tray.shown) asked.current = false
        else if (on && !asked.current) onChange(false)
    }, [tray.shown, on, onChange])
    const place = systemOf() === 'mac' ? 'the Dock, ' : ''
    return (
        <SwitchRow
            label="Keep SAYA running when its window is closed"
            help={`Closing the window hides SAYA, so chats, terminals and reminders go on. Open it again from ${place}its icon in the ${words.tray}; Quit there ends it.`}
            checked={on && tray.shown}
            onChange={next => {
                setAdded(next && !tray.shown)
                if (next && !tray.shown) {
                    asked.current = true
                    tray.show()
                }
                onChange(next)
            }}
            extra={
                added && (
                    <p role="status">
                        <StatusText tone="neutral">{`SAYA is now shown in the ${words.tray}.`}</StatusText>
                    </p>
                )
            }
        />
    )
}
