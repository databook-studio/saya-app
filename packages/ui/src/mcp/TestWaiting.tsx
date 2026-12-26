type Props = {
    kind: 'program' | 'web'
    /** The longest the engine waits, when it says. */
    seconds: number | undefined
    onCancel(): void
}

const lasting = (seconds: number) =>
    seconds % 60 === 0
        ? seconds === 60
            ? 'a minute'
            : `${seconds / 60} minutes`
        : `${seconds} seconds`

/** Said while a server is tested, with the way out. */
export function TestWaiting({ kind, seconds, onCancel }: Props) {
    const limit = seconds ? ` The test ends after ${lasting(seconds)} at most.` : ''
    return (
        <div className="saya-actions">
            <p className="saya-help" role="status">
                {kind === 'program'
                    ? `Starting the server. The first start can take a minute, because it may download something.${limit}`
                    : `Asking the server.${limit}`}
            </p>
            <button type="button" className="saya-btn" onClick={onCancel}>
                Cancel
            </button>
        </div>
    )
}

export const CANCELLED = 'The test was cancelled. The server may take a moment to stop.'
