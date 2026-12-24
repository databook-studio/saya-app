import type { MemoryItem } from '@saya/acp-client'
import { useState, type FormEvent } from 'react'
import { describe } from '../panel/useLoad'

type Props = {
    label: string
    items: readonly MemoryItem[]
    empty: string
    onForget: (item: MemoryItem) => void
    /** Absent on an engine that cannot add a line. */
    add?: { label: string; onAdd: (text: string) => Promise<boolean> }
}

/** One scope's lines in a card, with the box that adds another. */
export function MemoryList({ label, items, empty, onForget, add }: Props) {
    return (
        <div className="saya-settings-rows">
            {items.length === 0 ? (
                <p className="saya-settings-row saya-help">{empty}</p>
            ) : (
                <ul className="saya-row-list" aria-label={label}>
                    {items.map(item => (
                        <li key={item.id} className="saya-settings-row">
                            <span className="saya-settings-row-main">{item.text}</span>
                            <button
                                type="button"
                                className="saya-btn"
                                data-variant="danger-text"
                                aria-label={`Forget ${item.text}`}
                                onClick={() => onForget(item)}
                            >
                                Forget
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {add && <AddLine {...add} />}
        </div>
    )
}

/** One line to add; the text stays when the engine refuses it. */
function AddLine({ label, onAdd }: { label: string; onAdd: (text: string) => Promise<boolean> }) {
    const [text, setText] = useState('')
    const [busy, setBusy] = useState(false)
    const [said, setSaid] = useState<{ text: string; error: boolean }>()
    const submit = async (event: FormEvent) => {
        event.preventDefault()
        if (!text.trim() || busy) return
        setBusy(true)
        setSaid(undefined)
        try {
            const added = await onAdd(text.trim())
            setText('')
            if (!added) setSaid({ text: 'Already remembered.', error: false })
        } catch (error) {
            setSaid({ text: describe(error), error: true })
        }
        setBusy(false)
    }
    return (
        <form className="saya-settings-row" onSubmit={event => void submit(event)}>
            <input
                className="saya-input saya-grow"
                aria-label={label}
                placeholder={label}
                maxLength={400}
                value={text}
                onChange={event => setText(event.target.value)}
            />
            <button type="submit" className="saya-btn" disabled={busy || !text.trim()}>
                Add
            </button>
            {said && (
                <span role={said.error ? 'alert' : 'status'} className="saya-help">
                    {said.text}
                </span>
            )}
        </form>
    )
}
