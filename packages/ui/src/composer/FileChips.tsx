import { FileText, X } from 'lucide-react'
import { IconButton } from '../primitives'
import { byteLength, sizeLabel, type TextAttachment } from './file-attach'

type Props = { files: readonly TextAttachment[]; onRemove: (id: string) => void }

/** Files whose text goes with the next prompt, with their size and whether it is all there. */
export function FileChips({ files, onRemove }: Props) {
    if (files.length === 0) return null
    return (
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
}
