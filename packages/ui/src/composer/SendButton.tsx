import { ArrowUp, Square } from 'lucide-react'

type Props = {
    turn: 'idle' | 'running' | 'cancelling'
    canSend: boolean
    onSend: () => void
    onStop: () => void
}

/** Send while idle; Stop while a turn runs (and "Stopping" once asked). */
export function SendButton({ turn, canSend, onSend, onStop }: Props) {
    if (turn === 'idle') {
        return (
            <button
                type="button"
                className="saya-btn saya-send"
                data-variant="primary"
                disabled={!canSend}
                aria-label="Send"
                title="Send (Enter)"
                onClick={onSend}
            >
                <ArrowUp size={16} aria-hidden="true" />
            </button>
        )
    }
    return (
        <button
            type="button"
            className="saya-btn saya-send"
            data-variant="primary"
            disabled={turn === 'cancelling'}
            aria-label={turn === 'cancelling' ? 'Stopping' : 'Stop'}
            title="Stop (Escape)"
            onClick={onStop}
        >
            <Square size={12} fill="currentColor" aria-hidden="true" />
        </button>
    )
}
