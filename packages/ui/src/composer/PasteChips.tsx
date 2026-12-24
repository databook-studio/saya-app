import { ClipboardPaste, X } from 'lucide-react'
import { IconButton } from '../primitives'
import { pasteLabel } from './pastes'

type Props = { texts: readonly string[]; onRemove: (index: number) => void }

/** Long pasted texts waiting to go with the next message. Only their size is shown. */
export function PasteChips({ texts, onRemove }: Props) {
    if (texts.length === 0) return null
    return (
        <ul className="saya-chips" aria-label="Pasted text">
            {texts.map((text, index) => (
                <li key={index} className="saya-chip">
                    <ClipboardPaste size={12} aria-hidden="true" />
                    <span>{pasteLabel(text)}</span>
                    <IconButton
                        label={`Remove pasted text ${index + 1}`}
                        icon={X}
                        size={10}
                        onClick={() => onRemove(index)}
                    />
                </li>
            ))}
        </ul>
    )
}
