import * as Dialog from '@radix-ui/react-dialog'
import { useId, useState, type FormEvent } from 'react'
import { useRoot } from '../primitives'
import { MAX_PROMPT_NAME } from './model'

export interface Editing {
    /** Absent: a new prompt. */
    id?: string
    name: string
    text: string
}

type Props = {
    editing: Editing
    /** Saves; returns why it was refused. */
    onSave: (wish: { name: string; text: string }) => string | undefined
    onClose: () => void
}

/** Name and text of one saved prompt. */
export function PromptEditor({ editing, onSave, onClose }: Props) {
    const container = useRoot()
    const [name, setName] = useState(editing.name)
    const [text, setText] = useState(editing.text)
    const [problem, setProblem] = useState<string>()
    // Opened without a trigger of its own: the focus goes back to what had it.
    const [opener] = useState(() => document.activeElement)
    const [nameId, textId] = [useId(), useId()]
    const submit = (event: FormEvent) => {
        event.preventDefault()
        const refused = onSave({ name, text })
        if (refused) setProblem(refused)
        else onClose()
    }
    return (
        <Dialog.Root open onOpenChange={open => !open && onClose()}>
            <Dialog.Portal container={container}>
                <Dialog.Overlay className="saya-overlay" />
                <Dialog.Content
                    className="saya-dialog saya-prompt-editor"
                    aria-describedby={undefined}
                    onCloseAutoFocus={event => {
                        event.preventDefault()
                        ;(opener as HTMLElement | null)?.focus()
                    }}
                >
                    <Dialog.Title className="saya-dialog-title">
                        {editing.id ? 'Edit the prompt' : 'Save a prompt'}
                    </Dialog.Title>
                    <form onSubmit={submit}>
                        <label htmlFor={nameId}>Name</label>
                        <input
                            id={nameId}
                            value={name}
                            maxLength={MAX_PROMPT_NAME}
                            onChange={event => setName(event.target.value)}
                        />
                        <label htmlFor={textId}>Text</label>
                        <textarea
                            id={textId}
                            rows={8}
                            value={text}
                            onChange={event => setText(event.target.value)}
                        />
                        {problem && (
                            <p className="saya-settings-row-error" role="alert">
                                {problem}
                            </p>
                        )}
                        <div className="saya-approval-actions">
                            <button type="submit" className="saya-btn" data-variant="primary">
                                Save
                            </button>
                            <button type="button" className="saya-btn" onClick={onClose}>
                                Cancel
                            </button>
                        </div>
                    </form>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    )
}
