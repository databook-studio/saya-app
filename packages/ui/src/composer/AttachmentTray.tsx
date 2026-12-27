import { X } from 'lucide-react'
import { IconButton } from '../primitives'
import type { Attachment } from './attachments'

type Props = { items: readonly Attachment[]; onRemove: (id: string) => void }

/** Thumbnails of the images that will go with the prompt, each removable. */
export function AttachmentTray({ items, onRemove }: Props) {
    if (items.length === 0) return null
    const note = items.some(item => item.smaller) && (
        <p className="saya-composer-hint">Made smaller to send</p>
    )
    return (
        <>
            <ul className="saya-tray" aria-label="Attachments">
                {items.map(item => (
                    <li key={item.id} className="saya-thumb">
                        <img src={item.preview} alt={item.name} />
                        <IconButton
                            label={`Remove ${item.name}`}
                            icon={X}
                            size={12}
                            onClick={() => onRemove(item.id)}
                        />
                    </li>
                ))}
            </ul>
            {note}
        </>
    )
}
