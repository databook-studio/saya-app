import type { SpendingNotice } from '@saya/acp-client'
import { useContext, useEffect, useState } from 'react'
import { useOverlayOpen } from '../panel/useOverlayOpen'
import { SpendingSettingsContext, type SpendingTarget } from '../transcript/provider-settings'
import { noteKey } from './notes'
import { noteText } from './words'

type Props = {
    notes: readonly SpendingNotice[]
    onDismiss(key: string): void
}

const LEADS = { near: 'Change the limit', noPrice: 'Enter its price', noUsage: '', problem: '' }

function targetOf(note: SpendingNotice): SpendingTarget | undefined {
    if (note.kind === 'near') return { limit: note.limit }
    return note.kind === 'noPrice' ? { model: note.model } : undefined
}

/**
 * Quiet lines above the message box. The region is there before its words, so that a screen
 * reader says them; new words wait until no dialog or menu covers the chat.
 */
export function SpendingNotes({ notes, onDismiss }: Props) {
    const [shown, setShown] = useState<readonly SpendingNotice[]>([])
    const waiting = notes.some(note => !shown.includes(note))
    // One that is dismissed or no longer true goes at once.
    const lines = shown.filter(note => notes.includes(note))
    return (
        <>
            {waiting && <Release onFree={() => setShown(notes)} />}
            <div className="saya-spending-notes" role="status">
                {lines.map(note => (
                    <Line key={noteKey(note)} note={note} onDismiss={onDismiss} />
                ))}
            </div>
        </>
    )
}

/** Watches the page only while something waits to be said. */
function Release({ onFree }: { onFree(): void }) {
    const covered = useOverlayOpen()
    useEffect(() => {
        if (!covered) onFree()
    }, [covered, onFree])
    return null
}

function Line({ note, onDismiss }: { note: SpendingNotice; onDismiss: Props['onDismiss'] }) {
    const open = useContext(SpendingSettingsContext)
    const target = targetOf(note)
    return (
        <p className="saya-banner" data-level="info">
            <span>{noteText(note)}</span>
            {open && target && (
                <button type="button" className="saya-btn" onClick={() => open(target)}>
                    {LEADS[note.kind]}
                </button>
            )}
            <button
                type="button"
                className="saya-btn"
                data-variant="ghost"
                onClick={() => onDismiss(noteKey(note))}
            >
                Dismiss
            </button>
        </p>
    )
}
