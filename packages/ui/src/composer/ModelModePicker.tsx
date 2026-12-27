import { ChevronDown } from 'lucide-react'
import { dangerousModeId, selectableModes } from '../state/modes'
import type { SessionView } from '../state/types'

type Props = {
    session: SessionView
    onMode: (modeId: string) => void
    /** The user opted in: the engine's dangerous mode may be listed (last). */
    bypass?: boolean
}

/**
 * The modes exactly as the engine reports them (the model and effort live in the input row,
 * see `ModelControl`; Plan and Build chips sit on the other side of the bar). A mode that skips approvals is listed last, and only after the user opted in. A change shows as
 * pending until the engine confirms it.
 */
export function ModelModePicker({ session, onMode, bypass = false }: Props) {
    const modes = selectableModes(session.modes, bypass)
    const busy = session.settingsPending
    const mode = session.modes?.currentModeId
    return (
        <>
            {modes.length > 0 && (
                <span
                    className="saya-picker saya-picker-fit"
                    data-danger={
                        bypass && dangerousModeId(session.modes) === mode ? 'true' : undefined
                    }
                >
                    {/* A select is as wide as its longest choice: this gives the chosen one's width. */}
                    <span className="saya-picker-sizer" aria-hidden="true">
                        {modes.find(m => m.id === mode)?.name ?? 'Unavailable'}
                    </span>
                    <select
                        aria-label="Mode"
                        value={mode && modes.some(m => m.id === mode) ? mode : ''}
                        disabled={busy}
                        onChange={event => onMode(event.target.value)}
                    >
                        {!modes.some(m => m.id === mode) && (
                            <option value="" disabled>
                                Unavailable
                            </option>
                        )}
                        {modes.map(m => (
                            <option key={m.id} value={m.id} title={m.description}>
                                {m.name}
                            </option>
                        ))}
                    </select>
                    <ChevronDown size={12} aria-hidden="true" />
                </span>
            )}
            {busy && <span role="status">Waiting for the engine</span>}
        </>
    )
}
