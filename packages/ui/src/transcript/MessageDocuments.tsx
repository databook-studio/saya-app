import type { DocumentRead } from '@saya/acp-client'
import { FileText } from 'lucide-react'
import { useContext, useRef } from 'react'
import { DocumentsContext } from '../composer/documents-context'
import { sizeLabel } from '../composer/file-attach'
import type { MessageDocument } from '../state/message-documents'
import type { TranscriptItem } from '../state/types'
import { visible } from '../utils/visible'
import { DocumentNotes } from './DocumentNotes'

/** How much of a document was read and sent, with the engine's word for its pages. */
function amount({ unit, pages, firstPage, lastPage, notes }: DocumentRead): string[] {
    // One piece of a file without pages of its own says nothing.
    if (unit === 'part' && pages === 1) return []
    // Notes that go by sheet and cell say where better than a part of a workbook does.
    if (unit === 'part' && notes.some(note => note.startsWith('Sheet ')))
        return firstPage === 1 && lastPage === pages
            ? []
            : ['only some of it was sent to the model']
    const all = `${pages} ${pages === 1 ? unit : `${unit}s`}`
    if (firstPage === 1 && lastPage === pages) return [all]
    const some =
        firstPage === lastPage
            ? `only ${unit} ${firstPage} was sent to the model`
            : `only ${unit}s ${firstPage}-${lastPage} were sent to the model`
    return [all, some]
}

const details = ({ size, read }: MessageDocument) =>
    [...(size === undefined ? [] : [sizeLabel(size)]), ...(read ? amount(read) : [])].join(' · ')

function DocumentList({ documents }: { documents: readonly MessageDocument[] }) {
    return (
        <>
            <ul className="saya-chips saya-user-documents" aria-label="Documents in this message">
                {documents.map((document, i) => (
                    <li key={i} className="saya-chip">
                        <FileText size={12} aria-hidden="true" />
                        <span>{visible(document.name)}</span>
                        <span className="saya-chip-size">{details(document)}</span>
                    </li>
                ))}
            </ul>
            <DocumentNotes documents={documents} />
        </>
    )
}

/** The documents of a message: as sent, or, in a reopened chat, as gone. */
export function MessageDocuments({ item }: { item: Extract<TranscriptItem, { kind: 'user' }> }) {
    const context = useContext(DocumentsContext)
    const input = useRef<HTMLInputElement>(null)
    if (item.documents?.length) return <DocumentList documents={item.documents} />
    const lost =
        item.origin === 'engine' && item.messageId ? (context?.lost(item.messageId) ?? []) : []
    if (lost.length === 0) return null
    const attach = context?.attach
    return (
        <>
            <DocumentList documents={lost} />
            <div className="saya-user-documents saya-documents-lost">
                <span>
                    {lost.length === 1
                        ? 'The engine no longer has this document: it is not kept with a reopened chat.'
                        : 'The engine no longer has these documents: they are not kept with a reopened chat.'}
                </span>
                {attach && (
                    <>
                        <button
                            type="button"
                            className="saya-link"
                            onClick={() => input.current?.click()}
                        >
                            Attach again
                        </button>
                        <input
                            ref={input}
                            type="file"
                            accept={context.accept}
                            multiple={lost.length > 1}
                            hidden
                            aria-label="Choose a document"
                            onChange={event => {
                                attach(Array.from(event.target.files ?? []))
                                event.target.value = ''
                            }}
                        />
                    </>
                )}
            </div>
        </>
    )
}
