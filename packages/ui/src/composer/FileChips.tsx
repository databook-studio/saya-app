import { FileText, X } from 'lucide-react'
import { IconButton } from '../primitives'
import { isDocument } from './document-attach'
import { byteLength, sizeLabel, type TextAttachment } from './file-attach'

type Props = { files: readonly TextAttachment[]; onRemove: (id: string) => void }

/** Files whose text goes with the next prompt, with their size and whether it is all there. */
export function FileChips({ files, onRemove }: Props) {
    if (files.length === 0) return null
    const list = (
        <ul className="saya-chips" aria-label="Attached files">
            {files.map(file => (
                <li key={file.id} className="saya-chip" title={file.name}>
                    <FileText size={12} aria-hidden="true" />
                    <span>{file.name}</span>
                    <span className="saya-chip-size">
                        {sizeLabel(file.size)}
                        {file.cut &&
                            ` · only the first ${sizeLabel(byteLength(file.text))} is sent`}
                    </span>
                    <IconButton
                        label={`Remove ${file.name}`}
                        icon={X}
                        size={10}
                        onClick={() => onRemove(file.id)}
                    />
                </li>
            ))}
        </ul>
    )
    if (!files.some(isDocument)) return list
    return (
        <>
            {list}
            <p className="saya-composer-hint">
                The text of a document is sent to your model provider.
            </p>
        </>
    )
}
