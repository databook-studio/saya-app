import { useId, useState } from 'react'
import type { MessageDocument } from '../state/message-documents'
import { visible } from '../utils/visible'

/** Shown before the rest is asked for. */
const FIRST = 3

/** Text that was read, of which something is not sure: nothing is missing. */
const UNSURE = /right-to-left text, where the order|not decided on: the text is as if/

/** A file of one piece has no pieces to tell apart. */
const inOne = (note: string) => note.replace(/^part 1: /, '')

function notesOf({ name, read }: MessageDocument) {
    const { unit, pages, notes } = read!
    const said = unit === 'part' && pages === 1 ? notes.map(inOne) : notes
    return [
        { name, title: 'Check this document', notes: said.filter(note => UNSURE.test(note)) },
        { name, title: 'Not read in full', notes: said.filter(note => !UNSURE.test(note)) },
    ].filter(group => group.notes.length > 0)
}

/** What the engine could not read of a message's documents, in its own sentences. */
export function DocumentNotes({ documents }: { documents: readonly MessageDocument[] }) {
    const groups = documents.filter(document => document.read).flatMap(notesOf)
    if (groups.length === 0) return null
    return (
        <div className="saya-document-notes">
            {groups.map(({ name, title, notes }, i) => (
                <Notes
                    key={i}
                    // One document needs no name again.
                    title={documents.length > 1 ? `${title}: ${visible(name)}` : title}
                    notes={notes}
                />
            ))}
        </div>
    )
}

function Notes({ title, notes }: { title: string; notes: readonly string[] }) {
    const [all, setAll] = useState(false)
    const id = useId()
    const more = notes.length - FIRST
    return (
        <div role="group" aria-labelledby={id}>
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
