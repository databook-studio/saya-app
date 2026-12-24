import type { TeamControlAction, WorkerStatus } from '@saya/acp-client'

type Props = {
    name: string
    status: WorkerStatus
    busy: boolean
    /** A pause or stop the engine took but the worker has not reached yet. */
    pending?: TeamControlAction | undefined
    onControl: (action: TeamControlAction) => void
}

const IN_FLIGHT: Partial<Record<TeamControlAction, [label: string, aria: string]>> = {
    pause: ['Pausing…', 'Pausing'],
    cancel: ['Stopping…', 'Stopping'],
}

/** Pause or resume, and stop: only what the worker's status allows. */
export function WorkerControls({ name, status, busy, pending, onControl }: Props) {
    const button = (action: TeamControlAction, label: string) => {
        const flying = pending === action ? IN_FLIGHT[action] : undefined
        return (
            <button
                type="button"
                className="saya-btn"
                data-variant="ghost"
                aria-label={`${flying ? flying[1] : label} ${name}`}
                disabled={busy || pending !== undefined}
                onClick={() => onControl(action)}
            >
                {flying ? flying[0] : label}
            </button>
        )
    }
    return (
        <>
            {status === 'paused'
                ? button('resume', 'Resume')
                : (status === 'running' || status === 'waiting_approval') &&
                  button('pause', 'Pause')}
            {button('cancel', 'Stop')}
        </>
    )
}
