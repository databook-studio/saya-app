import { BookmarkPlus, Check, Copy, GitFork, Pencil, RotateCcw, Undo2 } from 'lucide-react'
import { useContext } from 'react'
import { IconButton } from '../primitives'
import { PromptsContext } from '../prompts/context'
import { useCopy } from './useCopy'

type Props = {
    /** The message's own text: what Copy puts on the clipboard. */
    text: string
    /** Your message: put the text back in the composer. It sends as a new message. */
    onEdit?: (text: string) => void
    /** SAYA's last reply: resend the prompt before it. */
    onRetry?: () => void
    /** Your message: go back to before it (opens the rewind dialog). */
    onRewind?: () => void
    /** Any named message: a new chat from here. */
    onFork?: () => void
    align?: 'start' | 'end'
    /** Your message: offers to keep its text as a prompt. */
    own?: boolean
}

/** The small buttons that appear under a message while the pointer or focus is on it. */
export function MessageActions({
    text,
    onEdit,
    onRetry,
    onRewind,
    onFork,
    align = 'start',
    own = false,
}: Props) {
    const prompts = useContext(PromptsContext)
    const { copied, copy } = useCopy(() => text)
    return (
        <div
            className="saya-msg-actions"
            role="group"
            aria-label="Message actions"
            data-align={align}
        >
            <IconButton
                label={copied ? 'Copied' : 'Copy message'}
                icon={copied ? Check : Copy}
                size={14}
                onClick={copy}
            />
            {own && prompts && (
                <IconButton
                    label="Save as a prompt"
                    icon={BookmarkPlus}
                    size={14}
                    onClick={() => prompts.save(text)}
                />
            )}
            {onEdit && (
                <IconButton
                    label="Edit and resend"
                    hint={
                        onRewind
                            ? 'Sends as a new message. Rewind and edit: use Rewind to here'
                            : 'Sends as a new message'
                    }
                    icon={Pencil}
                    size={14}
                    onClick={() => onEdit(text)}
                />
            )}
            {onRewind && (
                <IconButton label="Rewind to here…" icon={Undo2} size={14} onClick={onRewind} />
            )}
            {onFork && (
                <IconButton label="Fork from here" icon={GitFork} size={14} onClick={onFork} />
            )}
            {onRetry && <IconButton label="Retry" icon={RotateCcw} size={14} onClick={onRetry} />}
        </div>
    )
}
