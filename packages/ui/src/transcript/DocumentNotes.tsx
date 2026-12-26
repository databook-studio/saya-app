import { useId, useState } from 'react'
import type { MessageDocument } from '../state/message-documents'
import { visible } from '../utils/visible'

/** Shown before the rest is asked for. */
const FIRST = 3

/** What the engine could not read of a message's documents, in its own sentences. */
export function DocumentNotes({ documents }: { documents: readonly MessageDocument[] }) {
    const noted = documents.filter(document => document.read?.notes.length)
    return noted.map((document, i) => (
        <Notes
            key={i}
            // One document needs no name again.
            title={
                documents.length > 1
                    ? `Not read in full: ${visible(document.name)}`
                    : 'Not read in full'
            }
            notes={document.read!.notes}
        />
    ))
}

function Notes({ title, notes }: { title: string; notes: readonly string[] }) {
    const [all, setAll] = useState(false)
    const id = useId()
    const more = notes.length - FIRST
    return (
        <div className="saya-document-notes" role="group" aria-labelledby={id}>
            <p id={id}>{title}</p>
            <ul>
                {(all ? notes : notes.slice(0, FIRST)).map((note, i) => (
                    <li key={i}>{visible(note)}</li>
                ))}
            </ul>
            {more > 0 && (
                <button
                    type="button"
                    className="saya-link"
                    aria-expanded={all}
                    onClick={() => setAll(!all)}
                >
                    {all ? 'Show fewer' : `Show ${more} more`}
                </button>
            )}
        </div>
    )
}
