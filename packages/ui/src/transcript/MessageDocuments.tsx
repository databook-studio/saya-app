import { FileText } from 'lucide-react'
import { useContext, useRef } from 'react'
import { DocumentsContext } from '../composer/documents-context'
import { sizeLabel } from '../composer/file-attach'
import type { MessageDocument } from '../state/message-documents'
import type { TranscriptItem } from '../state/types'

/** What the engine read of a PDF, in plain words. */
function read({ pages, firstPage = 1, lastPage = pages }: MessageDocument): string {
    if (pages === undefined) return ''
    const all = `${pages} ${pages === 1 ? 'page' : 'pages'}`
    if (firstPage === 1 && lastPage === pages) return ` · ${all}`
    return ` · ${all} · only pages ${firstPage}-${lastPage} were sent to the model`
}

/** The PDFs of a message: as sent, or, in a reopened chat, as gone. */
export function MessageDocuments({ item }: { item: Extract<TranscriptItem, { kind: 'user' }> }) {
    const context = useContext(DocumentsContext)
    const input = useRef<HTMLInputElement>(null)
    if (item.documents?.length)
        return (
            <ul className="saya-chips saya-user-documents" aria-label="PDFs in this message">
                {item.documents.map((document, i) => (
                    <li key={i} className="saya-chip">
                        <FileText size={12} aria-hidden="true" />
                        <span>{document.name}</span>
                        <span className="saya-chip-size">
                            {sizeLabel(document.size)}
                            {read(document)}
                        </span>
                    </li>
                ))}
            </ul>
        )
    const lost =
        item.origin === 'engine' && item.messageId ? (context?.lost(item.messageId) ?? []) : []
    if (lost.length === 0) return null
    const attach = context?.attach
    return (
        <div className="saya-user-documents saya-documents-lost">
            <span>
                {lost.join(', ')} {lost.length === 1 ? 'is' : 'are'} no longer with the engine: a
                PDF is not kept with a reopened chat.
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
                        accept="application/pdf,.pdf"
                        hidden
                        aria-label="Choose a PDF"
                        onChange={event => {
                            attach(Array.from(event.target.files ?? []))
                            event.target.value = ''
                        }}
                    />
                </>
            )}
        </div>
    )
}
