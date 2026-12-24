import { Clock, Pencil, Send, X } from 'lucide-react'
import { IconButton } from '../primitives'
import { baseName } from '../utils/format'
import { pasteLabel } from './pastes'
import type { QueuedMessage } from './queue'

type Props = {
    items: readonly QueuedMessage[]
    /** True when no turn runs: a message that was kept can be sent by hand. */
    idle: boolean
    onEdit: (id: string) => void
    onRemove: (id: string) => void
    onSendNow: (id: string) => void
}

const summary = (item: QueuedMessage) =>
    [
        item.text.trim(),
        ...item.mentions.map(path => `@${baseName(path)}`),
        ...item.images.map(image => image.name),
        ...item.files.map(file => file.name),
        ...item.pastes.map(pasteLabel),
    ]
        .filter(Boolean)
        .join(' ') || 'Attachment'

/** Messages waiting for the turn to end. Each can be edited or removed before it goes. */
export function QueueTray({ items, idle, onEdit, onRemove, onSendNow }: Props) {
    if (items.length === 0) return null
    return (
        <ul className="saya-queue" aria-label="Queued messages">
            {items.map(item => (
                <li key={item.id} className="saya-queue-item">
                    <Clock size={12} aria-hidden="true" />
                    <span className="saya-queue-text">{summary(item)}</span>
                    {idle && (
                        <IconButton
                            label="Send queued message"
                            icon={Send}
                            size={12}
                            onClick={() => onSendNow(item.id)}
                        />
                    )}
                    <IconButton
                        label="Edit queued message"
                        icon={Pencil}
                        size={12}
                        onClick={() => onEdit(item.id)}
                    />
                    <IconButton
                        label="Remove queued message"
                        icon={X}
                        size={12}
                        onClick={() => onRemove(item.id)}
                    />
                </li>
            ))}
        </ul>
    )
}
