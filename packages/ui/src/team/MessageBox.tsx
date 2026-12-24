import { useId, useState } from 'react'
import { errorMessage } from '../state/engine-status'
import { utf8Bytes } from './format'

type Props = {
    /** The name the card shows: it labels the box for a screen reader. */
    name: string
    /** The engine's per-message limit, in bytes. */
    maxBytes: number
    /** Resolves when the engine queued the message; rejects with its sentence when it refused. */
    onSend: (text: string) => Promise<void>
}

/** Words to one worker. Enter sends, Shift+Enter breaks the line; the limit is shown in bytes. */
export function MessageBox({ name, maxBytes, onSend }: Props) {
    const [text, setText] = useState('')
    const [sent, setSent] = useState(false)
    const [error, setError] = useState<string | undefined>()
    const [busy, setBusy] = useState(false)
    const counterId = useId()
    const bytes = utf8Bytes(text)
    const over = bytes > maxBytes
    const ready = text.trim().length > 0 && !over && !busy

    const submit = async () => {
        if (!ready) return
        setBusy(true)
        setError(undefined)
        try {
            await onSend(text)
            setText('')
            setSent(true)
        } catch (e) {
            setError(errorMessage(e))
        } finally {
            setBusy(false)
        }
    }

    return (
        <div className="saya-team-message">
            <textarea
                className="saya-input"
                rows={2}
                aria-label={`Message to ${name}`}
                aria-describedby={counterId}
                aria-invalid={over || undefined}
                value={text}
                onChange={e => {
                    setText(e.target.value)
                    setSent(false)
                }}
                onKeyDown={e => {
                    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
                    e.preventDefault()
                    void submit()
                }}
            />
            <div className="saya-team-message-foot">
                <span id={counterId} className="saya-team-count" data-over={over || undefined}>
                    {`${bytes} / ${maxBytes} bytes`}
                </span>
                {sent && <span role="status">Sent</span>}
                <button
                    type="button"
                    className="saya-btn"
                    aria-label={`Send to ${name}`}
                    disabled={!ready}
                    onClick={() => void submit()}
                >
                    Send
                </button>
            </div>
            {error && (
                <p role="alert" className="saya-team-error">
                    {error}
                </p>
            )}
        </div>
    )
}
