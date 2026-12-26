import { useState, type ReactNode } from 'react'
import { ConfirmDialog } from '../primitives'
import { selectableModes } from '../state/modes'
import type { SessionView } from '../state/types'

export const BYPASS_WARNING =
    'SAYA edits files and runs commands without asking you first. Deny rules and privacy rules still apply. Turn on only for folders you trust.'

/**
 * Wraps the mode change: choosing the engine's dangerous mode opens a confirmation every time,
 * and the change is sent only when it is confirmed. Any other mode goes straight through.
 */
export function useModeChoice(
    view: SessionView,
    bypass: boolean,
    onMode: (modeId: string) => void
): { pick: (modeId: string) => void; dialog: ReactNode } {
    const [asking, setAsking] = useState<string>()
    const dangerous = (id: string) =>
        selectableModes(view.modes, bypass).some(m => m.id === id && m.dangerous === true)
    return {
        pick: id => (dangerous(id) ? setAsking(id) : onMode(id)),
        dialog: asking !== undefined && (
            <ConfirmDialog
                title="Bypass permissions for this chat?"
                description={BYPASS_WARNING}
                confirmLabel="Bypass permissions"
                danger
                onConfirm={() => {
                    onMode(asking)
                    setAsking(undefined)
                }}
                onCancel={() => setAsking(undefined)}
            />
        ),
    }
}
